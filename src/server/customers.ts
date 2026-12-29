import { isIP } from "node:net";
import path from "node:path";
import { and, asc, count, eq, inArray, isNull, max, ne } from "drizzle-orm";
import { db } from "./db/client";
import {
  bankGuides,
  bankPhotoSlots,
  banks,
  customerBanks,
  customerSessions,
  customers,
  insuranceOrders,
  proofPhotos,
  referralCodeMonths,
  referralCodeSchools,
  referralCodes,
  schoolClasses,
  schools,
  vouchers,
  zaloMessages,
} from "./db/schema";
import { writeAudit } from "./audit";
import { classForUnit } from "./classes";
import { s3PhotoStore, type PhotoStore } from "./customerPhotos";
import { writeCustomerInfo, type AuditedInfo } from "./customerDetail";
import { syncCustomerStatus } from "./customerStatus";
import { hashToken } from "./auth/session";
import { startCustomerSession, studentTokenFromRequest } from "./customerSessions";
import { bankDoneTextOf } from "./bankDoneTexts";
import { publicSchool } from "./schools";
import { getSettings } from "./settings";
import { giftState } from "./gift";
import { latestZaloSend } from "./zalo/latest";
import { certificateNo, PRODUCT_ISSUING, PRODUCT_LABEL } from "@/lib/insurance";
import { CONSENT_VERSION } from "@/lib/consent";
import {
  appLinksOf,
  storedGuideSteps,
  type StoredGuideSteps,
  type StudentGuideSteps,
} from "@/lib/guideSteps";
import { currentYearMonth, isYearMonth } from "@/lib/month";
import { plain } from "@/lib/text";
import type {
  CustomerEditValues,
  CustomerFormValues,
  CustomerSelfEditInput,
  CustomerSelfEditValues,
  GuideProgressStep,
} from "@/lib/customerForm";
import { voucherPhone } from "@/lib/customerForm";
import type { GiftPayer } from "@/lib/codeForm";
import { bankGiftOf } from "@/lib/giftForm";
import {
  photosEditable,
  type StudentBank,
  type StudentBankInfo,
  type StudentState,
  type StudentVoucher,
} from "@/lib/studentState";
import { voucherState } from "@/lib/voucherState";

export type Customer = typeof customers.$inferSelect;

type Fail = {
  ok: false;
  message: string;
  status: 400 | 404 | 409;
  field?: string;
  duplicate?: true;
};
const fail = (message: string, status: Fail["status"], field?: string): Fail => ({
  ok: false,
  message,
  status,
  field,
});

type Executor = Pick<typeof db, "select">;

type Candidate = {
  id: string;
  bankId: string;
  bankName: string;
  bankKind: "bank" | "wallet";
  bankLogoKey: string | null;
  bankHotline: string | null;
  bankOverview: string | null;
  bankWebsite: string | null;
  bankAppName: string | null;
  bankFoundedYear: number | null;
  bankHeadquarters: string | null;
  bankGiftAmount: number;
  bankGiftCoins: number;
  giftPayer: GiftPayer;
  bankSort: number;
  code: string | null;
  daoSale: string | null;
  guideId: string;
  priority: number;
  createdAt: Date;
  quota: number;
  used: number;
};

// Mã ứng viên của trường: mã đang dùng của ngân hàng đang mở, gắn cho trường. Giữ chỗ thì khoá các dòng mã trước khi đếm lượt.
async function loadCandidates(
  ex: Executor,
  schoolId: string,
  month: string,
  lock = false,
): Promise<Candidate[]> {
  const query = ex
    .select({
      id: referralCodes.id,
      bankId: referralCodes.bankId,
      bankName: banks.name,
      bankKind: banks.kind,
      bankLogoKey: banks.logoKey,
      bankHotline: banks.hotline,
      bankOverview: banks.overview,
      bankWebsite: banks.website,
      bankAppName: banks.appName,
      bankFoundedYear: banks.foundedYear,
      bankHeadquarters: banks.headquarters,
      bankGiftAmount: banks.giftAmount,
      bankGiftCoins: banks.giftCoins,
      giftPayer: referralCodes.giftPayer,
      bankSort: banks.sortOrder,
      code: referralCodes.code,
      daoSale: referralCodes.daoSale,
      guideId: referralCodes.guideId,
      priority: referralCodes.priority,
      monthlyQuota: referralCodes.monthlyQuota,
      createdAt: referralCodes.createdAt,
    })
    .from(referralCodes)
    .innerJoin(
      referralCodeSchools,
      and(
        eq(referralCodeSchools.referralCodeId, referralCodes.id),
        eq(referralCodeSchools.schoolId, schoolId),
      ),
    )
    .innerJoin(banks, eq(banks.id, referralCodes.bankId))
    .where(and(eq(referralCodes.active, true), eq(banks.active, true)))
    .orderBy(referralCodes.id);
  const codes = lock ? await query.for("update", { of: referralCodes }) : await query;
  if (!codes.length) return [];
  const ids = codes.map((c) => c.id);
  // Đếm ở câu riêng sau khi đã khoá: câu đếm chạy sau lượt chờ khoá mới thấy các dòng giữ chỗ vừa commit.
  const [months, used] = await Promise.all([
    ex
      .select({ id: referralCodeMonths.referralCodeId, quota: referralCodeMonths.quota })
      .from(referralCodeMonths)
      .where(
        and(
          inArray(referralCodeMonths.referralCodeId, ids),
          eq(referralCodeMonths.yearMonth, month),
        ),
      ),
    ex
      .select({ id: customerBanks.referralCodeId, n: count() })
      .from(customerBanks)
      .where(and(inArray(customerBanks.referralCodeId, ids), eq(customerBanks.yearMonth, month)))
      .groupBy(customerBanks.referralCodeId),
  ]);
  const quotaOf = new Map(months.map((m) => [m.id, m.quota]));
  const usedOf = new Map(used.map((u) => [u.id, u.n]));
  return codes.map(({ monthlyQuota, ...c }) => ({
    ...c,
    quota: quotaOf.get(c.id) ?? monthlyQuota,
    used: usedOf.get(c.id) ?? 0,
  }));
}

type ProgramBank = Omit<StudentBankInfo, "logoUrl"> & { logoKey: string | null };

function banksOf(candidates: Candidate[]): ProgramBank[] {
  const unique = new Map<string, Candidate>();
  for (const c of candidates) unique.set(c.bankId, c);
  return [...unique.values()]
    .sort((a, b) => a.bankSort - b.bankSort || a.bankName.localeCompare(b.bankName, "vi"))
    .map((c) => ({
      id: c.bankId,
      name: c.bankName,
      kind: c.bankKind,
      logoKey: c.bankLogoKey,
      hotline: c.bankHotline,
      overview: c.bankOverview,
      website: c.bankWebsite,
      appName: c.bankAppName,
      foundedYear: c.bankFoundedYear,
      headquarters: c.bankHeadquarters,
      // Mã Công ty chuyển không có tiền của ngân hàng: xem đúng mã sẽ chia cho học sinh.
      gift:
        pickCode(candidates, c.bankId).giftPayer === "bank"
          ? bankGiftOf({
              kind: c.bankKind,
              giftAmount: c.bankGiftAmount,
              giftCoins: c.bankGiftCoins,
            })
          : null,
    }));
}

const openBanksOf = (candidates: Candidate[], exclude: Set<string>) =>
  banksOf(candidates.filter((c) => c.used < c.quota && !exclude.has(c.bankId)));

async function studentSteps(
  steps: StoredGuideSteps | null,
  store: PhotoStore,
): Promise<StudentGuideSteps | null> {
  if (!steps) return null;
  const { download, code, clip } = steps;
  return {
    download: {
      title: download.title,
      description: download.description,
      // Hướng dẫn tạo sẵn cho ngân hàng mới chưa có link: không hiện nút Tải app.
      links: download.url || download.appStoreUrl ? appLinksOf(download) : null,
    },
    code,
    clip: {
      title: clip.title,
      description: clip.description,
      clipUrl: clip.clipKey ? await store.signGet(clip.clipKey) : null,
    },
  };
}

const withLogoUrls = (list: ProgramBank[], store: PhotoStore) =>
  Promise.all(
    list.map(async ({ logoKey, ...b }) => ({
      ...b,
      logoUrl: logoKey ? await store.signGet(logoKey) : null,
    })),
  );

// Hết lượt chỉ là tạm; mọi ngân hàng của chương trình ở trường đã có dòng thì không còn gì để mở thêm.
function hasAllBanks(candidates: Candidate[], taken: Set<string>): boolean {
  const program = new Set(candidates.map((c) => c.bankId));
  return program.size > 0 && [...program].every((id) => taken.has(id));
}

export const openBanksAtSchool = async (schoolId: string, month = currentYearMonth()) =>
  openBanksOf(await loadCandidates(db, schoolId, month), new Set());

export { newCustomerToken } from "./customerSessions";

export type StudentCustomer = Customer & { sessionId: string };

// Học sinh không có tài khoản: token trên điện thoại là thứ duy nhất chứng minh hồ sơ là của mình.
export async function customerFromRequest(request: Request): Promise<StudentCustomer | null> {
  const token = studentTokenFromRequest(request);
  if (!token) return null;
  const [row] = await db
    .select({ customer: customers, sessionId: customerSessions.id })
    .from(customerSessions)
    .innerJoin(customers, eq(customers.id, customerSessions.customerId))
    .where(
      and(eq(customerSessions.tokenHash, hashToken(token)), isNull(customerSessions.revokedAt)),
    );
  return row ? { ...row.customer, sessionId: row.sessionId } : null;
}

export async function touchCustomer(id: string, sessionId: string): Promise<void> {
  const now = new Date();
  await db.update(customers).set({ lastSeenAt: now }).where(eq(customers.id, id));
  await db
    .update(customerSessions)
    .set({ lastSeenAt: now })
    .where(eq(customerSessions.id, sessionId));
}

export async function createCustomer(
  values: CustomerFormValues,
  ip: string | null,
): Promise<{ ok: true; id: string; token: string } | Fail> {
  const school = await publicSchool(values.schoolId);
  if (!school) return fail("Không tìm thấy trường.", 404, "schoolId");
  if (!school.active) return fail("Trường đã đóng.", 409, "schoolId");
  const nameSearch = plain(values.fullName);
  const [duplicate] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(and(eq(customers.nameSearch, nameSearch), eq(customers.phone, values.phone)))
    .limit(1);
  if (duplicate) return { ...fail("Thông tin đã có hồ sơ.", 409), duplicate: true };
  return db.transaction(async (tx) => {
    let schoolClass: { id: string; name: string } | null;
    if (values.classId) {
      // Khoá chia sẻ: học sinh cùng lớp không chờ nhau, còn sửa tên hay xoá lớp thì chờ lượt tạo này xong.
      const [picked] = await tx
        .select({ id: schoolClasses.id, name: schoolClasses.name, active: schoolClasses.active })
        .from(schoolClasses)
        .where(and(eq(schoolClasses.id, values.classId), eq(schoolClasses.schoolId, school.id)))
        .for("share");
      if (!picked) return fail("Không tìm thấy lớp.", 404, "classId");
      if (!picked.active) return fail("Lớp đã đóng.", 409, "classId");
      schoolClass = picked;
    } else {
      const unit = await classForUnit(tx, school.id, values.className);
      if (!unit.ok) return unit;
      schoolClass = unit.schoolClass;
    }
    const [row] = await tx
      .insert(customers)
      .values({
        schoolId: school.id,
        classId: schoolClass?.id ?? null,
        fullName: values.fullName,
        nameSearch,
        className: schoolClass?.name ?? values.className,
        dob: values.dob,
        phone: values.phone,
        parentPhone: values.parentPhone,
        createdIp: ip && isIP(ip) ? ip : null,
        consentAt: new Date(),
        consentVersion: CONSENT_VERSION,
      })
      .returning({ id: customers.id });
    const { token } = await startCustomerSession(tx, row.id, null);
    return { ok: true as const, id: row.id, token };
  });
}

export async function ownCustomerInfo(
  customer: Customer,
): Promise<{ ok: true; info: CustomerSelfEditInput } | Fail> {
  if (customer.status === "pending_review" || customer.status === "reviewed")
    return fail("Hồ sơ đã gửi kiểm tra.", 409);
  return {
    ok: true,
    info: {
      fullName: customer.fullName,
      className: customer.className,
      dob: customer.dob ?? "",
      phone: customer.phone,
      parentPhone: customer.parentPhone ?? "",
    },
  };
}

// Sửa B1 chỉ khi hồ sơ chưa giữ chỗ: web xoá ngân hàng đang giữ (cancelBanks) xong mới gọi tới đây.
export async function updateOwnCustomer(
  customer: Customer,
  values: CustomerSelfEditValues,
): Promise<{ ok: true } | Fail> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({
        status: customers.status,
        schoolId: customers.schoolId,
        schoolActive: schools.active,
        classId: customers.classId,
      })
      .from(customers)
      .innerJoin(schools, eq(schools.id, customers.schoolId))
      .where(eq(customers.id, customer.id))
      .for("update", { of: customers });
    if (current?.status === "banks_selected") return fail("Hồ sơ đã chọn ngân hàng.", 409);
    if (current?.status !== "new") return fail("Hồ sơ đã gửi kiểm tra.", 409);
    if (!current.schoolActive) return fail("Trường đã đóng.", 409);
    const [duplicate] = await tx
      .select({ id: customers.id })
      .from(customers)
      .where(
        and(
          eq(customers.nameSearch, plain(values.fullName)),
          eq(customers.phone, values.phone),
          ne(customers.id, customer.id),
        ),
      )
      .limit(1);
    if (duplicate) return { ...fail("Thông tin đã có hồ sơ.", 409), duplicate: true as const };
    const unit = await classForUnit(tx, current.schoolId, values.className, current.classId);
    if (!unit.ok) return unit;
    await tx
      .update(customers)
      .set({
        fullName: values.fullName,
        nameSearch: plain(values.fullName),
        classId: unit.schoolClass?.id ?? null,
        className: unit.schoolClass?.name ?? "",
        dob: values.dob,
        phone: values.phone,
        parentPhone: values.parentPhone,
      })
      .where(eq(customers.id, customer.id));
    return { ok: true as const };
  });
}

// Sửa ở màn Kết quả tới khi có ngân hàng Đạt: Đạt cấp voucher theo họ tên, lớp và gửi tin Zalo tới SĐT phụ huynh.
export async function updateOwnDetails(
  customer: Customer,
  values: CustomerEditValues,
  ip: string | null,
): Promise<{ ok: true } | Fail> {
  return db.transaction(async (tx) => {
    // Khoá dòng hồ sơ như lúc đánh dấu Đạt: hai việc chạy cùng lúc thì một trong hai chờ.
    const [before] = await tx
      .select()
      .from(customers)
      .where(eq(customers.id, customer.id))
      .for("update");
    if (!before) return fail("Không tìm thấy hồ sơ.", 404);
    if (before.firstPassedAt) return fail("Đã có ngân hàng Đạt, không sửa được thông tin.", 409);
    const [duplicate] = await tx
      .select({ id: customers.id })
      .from(customers)
      .where(
        and(
          eq(customers.nameSearch, plain(values.fullName)),
          eq(customers.phone, values.phone),
          ne(customers.id, customer.id),
        ),
      )
      .limit(1);
    if (duplicate) return { ...fail("Thông tin đã có hồ sơ.", 409), duplicate: true as const };
    const rows = await tx
      .select({
        id: customerBanks.id,
        guideId: customerBanks.guideId,
        status: customerBanks.status,
      })
      .from(customerBanks)
      .where(eq(customerBanks.customerId, customer.id));
    const pick = ({ fullName, className, dob, phone, parentPhone }: AuditedInfo) => ({
      fullName,
      className,
      dob,
      phone,
      parentPhone,
    });
    const unit = await classForUnit(tx, before.schoolId, values.className, before.classId);
    if (!unit.ok) return unit;
    const saved = pick({ ...values, className: unit.schoolClass?.name ?? "" });
    const classId = unit.schoolClass?.id ?? null;
    await writeCustomerInfo(tx, before, rows, { ...saved, classId });
    await writeAudit(tx, {
      userId: null,
      action: "update_own_customer",
      targetType: "customers",
      targetId: customer.id,
      detail: {
        before: { ...pick(before), classId: before.classId },
        after: { ...saved, classId },
      },
      ip,
    });
    return { ok: true as const };
  });
}

export async function acceptConsent(customer: Customer, ip: string | null): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(customers)
      .set({ consentAt: new Date(), consentVersion: CONSENT_VERSION })
      .where(eq(customers.id, customer.id));
    await writeAudit(tx, {
      userId: null,
      action: "accept_consent",
      targetType: "customers",
      targetId: customer.id,
      detail: { before: customer.consentVersion, after: CONSENT_VERSION },
      ip,
    });
  });
}

// Mã có priority cao nhất còn lượt; cùng priority thì mã tạo trước.
const pickCode = (candidates: Candidate[], bankId: string) =>
  candidates
    .filter((c) => c.bankId === bankId && c.used < c.quota)
    .sort(
      (a, b) =>
        b.priority - a.priority ||
        a.createdAt.getTime() - b.createdAt.getTime() ||
        a.id.localeCompare(b.id),
    )[0];

export async function reserveBanks(
  customer: Customer,
  bankIds: string[],
  month = currentYearMonth(),
): Promise<{ ok: true } | Fail> {
  if (!isYearMonth(month)) throw new Error(`Tháng giữ chỗ sai dạng: ${month}`);
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({
        status: customers.status,
        schoolId: customers.schoolId,
        schoolActive: schools.active,
      })
      .from(customers)
      .innerJoin(schools, eq(schools.id, customers.schoolId))
      .where(eq(customers.id, customer.id))
      .for("update", { of: customers });
    if (!current) return fail("Hồ sơ đã chọn ngân hàng.", 409);
    const taken = await tx
      .select({
        bankId: customerBanks.bankId,
        status: customerBanks.status,
        slot: customerBanks.slot,
        added: customerBanks.added,
      })
      .from(customerBanks)
      .where(eq(customerBanks.customerId, customer.id));
    // Ngân hàng chọn ở bước 2 ban đầu chưa gửi thì làm tiếp ở bước 3; ngân hàng mở thêm chưa gửi không chặn chọn thêm (chốt 2026-12-04).
    if (taken.some((r) => r.status === "selected" && !r.added))
      return fail("Hồ sơ đã chọn ngân hàng.", 409);
    // Trường đóng thì không giữ chỗ mới; học sinh đã giữ chỗ vẫn nộp ảnh và gửi kiểm tra.
    if (!current.schoolActive) return fail("Trường đã đóng.", 409);
    const candidates = await loadCandidates(tx, current.schoolId, month, true);
    const takenIds = new Set(taken.map((r) => r.bankId));
    const open = openBanksOf(candidates, takenIds);
    if (!open.length)
      return hasAllBanks(candidates, takenIds)
        ? fail("Không còn ngân hàng nào để mở thêm.", 409)
        : fail("Ngân hàng đã hết lượt trong tháng này.", 409);
    const chosen = [...new Set(bankIds)];
    if (chosen.some((id) => !open.some((b) => b.id === id)))
      return fail("Ngân hàng vừa hết lượt. Chọn lại.", 409, "bankIds");
    // Chọn từ 1 tới hết ngân hàng còn lượt (chủ dự án chốt 2026-11-17); lượt theo tháng của từng mã vẫn tính như cũ.
    if (!chosen.length) return fail("Chọn ngân hàng.", 400, "bankIds");
    if (chosen.length !== bankIds.length) return fail("Ngân hàng bị trùng.", 400, "bankIds");
    const base = Math.max(0, ...taken.map((r) => r.slot));
    for (const [i, bankId] of chosen.entries()) {
      const code = pickCode(candidates, bankId);
      await tx
        .insert(referralCodeMonths)
        .values({ referralCodeId: code.id, yearMonth: month, quota: code.quota })
        .onConflictDoNothing();
      await tx.insert(customerBanks).values({
        customerId: customer.id,
        bankId,
        slot: base + i + 1,
        added: taken.length > 0,
        referralCodeId: code.id,
        referralCode: code.code ?? "",
        daoSale: code.daoSale ?? "",
        guideId: code.guideId,
        yearMonth: month,
      });
    }
    await syncCustomerStatus(tx, customer.id);
    return { ok: true as const };
  });
}

const GUIDE_PROGRESS_COLUMN = {
  video: "videoWatchedAt",
  link: "linkOpenedAt",
  referralCode: "referralCodeCopiedAt",
  daoSale: "daoSaleCopiedAt",
} as const satisfies Record<GuideProgressStep, keyof typeof customerBanks.$inferSelect>;

// Không ghi audit_log như nộp ảnh: đây là bước học sinh tự làm trên máy mình, không đổi hồ sơ.
export async function markGuideProgress(
  customer: Customer,
  input: { customerBankId: string; step: GuideProgressStep },
): Promise<{ ok: true } | Fail> {
  const key = GUIDE_PROGRESS_COLUMN[input.step];
  const own = and(
    eq(customerBanks.id, input.customerBankId),
    eq(customerBanks.customerId, customer.id),
  );
  const [row] = await db.select({ id: customerBanks.id }).from(customerBanks).where(own);
  if (!row) return fail("Không tìm thấy ngân hàng.", 404);
  await db
    .update(customerBanks)
    .set({ [key]: new Date() })
    .where(and(own, isNull(customerBanks[key])));
  return { ok: true };
}

async function chosenBanks(customer: Customer, store: PhotoStore): Promise<StudentBank[]> {
  const rows = await db
    .select({
      id: customerBanks.id,
      bankId: customerBanks.bankId,
      bankCode: banks.code,
      name: banks.name,
      appName: banks.appName,
      logoKey: banks.logoKey,
      slot: customerBanks.slot,
      status: customerBanks.status,
      failReason: customerBanks.failReason,
      added: customerBanks.added,
      videoWatchedAt: customerBanks.videoWatchedAt,
      linkOpenedAt: customerBanks.linkOpenedAt,
      referralCodeCopiedAt: customerBanks.referralCodeCopiedAt,
      daoSaleCopiedAt: customerBanks.daoSaleCopiedAt,
      referralCode: customerBanks.referralCode,
      daoSale: customerBanks.daoSale,
      guideId: customerBanks.guideId,
      guideSteps: bankGuides.steps,
      qrKey: referralCodes.qrKey,
      openUrl: referralCodes.openUrl,
      kind: banks.kind,
      giftPayer: referralCodes.giftPayer,
      giftAmount: banks.giftAmount,
      giftCoins: banks.giftCoins,
      giftPaidAt: customerBanks.giftPaidAt,
    })
    .from(customerBanks)
    .innerJoin(banks, eq(banks.id, customerBanks.bankId))
    .innerJoin(referralCodes, eq(referralCodes.id, customerBanks.referralCodeId))
    // Các bước đọc theo hướng dẫn mã đang chọn; khung ảnh theo hướng dẫn lưu ở dòng, để dòng đã nộp ảnh giữ bộ ảnh cũ (phác thảo 2026-12-08).
    .innerJoin(bankGuides, eq(bankGuides.id, referralCodes.guideId))
    .where(eq(customerBanks.customerId, customer.id))
    .orderBy(asc(customerBanks.slot));
  // Hướng dẫn và mã chỉ cần cho dòng đang chọn ở B3; khung ảnh thêm cho dòng Chờ kiểm tra để học sinh đổi ảnh.
  const guide = rows.some((r) => photosEditable(r.status));
  const [slots, photos] = guide
    ? await Promise.all([
        db
          .select()
          .from(bankPhotoSlots)
          .where(
            and(
              inArray(
                bankPhotoSlots.guideId,
                rows.map((r) => r.guideId),
              ),
              isNull(bankPhotoSlots.removedAt),
            ),
          )
          .orderBy(asc(bankPhotoSlots.sortOrder), asc(bankPhotoSlots.name)),
        db
          .select()
          .from(proofPhotos)
          .where(
            and(
              inArray(
                proofPhotos.customerBankId,
                rows.map((r) => r.id),
              ),
              isNull(proofPhotos.replacedAt),
            ),
          ),
      ])
    : [[], []];
  const sign = (key: string | null) => (key ? store.signGet(key) : Promise.resolve(null));
  return Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      bankId: r.bankId,
      bankCode: r.bankCode,
      name: r.name,
      kind: r.kind,
      appName: r.appName,
      logoUrl: await sign(r.logoKey),
      slot: r.slot,
      status: r.status,
      failReason: r.status === "failed" ? r.failReason : "",
      added: r.added,
      videoWatched: r.videoWatchedAt !== null,
      linkOpened: r.linkOpenedAt !== null,
      referralCodeCopied: r.referralCodeCopiedAt !== null,
      daoSaleCopied: r.daoSaleCopiedAt !== null,
      referralCode: r.status === "selected" ? r.referralCode : "",
      daoSale: r.status === "selected" ? r.daoSale : "",
      qrUrl: r.status === "selected" ? await sign(r.qrKey) : null,
      openUrl: r.status === "selected" ? r.openUrl : null,
      steps:
        r.status === "selected" ? await studentSteps(storedGuideSteps(r.guideSteps), store) : null,
      slots: await Promise.all(
        slots
          .filter((s) => photosEditable(r.status) && s.guideId === r.guideId)
          .map(async (s) => {
            const photo = photos.find((p) => p.customerBankId === r.id && p.slotId === s.id);
            return {
              id: s.id,
              name: s.name,
              sampleUrl: await sign(s.sampleKey),
              photo: photo
                ? { url: await store.signGet(photo.s3Key), sizeBytes: photo.sizeBytes ?? 0 }
                : null,
            };
          }),
      ),
      gift:
        r.status !== "selected" && r.giftPayer === "bank"
          ? { ...bankGiftOf(r), paid: r.giftPaidAt !== null }
          : null,
      giftOffer: r.status === "selected" && r.giftPayer === "bank" ? bankGiftOf(r) : null,
    })),
  );
}

export async function studentState(
  customer: Customer,
  month = currentYearMonth(),
  store: PhotoStore = s3PhotoStore,
): Promise<StudentState> {
  const [school] = await db
    .select({ id: schools.id, name: schools.name, active: schools.active })
    .from(schools)
    .where(eq(schools.id, customer.schoolId));
  const settings = await getSettings();
  const status = customer.status;
  const chosen = await chosenBanks(customer, store);
  const firstRoundOpen = chosen.some((b) => b.status === "selected" && !b.added);
  let eligibleBanks: StudentState["eligibleBanks"] = [];
  const candidates = await loadCandidates(db, customer.schoolId, month);
  const openable = openBanksOf(candidates, new Set(chosen.map((b) => b.bankId)));
  // Hồ sơ mới, hay đã gửi hết ngân hàng chọn ở bước 2 ban đầu: tính ngân hàng còn mở thêm được, bỏ ngân hàng đã có dòng.
  if (
    status === "new" ||
    (!firstRoundOpen && (status === "pending_review" || status === "reviewed"))
  )
    eligibleBanks = await withLogoUrls(openable, store);
  const done = status === "pending_review" || status === "reviewed";
  const vouchers = done ? await studentVouchers(customer, store) : [];
  // Hồ sơ lưu giờ gửi lần đầu; ngân hàng mở thêm gửi sau có giờ gửi riêng.
  const [pending] = chosen.some((b) => b.status === "pending")
    ? await db
        .select({ at: max(customerBanks.submittedAt) })
        .from(customerBanks)
        .where(and(eq(customerBanks.customerId, customer.id), eq(customerBanks.status, "pending")))
    : [];
  return {
    customer: {
      id: customer.id,
      fullName: customer.fullName,
      className: customer.className,
      status,
    },
    school,
    pendingSince: pending?.at ? new Date(pending.at).toISOString() : null,
    dob: customer.dob,
    phone: customer.phone,
    parentPhone: customer.parentPhone,
    needsConsent: customer.consentVersion !== CONSENT_VERSION,
    vouchers,
    eligibleBanks,
    // Hộp chúc mừng ghi "Hoàn thành cả y ngân hàng": y là ngân hàng đã chọn cộng ngân hàng của trường còn mở thêm được.
    bankTotal: chosen.length + openable.length,
    banks: chosen,
    zaloUrl: settings.zaloUrl,
    zaloOaUrl: settings.zaloOaUrl,
    thanksText: settings.thanksText,
    bankDoneText: await bankDoneTextOf(customer.schoolId),
    gifts: await giftState(customer.id),
  };
}

// Mã voucher chỉ đi qua tin Zalo nên không có trong dữ liệu trả về web. Giấy chứng nhận chỉ hiện khi đơn còn hiệu lực đã Hoàn thành.
async function studentVouchers(customer: Customer, store: PhotoStore): Promise<StudentVoucher[]> {
  const rows = await db
    .select({
      bankId: customerBanks.bankId,
      bankName: banks.name,
      toPhone: zaloMessages.toPhone,
      order: {
        code: insuranceOrders.code,
        status: insuranceOrders.status,
        product: insuranceOrders.product,
        policyNumber: insuranceOrders.policyNumber,
        policyGcn: insuranceOrders.policyGcn,
        serialNumber: insuranceOrders.serialNumber,
        certificateKey: insuranceOrders.certificateKey,
      },
    })
    .from(vouchers)
    .leftJoin(customerBanks, eq(customerBanks.id, vouchers.customerBankId))
    .leftJoin(banks, eq(banks.id, customerBanks.bankId))
    .leftJoin(
      insuranceOrders,
      and(eq(insuranceOrders.voucherId, vouchers.id), ne(insuranceOrders.status, "cancelled")),
    )
    .leftJoin(zaloMessages, and(eq(zaloMessages.voucherId, vouchers.id), latestZaloSend))
    .where(eq(vouchers.customerId, customer.id))
    .orderBy(asc(vouchers.issuedAt), asc(vouchers.id));
  return Promise.all(
    rows.map(async ({ bankId, bankName, order, toPhone }) => {
      const state = voucherState(order?.status);
      return {
        bankId,
        bankName,
        state,
        // Nhân viên xoá tin Đang gửi của mã chưa gửi lần nào khác thì mã không còn tin: lấy số sẽ nhận tin.
        zalo: { phone: toPhone ?? voucherPhone(customer) },
        issuing: order && state === "ordered" ? PRODUCT_ISSUING[order.product] : null,
        certificate:
          order?.status === "done" && order.certificateKey
            ? {
                product: PRODUCT_LABEL[order.product],
                number: certificateNo(order),
                url: await store.signGet(order.certificateKey),
                downloadUrl: await store.signGet(
                  order.certificateKey,
                  `${order.code}${path.extname(order.certificateKey)}`,
                ),
              }
            : null,
      };
    }),
  );
}
