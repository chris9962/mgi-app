import { and, asc, count, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "./db/client";
import {
  bankGuides,
  banks,
  customerBanks,
  proofPhotos,
  referralCodeMonths,
  referralCodeSchools,
  referralCodes,
  schools,
  users,
} from "./db/schema";
import { writeAudit } from "./audit";
import type { Tx } from "./photoChecks";
import { isUniqueViolation } from "./db/errors";
import { matchesEachTerm } from "./search";
import { schoolLabels } from "./schools";
import { can, canManageBank } from "@/lib/permissions";
import { currentYearMonth } from "@/lib/month";
import type { SessionUser } from "@/lib/types";
import type { CodeFormValues, GiftPayer } from "@/lib/codeForm";
import { hasDaoSale } from "@/lib/daoSale";

export const PAGE_SIZE = 15;

export type CodeStatus = "open" | "full" | "stopped";

export type CodeRow = {
  id: string;
  bankId: string;
  guideId: string;
  giftPayer: GiftPayer;
  bankName: string;
  displayName: string;
  code: string | null;
  daoSale: string | null;
  qrKey: string | null;
  openUrl: string | null;
  priority: number;
  monthlyQuota: number;
  active: boolean;
  quota: number;
  used: number;
  passed: number;
  holding: number;
  failed: number;
  status: CodeStatus;
  createdById: string | null;
  createdByName: string | null;
  schools: { id: string; label: string }[];
};

type Fail = { ok: false; message: string; field?: string; status: 400 | 404 | 409 };
const fail = (message: string, status: Fail["status"], field?: string): Fail => ({
  ok: false,
  message,
  status,
  field,
});
const NAME_TAKEN = fail("Tên hiển thị đã có trong ngân hàng này.", 409, "displayName");
const nameRace = (e: unknown): Fail => {
  if (isUniqueViolation(e, "referral_codes_bank_display_name")) return NAME_TAKEN;
  throw e;
};

// Trường gắn thêm phải còn mở; trường đã gắn rồi mới đóng thì giữ, không thì sửa mã cũng bị chặn.
async function schoolsOk(ids: string[], kept: string[] = []): Promise<boolean> {
  const added = [...new Set(ids)].filter((id) => !kept.includes(id));
  if (!added.length) return true;
  const rows = await db
    .select({ id: schools.id })
    .from(schools)
    .where(and(inArray(schools.id, added), eq(schools.active, true)));
  return rows.length === added.length;
}
const SCHOOLS_BAD = fail("Có trường đã đóng hoặc không còn.", 400, "schoolIds");

// Câu đếm con ghi rõ "referral_codes"."id", không để Drizzle in "id" trần trỏ nhầm sang bảng con.
const CODE_ID = sql.raw(`"referral_codes"."id"`);
const countWhere = (month: string, statuses: string[]) =>
  sql<number>`(select count(*)::int from customer_banks cb where cb.referral_code_id = ${CODE_ID} and cb.year_month = ${month} and cb.status in (${sql.join(
    statuses.map((s) => sql`${s}`),
    sql`, `,
  )}))`;

const scopeOf = (actor: SessionUser) =>
  can(actor, "manage_banks")
    ? undefined
    : inArray(
        referralCodes.bankId,
        actor.managedBankIds.length
          ? actor.managedBankIds
          : ["00000000-0000-0000-0000-000000000000"],
      );

export async function listCodes(
  actor: SessionUser,
  {
    month,
    q,
    bankId,
    hideStopped,
    page,
  }: { month: string; q: string; bankId: string; hideStopped: boolean; page: number },
): Promise<{ rows: CodeRow[]; total: number; page: number }> {
  const where = and(
    scopeOf(actor),
    bankId ? eq(referralCodes.bankId, bankId) : undefined,
    hideStopped ? eq(referralCodes.active, true) : undefined,
    matchesEachTerm([referralCodes.displayName, referralCodes.code, referralCodes.daoSale], q),
  );
  const [{ total }] = await db.select({ total: count() }).from(referralCodes).where(where);
  const safePage = Math.min(
    Math.max(1, Math.trunc(page) || 1),
    Math.max(1, Math.ceil(total / PAGE_SIZE)),
  );
  const rows = await db
    .select({
      id: referralCodes.id,
      bankId: referralCodes.bankId,
      guideId: referralCodes.guideId,
      giftPayer: referralCodes.giftPayer,
      bankName: banks.name,
      displayName: referralCodes.displayName,
      code: referralCodes.code,
      daoSale: referralCodes.daoSale,
      qrKey: referralCodes.qrKey,
      openUrl: referralCodes.openUrl,
      priority: referralCodes.priority,
      monthlyQuota: referralCodes.monthlyQuota,
      active: referralCodes.active,
      // Tháng chưa có dòng riêng thì dùng số lượt mỗi tháng đang cài.
      quota: sql<number>`coalesce((select m.quota from referral_code_months m where m.referral_code_id = ${CODE_ID} and m.year_month = ${month}), "referral_codes"."monthly_quota")`,
      passed: countWhere(month, ["passed"]),
      holding: countWhere(month, ["selected", "pending"]),
      failed: countWhere(month, ["failed"]),
      createdById: referralCodes.createdBy,
      createdByName: users.fullName,
    })
    .from(referralCodes)
    .innerJoin(banks, eq(banks.id, referralCodes.bankId))
    .leftJoin(users, eq(users.id, referralCodes.createdBy))
    .where(where)
    .orderBy(
      desc(referralCodes.active),
      asc(banks.sortOrder),
      desc(referralCodes.priority),
      asc(referralCodes.displayName),
      asc(referralCodes.id),
    )
    .limit(PAGE_SIZE)
    .offset((safePage - 1) * PAGE_SIZE);
  const links = rows.length
    ? await db
        .select()
        .from(referralCodeSchools)
        .where(
          inArray(
            referralCodeSchools.referralCodeId,
            rows.map((r) => r.id),
          ),
        )
    : [];
  const labels = new Map(
    (await schoolLabels([...new Set(links.map((l) => l.schoolId))])).map((s) => [s.id, s]),
  );
  return {
    total,
    page: safePage,
    rows: rows.map((r) => {
      const used = r.passed + r.holding + r.failed;
      // Lượt đang giữ và lượt không đạt đều chiếm chỗ của tháng.
      const status: CodeStatus = !r.active ? "stopped" : used >= r.quota ? "full" : "open";
      return {
        ...r,
        used,
        status,
        schools: links
          .filter((l) => l.referralCodeId === r.id)
          .flatMap((l) => labels.get(l.schoolId) ?? []),
      };
    }),
  };
}

async function nameTaken(bankId: string, displayName: string, exceptId?: string) {
  const [row] = await db
    .select({ id: referralCodes.id })
    .from(referralCodes)
    .where(
      and(
        eq(referralCodes.bankId, bankId),
        eq(referralCodes.displayName, displayName),
        exceptId ? ne(referralCodes.id, exceptId) : undefined,
      ),
    );
  return Boolean(row);
}

const record = (v: CodeFormValues, bankCode: string) => ({
  guideId: v.guideId,
  giftPayer: v.giftPayer,
  displayName: v.displayName,
  code: v.code,
  daoSale: hasDaoSale(bankCode) ? v.daoSale : null,
  qrKey: v.qrKey,
  openUrl: v.openUrl,
  monthlyQuota: v.monthlyQuota,
  priority: v.priority,
});

// Bước 1 của ngân hàng chỉ có nút mở link này (chốt 2026-12-16); ví giữ flow cũ nên link được để trống.
const OPEN_URL_MISSING = fail("Nhập link mở tài khoản trong QR", 400, "openUrl");

const GUIDE_BAD = fail("Không tìm thấy hướng dẫn.", 400, "guideId");

// Khoá dòng hướng dẫn tới hết transaction: hộp Hướng dẫn xoá hướng dẫn cùng lúc phải chờ rồi đếm lại mã.
async function guideUsable(tx: Tx, bankId: string, guideId: string) {
  const [row] = await tx
    .select({ id: bankGuides.id })
    .from(bankGuides)
    .where(
      and(eq(bankGuides.id, guideId), eq(bankGuides.bankId, bankId), isNull(bankGuides.removedAt)),
    )
    .for("share");
  return Boolean(row);
}

// Học sinh đã chia mã mà chưa nộp ảnh nào thì nộp theo hướng dẫn mới; dòng đã có ảnh giữ bộ ảnh cũ (phác thảo 2026-12-08).
const CB_ID = sql.raw(`"customer_banks"."id"`);
async function moveUnstartedRows(tx: Tx, codeId: string, guideId: string) {
  await tx
    .update(customerBanks)
    .set({ guideId })
    .where(
      and(
        eq(customerBanks.referralCodeId, codeId),
        eq(customerBanks.status, "selected"),
        sql`not exists (select 1 from ${proofPhotos} p where p.customer_bank_id = ${CB_ID} and p.replaced_at is null)`,
      ),
    );
}

export async function createCode(
  actor: SessionUser,
  values: CodeFormValues,
  ip?: string | null,
): Promise<{ ok: true; id: string } | Fail> {
  const [bank] = await db
    .select({ id: banks.id, code: banks.code, active: banks.active, kind: banks.kind })
    .from(banks)
    .where(eq(banks.id, values.bankId));
  if (!bank || !canManageBank(actor, values.bankId))
    return fail("Không tìm thấy ngân hàng.", 404, "bankId");
  // Hộp Thêm mã chỉ liệt kê ngân hàng đang bật; ngân hàng vừa tắt ở tab khác thì máy chủ chặn theo cùng luật.
  if (!bank.active) return fail("Ngân hàng đã tắt.", 400, "bankId");
  if (bank.kind === "bank" && !values.openUrl) return OPEN_URL_MISSING;
  if (await nameTaken(values.bankId, values.displayName)) return NAME_TAKEN;
  if (!(await schoolsOk(values.schoolIds))) return SCHOOLS_BAD;
  return db
    .transaction(async (tx) => {
      if (!(await guideUsable(tx, values.bankId, values.guideId))) return GUIDE_BAD;
      const [row] = await tx
        .insert(referralCodes)
        .values({ ...record(values, bank.code), bankId: values.bankId, createdBy: actor.id })
        .returning({ id: referralCodes.id });
      const schoolIds = [...new Set(values.schoolIds)];
      if (schoolIds.length)
        await tx
          .insert(referralCodeSchools)
          .values(schoolIds.map((schoolId) => ({ referralCodeId: row.id, schoolId })));
      await writeAudit(tx, {
        userId: actor.id,
        action: "create_referral_code",
        targetType: "referral_codes",
        targetId: row.id,
        detail: values,
        ip,
      });
      return { ok: true as const, id: row.id };
    })
    .catch(nameRace);
}

// Ngân hàng của mã không đổi khi sửa: lượt đã giữ chỗ gắn với ngân hàng cũ.
export async function updateCode(
  actor: SessionUser,
  id: string,
  values: CodeFormValues,
  ip?: string | null,
  month = currentYearMonth(),
): Promise<{ ok: true } | Fail> {
  const [before] = await db.select().from(referralCodes).where(eq(referralCodes.id, id));
  if (!before || !canManageBank(actor, before.bankId)) return fail("Không tìm thấy mã.", 404);
  const [bank] = await db
    .select({ code: banks.code, kind: banks.kind })
    .from(banks)
    .where(eq(banks.id, before.bankId));
  if (bank.kind === "bank" && !values.openUrl) return OPEN_URL_MISSING;
  if (await nameTaken(before.bankId, values.displayName, id)) return NAME_TAKEN;
  const linked = (
    await db
      .select({ schoolId: referralCodeSchools.schoolId })
      .from(referralCodeSchools)
      .where(eq(referralCodeSchools.referralCodeId, id))
  ).map((r) => r.schoolId);
  if (!(await schoolsOk(values.schoolIds, linked))) return SCHOOLS_BAD;
  return db
    .transaction(async (tx) => {
      if (!(await guideUsable(tx, before.bankId, values.guideId))) return GUIDE_BAD;
      await tx.update(referralCodes).set(record(values, bank.code)).where(eq(referralCodes.id, id));
      if (values.guideId !== before.guideId) await moveUnstartedRows(tx, id, values.guideId);
      // Sửa số lượt chỉ đổi tháng đang chạy; tháng đã qua giữ số đã chốt.
      if (values.monthlyQuota !== before.monthlyQuota) {
        await tx
          .update(referralCodeMonths)
          .set({ quota: values.monthlyQuota })
          .where(
            and(eq(referralCodeMonths.referralCodeId, id), eq(referralCodeMonths.yearMonth, month)),
          );
      }
      await tx.delete(referralCodeSchools).where(eq(referralCodeSchools.referralCodeId, id));
      const schoolIds = [...new Set(values.schoolIds)];
      if (schoolIds.length)
        await tx
          .insert(referralCodeSchools)
          .values(schoolIds.map((schoolId) => ({ referralCodeId: id, schoolId })));
      await writeAudit(tx, {
        userId: actor.id,
        action: "update_referral_code",
        targetType: "referral_codes",
        targetId: id,
        detail: { before, after: values },
        ip,
      });
      return { ok: true as const };
    })
    .catch(nameRace);
}

export async function setCodeActive(
  actor: SessionUser,
  id: string,
  active: boolean,
  ip?: string | null,
): Promise<{ ok: true } | Fail> {
  const [before] = await db
    .select({ bankId: referralCodes.bankId })
    .from(referralCodes)
    .where(eq(referralCodes.id, id));
  if (!before || !canManageBank(actor, before.bankId)) return fail("Không tìm thấy mã.", 404);
  await db.update(referralCodes).set({ active }).where(eq(referralCodes.id, id));
  await writeAudit(db, {
    userId: actor.id,
    action: active ? "resume_referral_code" : "stop_referral_code",
    targetType: "referral_codes",
    targetId: id,
    ip,
  });
  return { ok: true };
}
