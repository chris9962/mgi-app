import { and, asc, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "../db/client";
import { insuranceOrderEvents, insuranceOrders } from "../db/schema";
import { removeQuietly } from "../customerPhotos";
import { getPviRoutes, moveQueuedToManual } from "../settings";
import { deleteImage } from "../storage";
import { customersOfSchools } from "../workerScope";
import { saveCertificate, type CertificateResult } from "./certificate";
import { describeError, PviError } from "./client";
import {
  findPolicy,
  prepareOrder,
  startDateFor,
  type Policy,
  type PreparedOrder,
  type PviOrder,
} from "./orders";
import { formatDay } from "@/lib/dates";
import { INSURANCE_PRODUCTS, type InsuranceProduct, type OrderStatus } from "@/lib/insurance";
import type { OrderNotice } from "@/lib/notifications";

export const CREATE_BATCH = 10;
export const CERTIFICATE_BATCH = 20;
const LOOKUP_PARALLEL = 10;
// Lượt gọi không biết kết quả mới đếm; PVI từ chối rõ thì sang làm tay ngay lượt đầu.
export const MAX_CREATE_ATTEMPTS = 5;
// Một lệnh gọi tối đa 30 giây, nên đơn nằm ở creating quá 2 phút là worker giữ nó đã dừng.
const STALE_MS = 2 * 60 * 1000;
// Hỏi giấy chứng nhận 30 giây một lần trong 60 lần đầu, sau đó 5 phút một lần, không có trần.
const FAST_ATTEMPTS = 60;
const FAST_SECONDS = 30;
const SLOW_SECONDS = 300;
// Huỷ ở app không huỷ hợp đồng bên PVI: đơn huỷ vẫn được hỏi giấy để có số đối soát, tối đa 120 lần.
export const CANCELLED_MAX_ATTEMPTS = 120;

export type PviDeps = {
  prepare: (order: PviOrder, now: Date) => PreparedOrder;
  findPolicy: (requestId: string) => Promise<Policy | null>;
  saveCertificate: (url: string) => Promise<CertificateResult>;
  removeImage: (key: string) => Promise<void>;
  now: () => Date;
  log: (line: string) => void;
};
export const realDeps: PviDeps = {
  prepare: prepareOrder,
  findPolicy,
  saveCertificate,
  removeImage: deleteImage,
  now: () => new Date(),
  log: (line) => console.log(`[pvi-worker] ${line}`),
};

type Columns = Partial<typeof insuranceOrders.$inferInsert>;

// Chỉ ghi khi đơn còn ở trạng thái nguồn: nhân viên vừa chuyển đơn thì worker không ghi đè.
async function setStatus(
  id: string,
  from: OrderStatus,
  to: OrderStatus,
  note: string,
  columns: Columns,
  now: Date,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(insuranceOrders)
      .set({ ...columns, status: to, updatedAt: now })
      .where(and(eq(insuranceOrders.id, id), eq(insuranceOrders.status, from)))
      .returning({ id: insuranceOrders.id });
    if (!updated.length) return false;
    await tx
      .insert(insuranceOrderEvents)
      .values({ orderId: id, fromStatus: from, toStatus: to, note });
    return true;
  });
}

const ofSchools = (schoolIds?: string[]) =>
  customersOfSchools(insuranceOrders.customerId, schoolIds);

// Trả về hàng chờ là an toàn: lượt sau gửi đúng mã giao dịch cũ, PVI đã có đơn thì báo trùng mã.
async function reclaimStale(deps: PviDeps, schoolIds?: string[]) {
  const now = deps.now();
  const stale = await db
    .select({ id: insuranceOrders.id, code: insuranceOrders.code })
    .from(insuranceOrders)
    .where(
      and(
        eq(insuranceOrders.status, "creating"),
        lt(insuranceOrders.updatedAt, new Date(now.getTime() - STALE_MS)),
        ofSchools(schoolIds),
      ),
    );
  for (const row of stale) {
    await setStatus(
      row.id,
      "creating",
      "queued",
      "Worker dừng lúc đang gửi PVI, trả về hàng chờ",
      {},
      now,
    );
    deps.log(`${row.code}: mắc ở Đang tạo, trả về hàng chờ`);
  }
}

type Claimed = { order: PviOrder; sentBefore: Date | null };

// Khoá từng đơn ngay trước lệnh gọi của nó và trả dữ liệu đọc sau khi khoá: nhân viên vừa sửa thì gửi bản đã sửa.
async function claim(id: string, now: Date): Promise<Claimed | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(insuranceOrders)
      .where(and(eq(insuranceOrders.id, id), eq(insuranceOrders.status, "queued")))
      .for("update", { skipLocked: true });
    if (!row) return null;
    // Lượt trước PVI có thể đã ghi đơn với ngày cũ: chỉ dời ngày trong DB khi PVI nhận đơn ở lượt này.
    const startDate = row.pviSentAt ? row.startDate : startDateFor(row, now);
    const [order] = await tx
      .update(insuranceOrders)
      .set({
        status: "creating",
        startDate,
        pviSentAt: row.pviSentAt ?? now,
        updatedAt: now,
      })
      .where(eq(insuranceOrders.id, id))
      .returning();
    await tx.insert(insuranceOrderEvents).values({
      orderId: id,
      fromStatus: "queued",
      toStatus: "creating",
      note:
        startDate === row.startDate
          ? "Gửi PVI"
          : `Gửi PVI, ngày bắt đầu dời sang ${formatDay(startDate)}`,
    });
    return { order, sentBefore: row.pviSentAt };
  });
}

// Mã PVI trả khi mã giao dịch đã có. Tài liệu API tai nạn học sinh không ghi mã này, đo ở bản test 2026-12-17; ở hai API kia -503 là mã giao dịch rỗng.
const DUPLICATE: Record<InsuranceProduct, string> = {
  motorbike: "-555",
  electric: "-555",
  student: "-503",
};

const outcomeUnknown = (e: PviError) =>
  e.kind === "network" || e.kind === "http" || e.kind === "malformed" || e.status === "-1";

// firstFailure: lần gọi hỏng đầu tiên của đơn, báo Quản trị ngay thay vì đợi 5 lần hỏng mới thấy đơn sang làm tay.
type Outcome = { to: OrderStatus; note: string; columns: Columns; firstFailure?: boolean };

function failure({ order, sentBefore }: Claimed, e: unknown): Outcome {
  const err = e instanceof PviError ? e : new PviError("network", describeError(e));
  if (err.status === DUPLICATE[order.product])
    return {
      to: "awaiting_certificate",
      note: `PVI trả ${err.status}: đơn đã có từ lượt gửi trước`,
      columns: { certificateCheckedAt: null },
    };
  if (!outcomeUnknown(err))
    // PVI từ chối rõ thì lượt này chắc chắn không tạo đơn; lượt trước không rõ kết quả thì vẫn phải khoá việc sửa.
    return {
      to: "manual_queued",
      note: `PVI từ chối: ${describeError(err)}${sentBefore ? ". Đơn CÓ THỂ đã có trên PVI từ lượt gửi trước, tra PVI trước khi làm tay." : ""}`,
      columns: { pviSentAt: sentBefore },
    };
  const pviAttempts = order.pviAttempts + 1;
  return pviAttempts >= MAX_CREATE_ATTEMPTS
    ? {
        to: "manual_queued",
        note: `Gọi PVI hỏng ${pviAttempts} lần, lần cuối: ${describeError(err)}. Đơn CÓ THỂ đã có trên PVI, tra PVI trước khi làm tay.`,
        columns: { pviAttempts },
        firstFailure: pviAttempts === 1,
      }
    : {
        to: "queued",
        note: `Gọi PVI hỏng lần ${pviAttempts}/${MAX_CREATE_ATTEMPTS}: ${describeError(err)}`,
        columns: { pviAttempts },
        firstFailure: pviAttempts === 1,
      };
}

export type PviNotices = { manual: OrderNotice[]; callFailed: OrderNotice[] };

// stop: thiếu cấu hình thì mọi đơn đều hỏng, worker dừng để không đẩy cả hàng chờ sang làm tay.
async function createOne(
  id: string,
  deps: PviDeps,
  notices: PviNotices,
): Promise<"next" | "retry" | "stop"> {
  const claimed = await claim(id, deps.now());
  if (!claimed) return "next";
  const { order, sentBefore } = claimed;
  const write = async (o: Outcome) => {
    deps.log(`${order.code}: ${o.note}`);
    if (!(await setStatus(order.id, "creating", o.to, o.note, o.columns, deps.now()))) return;
    const notice = { id: order.id, code: order.code, note: o.note };
    if (o.to === "manual_queued") notices.manual.push(notice);
    if (o.firstFailure) notices.callFailed.push(notice);
  };
  const startDate = startDateFor(order, deps.now());
  let prepared: PreparedOrder;
  try {
    prepared = deps.prepare({ ...order, startDate }, deps.now());
  } catch (e) {
    const config = e instanceof PviError && e.kind === "config";
    await write({
      to: config ? "queued" : "manual_queued",
      note: `${config ? "Cấu hình PVI sai" : "Dữ liệu đơn không hợp lệ"}: ${describeError(e)}`,
      columns: { pviSentAt: sentBefore },
    });
    return config ? "stop" : "next";
  }
  // Ghi kết quả ngoài try: lỗi DB sau khi PVI đã nhận không được tính là lỗi gọi PVI.
  const outcome = await prepared.send().then(
    ({ prKey }): Outcome => ({
      to: "awaiting_certificate",
      note: `PVI nhận đơn, Pr_key ${prKey ?? "không có"}${startDate === order.startDate ? "" : `, ngày bắt đầu dời sang ${formatDay(startDate)}`}`,
      columns: { startDate, certificateCheckedAt: null },
    }),
    (e: unknown) => failure(claimed, e),
  );
  await write(outcome);
  return outcome.to === "queued" ? "retry" : "next";
}

async function dueCertificates(now: Date, schoolIds?: string[]) {
  // So với đồng hồ của worker, không dùng now() của Postgres: mốc certificate_checked_at do worker ghi.
  const due = sql`(${insuranceOrders.certificateCheckedAt} is null or ${insuranceOrders.certificateCheckedAt} < ${now.toISOString()}::timestamptz - make_interval(secs => case when ${insuranceOrders.certificateAttempts} < ${sql.raw(String(FAST_ATTEMPTS))} then ${sql.raw(String(FAST_SECONDS))} else ${sql.raw(String(SLOW_SECONDS))} end))`;
  return db
    .select({
      id: insuranceOrders.id,
      code: insuranceOrders.code,
      status: insuranceOrders.status,
      attempts: insuranceOrders.certificateAttempts,
    })
    .from(insuranceOrders)
    .where(
      and(
        isNull(insuranceOrders.certificateKey),
        or(
          eq(insuranceOrders.status, "awaiting_certificate"),
          and(
            eq(insuranceOrders.status, "cancelled"),
            isNotNull(insuranceOrders.pviSentAt),
            lt(insuranceOrders.certificateAttempts, CANCELLED_MAX_ATTEMPTS),
          ),
        ),
        due,
        ofSchools(schoolIds),
      ),
    )
    .orderBy(sql`${insuranceOrders.certificateCheckedAt} asc nulls first`)
    .limit(CERTIFICATE_BATCH);
}
type Waiting = Awaited<ReturnType<typeof dueCertificates>>[number];

async function fetchCertificates(
  deps: PviDeps,
  schoolIds: string[] | undefined,
  stopped: () => boolean,
): Promise<number> {
  const waiting = await dueCertificates(deps.now(), schoolIds);
  const missed = async (row: Waiting, reason: string, pviFault: boolean) => {
    const attempts = row.attempts + (pviFault ? 1 : 0);
    await db
      .update(insuranceOrders)
      .set({ certificateAttempts: attempts, certificateCheckedAt: deps.now() })
      .where(eq(insuranceOrders.id, row.id));
    deps.log(`${row.code}: ${reason} (lần ${attempts})`);
  };
  const found: { row: Waiting; policy: Policy | null; error: string }[] = [];
  for (let i = 0; i < waiting.length && !stopped(); i += LOOKUP_PARALLEL)
    found.push(
      ...(await Promise.all(
        waiting.slice(i, i + LOOKUP_PARALLEL).map(async (row) => {
          try {
            const policy = await deps.findPolicy(row.id);
            return { row, policy, error: "PVI chưa cấp xong giấy chứng nhận" };
          } catch (e) {
            return { row, policy: null, error: describeError(e) };
          }
        }),
      )),
    );
  // Tải PDF và dựng ảnh từng đơn một: mỗi lượt tốn khoảng 30 MB RAM.
  for (const { row, policy, error } of found) {
    if (stopped()) break;
    if (!policy) {
      await missed(row, error, true);
      continue;
    }
    const saved = await deps.saveCertificate(policy.url);
    if (!saved.ok) {
      await missed(row, saved.reason, saved.pviFault);
      continue;
    }
    const cancelled = row.status === "cancelled";
    const note = cancelled
      ? `PVI cấp giấy chứng nhận ${policy.policyNumber} sau khi đơn đã huỷ`
      : `PVI cấp giấy chứng nhận ${policy.policyNumber}`;
    const now = deps.now();
    const written = await setStatus(
      row.id,
      row.status,
      cancelled ? "cancelled" : "done",
      note,
      {
        policyNumber: policy.policyNumber,
        policyGcn: policy.policyGcn,
        serialNumber: policy.serialNumber,
        certificateKey: saved.key,
        certificateCheckedAt: now,
      },
      now,
    );
    if (written) deps.log(`${row.code}: ${note}`);
    else await removeQuietly({ remove: deps.removeImage }, [saved.key]);
  }
  return waiting.length;
}

// more: vòng lấy đủ lô, hàng chờ còn nữa nên chạy tiếp ngay. stopped: worker nhận lệnh dừng thì làm xong đơn đang gửi rồi thoát vòng.
// notices: đơn cần báo của vòng này, script gửi gộp sau khi đơn đã ghi trạng thái mới.
export async function runPviRound(
  deps: PviDeps = realDeps,
  schoolIds?: string[],
  stopped = () => false,
): Promise<{ more: boolean; stop: boolean; notices: PviNotices }> {
  const notices: PviNotices = { manual: [], callFailed: [] };
  await reclaimStale(deps, schoolIds);
  const routes = await getPviRoutes();
  // Đơn Chờ tạo của loại đang tắt có từ lúc deploy, lượt gửi lại sau lỗi hay đơn mắc ở Đang tạo: bước Lưu không chuyển được, worker chuyển và báo.
  for (const p of INSURANCE_PRODUCTS.filter((p) => routes[p] !== "api")) {
    const moved = await db.transaction((tx) =>
      moveQueuedToManual(tx, null, p, ofSchools(schoolIds)),
    );
    for (const o of moved) deps.log(`${o.code}: ${o.note}`);
    notices.manual.push(...moved);
  }
  const apiProducts = INSURANCE_PRODUCTS.filter((p) => routes[p] === "api");
  const pending = apiProducts.length
    ? await db
        .select({ id: insuranceOrders.id })
        .from(insuranceOrders)
        .where(
          and(
            eq(insuranceOrders.status, "queued"),
            inArray(insuranceOrders.product, apiProducts),
            ofSchools(schoolIds),
          ),
        )
        .orderBy(asc(insuranceOrders.createdAt))
        .limit(CREATE_BATCH)
    : [];
  let retry = false;
  for (const { id } of pending) {
    if (stopped()) return { more: false, stop: false, notices };
    const result = await createOne(id, deps, notices);
    if (result === "stop") return { more: false, stop: true, notices };
    if (result === "retry") retry = true;
  }
  const asked = await fetchCertificates(deps, schoolIds, stopped);
  // PVI đang hỏng mà chạy tiếp ngay thì đơn hết 5 lượt thử trong vài giây.
  const more = !retry && (pending.length >= CREATE_BATCH || asked >= CERTIFICATE_BATCH);
  return { more, stop: false, notices };
}
