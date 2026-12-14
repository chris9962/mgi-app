import { and, asc, count, desc, eq, like, lt, or, sql, type SQL } from "drizzle-orm";
import { db } from "../db/client";
import { customers, schools, settings, vouchers, zaloMessages } from "../db/schema";
import { writeAudit } from "../audit";
import { customerWhere } from "../customerList";
import type { Tx } from "../photoChecks";
import { containsPattern, likeEachTerm, phoneDigits } from "../search";
import { customersOfSchools } from "../workerScope";
import { latestZaloSend } from "./latest";
import type { ZaloResult, ZaloSender } from "./send";
import { parseCustomerFilters } from "@/lib/customerFilters";
import { voucherPhone } from "@/lib/customerForm";
import { ZALO_KIND_VOUCHER, type ZaloFilters, type ZaloStatus } from "@/lib/zaloFilters";
import type { SessionUser } from "@/lib/types";

export const PAGE_SIZE = 15;
export const MAX_ATTEMPTS = 3;

type Fail = { ok: false; message: string; status: 400 | 404 | 409; field?: string };
const fail = (message: string, status: Fail["status"], field?: string): Fail => ({
  ok: false,
  message,
  status,
  field,
});

export const ZALO_CHANNEL = "zalo_messages";

// Worker Zalo nghe kênh này; Postgres chỉ phát sau commit.
const notifyZalo = (tx: Tx, id: string) =>
  tx.execute(sql`select pg_notify(${ZALO_CHANNEL}, ${id})`);

// Trả null khi mã đang có tin Đang gửi (zalo_messages_voucher_queued).
export async function queueVoucherMessage(
  tx: Tx,
  customerId: string,
  voucherId: string | null,
  toPhone: string,
): Promise<string | null> {
  const [message] = await tx
    .insert(zaloMessages)
    .values({ customerId, voucherId, kind: ZALO_KIND_VOUCHER, toPhone })
    .onConflictDoNothing({ target: zaloMessages.voucherId, where: sql`status = 'queued'` })
    .returning({ id: zaloMessages.id });
  if (!message) return null;
  await notifyZalo(tx, message.id);
  return message.id;
}

const QUEUED = "Mã này có tin Đang gửi.";

// Câu riêng sau khi khoá dòng: câu khoá dùng ảnh dữ liệu lúc bắt đầu, không thấy lần gửi bên kia vừa thêm.
async function lastSend(tx: Tx, voucherId: string) {
  const [row] = await tx
    .select({ id: zaloMessages.id, status: zaloMessages.status, toPhone: zaloMessages.toPhone })
    .from(zaloMessages)
    .where(eq(zaloMessages.voucherId, voucherId))
    .orderBy(desc(zaloMessages.createdAt), desc(zaloMessages.id))
    .limit(1);
  return row ?? null;
}

// Phút chờ trước lần thử thứ 2 và thứ 3 sau lỗi tạm thời: mạng đứt vài phút không làm tin hết lượt thử.
export const RETRY_DELAY_MINUTES = [2, 10];

const retryDue = or(
  eq(zaloMessages.attempts, 0),
  sql`${zaloMessages.triedAt} <= now() - (array[${sql.raw(RETRY_DELAY_MINUTES.join(","))}])[${zaloMessages.attempts}] * interval '1 minute'`,
);

// Tin vừa thử xong xuống cuối hàng: một tin Zalo luôn từ chối không giữ các tin sau nó.
export async function queuedZaloIds(limit = 20, schoolIds?: string[]): Promise<string[]> {
  const rows = await db
    .select({ id: zaloMessages.id })
    .from(zaloMessages)
    .where(
      and(
        eq(zaloMessages.status, "queued"),
        lt(zaloMessages.attempts, MAX_ATTEMPTS),
        retryDue,
        customersOfSchools(zaloMessages.customerId, schoolIds),
      ),
    )
    .orderBy(sql`${zaloMessages.triedAt} asc nulls first`, asc(zaloMessages.createdAt))
    .limit(limit);
  return rows.map((r) => r.id);
}

// Zalo chỉ cho gửi trong khung 06:00 tới 22:00 giờ Việt Nam.
export const inSendingHours = (now: Date): boolean => {
  const hour = new Date(now.getTime() + 7 * 3600 * 1000).getUTCHours();
  return hour >= 6 && hour < 22;
};

export type SendOutcome = "sent" | "retry" | "failed" | "paused" | "skipped";

// Khoá dòng trong lúc gửi: worker khác chạy cùng lúc bỏ qua dòng đang khoá (skip locked), mỗi tin chỉ một bên gửi.
export async function sendOneZalo(id: string, send: ZaloSender): Promise<SendOutcome> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: zaloMessages.id,
        toPhone: zaloMessages.toPhone,
        attempts: zaloMessages.attempts,
        fullName: customers.fullName,
        className: customers.className,
        code: vouchers.code,
        submittedAt: customers.submittedAt,
        issuedAt: vouchers.issuedAt,
      })
      .from(zaloMessages)
      .innerJoin(customers, eq(customers.id, zaloMessages.customerId))
      .innerJoin(vouchers, eq(vouchers.id, zaloMessages.voucherId))
      .where(
        and(
          eq(zaloMessages.id, id),
          eq(zaloMessages.status, "queued"),
          lt(zaloMessages.attempts, MAX_ATTEMPTS),
        ),
      )
      .for("update", { of: zaloMessages, skipLocked: true });
    if (!row) return "skipped";
    const { attempts: before, submittedAt, ...rest } = row;
    const message = { ...rest, joinedAt: submittedAt ?? rest.issuedAt };
    const result: ZaloResult = await send(message).catch((e: unknown) => ({
      ok: false as const,
      scope: "temporary" as const,
      error: e instanceof Error ? e.message : String(e),
    }));
    if (result.ok) {
      await tx
        .update(zaloMessages)
        .set({
          status: "sent",
          attempts: before + 1,
          sentAt: new Date(),
          providerMessageId: result.providerMessageId,
          error: "",
        })
        .where(eq(zaloMessages.id, id));
      return "sent";
    }
    const error = result.error.slice(0, 500);
    const triedAt = new Date();
    if (result.scope === "channel") {
      await tx.update(zaloMessages).set({ error, triedAt }).where(eq(zaloMessages.id, id));
      return "paused";
    }
    const attempts = before + 1;
    const failed = result.scope === "recipient" || attempts >= MAX_ATTEMPTS;
    await tx
      .update(zaloMessages)
      .set({ status: failed ? "failed" : "queued", attempts, error, triedAt })
      .where(eq(zaloMessages.id, id));
    return failed ? "failed" : "retry";
  });
}

// failedIds: tin chuyển sang Lỗi trong vòng này, worker báo người xem được hồ sơ đó.
export type QueueTally = Record<SendOutcome, number> & { pausedBy: string; failedIds: string[] };

// Một vòng của worker: mỗi tin đang chờ gửi một lần. Zalo chặn cả OA hoặc mạng hỏng thì dừng vòng: tin còn lại không mất lượt thử.
export async function runZaloQueue(
  send: ZaloSender,
  schoolIds?: string[],
  stopped = () => false,
): Promise<QueueTally> {
  const tally: QueueTally = {
    sent: 0,
    retry: 0,
    failed: 0,
    paused: 0,
    skipped: 0,
    pausedBy: "",
    failedIds: [],
  };
  for (const id of await queuedZaloIds(20, schoolIds)) {
    if (stopped()) break;
    const outcome = await sendOneZalo(id, send);
    tally[outcome] += 1;
    if (outcome === "failed") tally.failedIds.push(id);
    if (outcome === "paused") {
      const [row] = await db
        .select({ error: zaloMessages.error })
        .from(zaloMessages)
        .where(eq(zaloMessages.id, id));
      tally.pausedBy = row?.error ?? "";
    }
    if (outcome === "paused" || outcome === "retry") break;
  }
  return tally;
}

// Lý do worker dừng gửi nằm ở bảng settings để trang Tin Zalo hiện ra; giờ bắt đầu dừng nằm ở updated_at.
export const ZALO_STOP_KEY = "zalo_worker_stop";

// Worker khởi động lại thì ghi lại lý do cũ: cùng lý do thì giữ giờ bắt đầu dừng.
export async function recordZaloStop(reason: string) {
  await db
    .insert(settings)
    .values({ key: ZALO_STOP_KEY, value: reason })
    .onConflictDoUpdate({
      target: settings.key,
      set: {
        value: reason,
        updatedAt: sql`case when ${settings.value} = excluded.value then ${settings.updatedAt} else now() end`,
      },
    });
}

export async function clearZaloStop() {
  await db.delete(settings).where(eq(settings.key, ZALO_STOP_KEY));
}

export async function zaloStop(): Promise<{ reason: string; since: Date } | null> {
  const [row] = await db
    .select({ reason: sql<string>`${settings.value} #>> '{}'`, since: settings.updatedAt })
    .from(settings)
    .where(eq(settings.key, ZALO_STOP_KEY));
  return row ?? null;
}

// Worker không chạy thì không ghi được lý do dừng: số tin chờ lâu vẫn báo ra.
export async function staleZaloCount(actor: SessionUser): Promise<number> {
  const [{ total }] = await db
    .select({ total: count() })
    .from(zaloMessages)
    .innerJoin(customers, eq(customers.id, zaloMessages.customerId))
    .where(
      and(
        scopeOf(actor),
        eq(zaloMessages.status, "queued"),
        sql`${zaloMessages.createdAt} < now() - interval '1 hour'`,
      ),
    );
  return total;
}

// Tin thuộc phạm vi người xem khi hồ sơ của tin nằm trong phạm vi đó.
// Không skip locked: worker giữ khoá dòng trong lúc gọi Zalo, nên Xoá chờ worker xong rồi đọc lại trạng thái.
export async function deleteZalo(
  actor: SessionUser,
  id: string,
  ip: string | null,
): Promise<{ ok: true } | Fail> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        status: zaloMessages.status,
        customerId: zaloMessages.customerId,
        toPhone: zaloMessages.toPhone,
      })
      .from(zaloMessages)
      .innerJoin(customers, eq(customers.id, zaloMessages.customerId))
      .where(and(eq(zaloMessages.id, id), scopeOf(actor)))
      .for("update", { of: zaloMessages });
    if (!row) return fail("Không tìm thấy tin Zalo.", 404);
    if (row.status === "sent") return fail("Tin đã gửi.", 409);
    if (row.status !== "queued") return fail("Tin không còn ở trạng thái Đang gửi.", 409);
    await tx.delete(zaloMessages).where(eq(zaloMessages.id, id));
    await writeAudit(tx, {
      userId: actor.id,
      action: "delete_zalo",
      targetType: "zalo_messages",
      targetId: id,
      detail: { customerId: row.customerId, toPhone: row.toPhone },
      ip,
    });
    return { ok: true as const };
  });
}

const scopeOf = (actor: SessionUser) => customerWhere(actor, parseCustomerFilters({}));

export type ZaloRow = {
  id: string;
  customerId: string;
  fullName: string;
  schoolName: string;
  toPhone: string;
  error: string;
  attempts: number;
  status: ZaloStatus;
  createdAt: Date;
  sentAt: Date | null;
};

function zaloWhere(actor: SessionUser, f: ZaloFilters): SQL | undefined {
  const digits = f.q ? phoneDigits(f.q) : null;
  return and(
    scopeOf(actor),
    latestZaloSend,
    f.status === "all" ? undefined : eq(zaloMessages.status, f.status),
    f.q
      ? digits
        ? or(
            like(zaloMessages.toPhone, containsPattern(digits)),
            like(customers.phone, containsPattern(digits)),
          )
        : likeEachTerm(customers.nameSearch, f.q)
      : undefined,
  );
}

export async function listZalo(
  actor: SessionUser,
  f: ZaloFilters,
  page: number,
): Promise<{ rows: ZaloRow[]; total: number; page: number }> {
  const where = zaloWhere(actor, f);
  const [{ total }] = await db
    .select({ total: count() })
    .from(zaloMessages)
    .innerJoin(customers, eq(customers.id, zaloMessages.customerId))
    .where(where);
  const safePage = Math.min(
    Math.max(1, Math.trunc(page) || 1),
    Math.max(1, Math.ceil(total / PAGE_SIZE)),
  );
  const rows = await db
    .select({
      id: zaloMessages.id,
      customerId: zaloMessages.customerId,
      fullName: customers.fullName,
      schoolName: schools.name,
      toPhone: zaloMessages.toPhone,
      error: zaloMessages.error,
      attempts: zaloMessages.attempts,
      status: zaloMessages.status,
      createdAt: zaloMessages.createdAt,
      sentAt: zaloMessages.sentAt,
    })
    .from(zaloMessages)
    .innerJoin(customers, eq(customers.id, zaloMessages.customerId))
    .innerJoin(schools, eq(schools.id, customers.schoolId))
    .where(where)
    .orderBy(desc(zaloMessages.createdAt), desc(zaloMessages.id))
    .limit(PAGE_SIZE)
    .offset((safePage - 1) * PAGE_SIZE);
  return { rows, total, page: safePage };
}

// Gửi lại thêm lần gửi mới: dòng Lỗi giữ nguyên SĐT, lỗi, số lần gửi (chốt 2026-12-14).
export async function resendZalo(
  actor: SessionUser,
  id: string,
  rawPhone: string,
  ip: string | null,
): Promise<{ ok: true } | Fail> {
  const toPhone = rawPhone.replace(/[\s.]/g, "");
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        status: zaloMessages.status,
        toPhone: zaloMessages.toPhone,
        customerId: zaloMessages.customerId,
        voucherId: zaloMessages.voucherId,
      })
      .from(zaloMessages)
      .innerJoin(customers, eq(customers.id, zaloMessages.customerId))
      .where(and(eq(zaloMessages.id, id), scopeOf(actor)))
      .for("update", { of: zaloMessages });
    if (!row) return fail("Không tìm thấy tin Zalo.", 404);
    if (!/^0[0-9]{9}$/.test(toPhone))
      return fail("SĐT phải có 10 số, bắt đầu bằng 0.", 400, "toPhone");
    if (row.status !== "failed") return fail("Tin này không ở trạng thái lỗi.", 409);
    const last = row.voucherId ? await lastSend(tx, row.voucherId) : null;
    if (last && last.id !== id)
      return fail(last.status === "queued" ? QUEUED : "Mã này đã có lần gửi sau tin này.", 409);
    const messageId = await queueVoucherMessage(tx, row.customerId, row.voucherId, toPhone);
    if (!messageId) return fail(QUEUED, 409);
    await writeAudit(tx, {
      userId: actor.id,
      action: "resend_zalo",
      targetType: "zalo_messages",
      targetId: messageId,
      detail: {
        customerId: row.customerId,
        voucherId: row.voucherId,
        toPhone,
        before: { id, status: row.status, toPhone: row.toPhone },
      },
      ip,
    });
    return { ok: true as const };
  });
}

export async function queueVoucherZalo(
  actor: SessionUser,
  customerId: string,
  voucherId: string,
  ip: string | null,
): Promise<{ ok: true } | Fail> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ phone: customers.phone, parentPhone: customers.parentPhone, dob: customers.dob })
      .from(customers)
      .innerJoin(vouchers, eq(vouchers.customerId, customers.id))
      .where(and(eq(customers.id, customerId), eq(vouchers.id, voucherId), scopeOf(actor)))
      .for("update", { of: customers });
    if (!row) return fail("Không tìm thấy mã voucher.", 404);
    const before = await lastSend(tx, voucherId);
    if (before?.status === "queued") return fail(QUEUED, 409);
    const toPhone = voucherPhone(row);
    const messageId = await queueVoucherMessage(tx, customerId, voucherId, toPhone);
    if (!messageId) return fail(QUEUED, 409);
    await writeAudit(tx, {
      userId: actor.id,
      action: "send_zalo",
      targetType: "zalo_messages",
      targetId: messageId,
      detail: { customerId, voucherId, toPhone, before },
      ip,
    });
    return { ok: true as const };
  });
}
