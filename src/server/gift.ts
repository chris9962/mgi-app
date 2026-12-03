import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { db } from "./db/client";
import { banks, customerBanks, customers, giftClaims, users } from "./db/schema";
import { writeAudit } from "./audit";
import { isUniqueViolation } from "./db/errors";
import type { Customer } from "./customers";
import type { GiftFormValues } from "@/lib/giftForm";
import { giftSlots, type GiftSlot } from "@/lib/giftSlots";
import { can } from "@/lib/permissions";
import type { StudentGift } from "@/lib/studentState";
import type { SessionUser } from "@/lib/types";

type Fail = { ok: false; message: string; status: 400 | 403 | 404 | 409; field?: string };
const fail = (message: string, status: Fail["status"], field?: string): Fail => ({
  ok: false,
  message,
  status,
  field,
});

type Executor = Pick<typeof db, "select">;

// Ngân hàng đã gửi kiểm tra theo thứ tự trong danh sách: từ ngân hàng thứ 2, mỗi ngân hàng một quà.
async function sentBanks(
  ex: Executor,
  customerId: string,
): Promise<{ id: string; name: string }[]> {
  return ex
    .select({ id: banks.id, name: banks.name })
    .from(customerBanks)
    .innerJoin(banks, eq(banks.id, customerBanks.bankId))
    .where(and(eq(customerBanks.customerId, customerId), ne(customerBanks.status, "selected")))
    .orderBy(customerBanks.slot);
}

const claimsOf = (ex: Executor, customerId: string) =>
  ex
    .select({
      id: giftClaims.id,
      bankId: giftClaims.bankId,
      bankName: banks.name,
      accountNumber: giftClaims.accountNumber,
      accountName: giftClaims.accountName,
      createdAt: giftClaims.createdAt,
      paidAt: giftClaims.paidAt,
      paidById: giftClaims.paidBy,
      paidBy: users.fullName,
    })
    .from(giftClaims)
    .innerJoin(banks, eq(banks.id, giftClaims.bankId))
    .leftJoin(users, eq(users.id, giftClaims.paidBy))
    .where(eq(giftClaims.customerId, customerId))
    .orderBy(asc(giftClaims.createdAt), asc(giftClaims.id));

export async function giftState(customerId: string): Promise<StudentGift[]> {
  const [sent, claims] = await Promise.all([sentBanks(db, customerId), claimsOf(db, customerId)]);
  return giftSlots(sent, claims).map(({ bankId, bankName, claim }) => ({
    bankId,
    bankName,
    claim: claim && {
      bankId: claim.bankId,
      bankName: claim.bankName,
      accountNumber: claim.accountNumber,
      accountName: claim.accountName,
      paidAt: claim.paidAt?.toISOString() ?? null,
    },
  }));
}

export type GiftDetail = GiftSlot<Awaited<ReturnType<typeof claimsOf>>[number]>[];

export async function giftDetail(customerId: string): Promise<GiftDetail> {
  const [sent, claims] = await Promise.all([sentBanks(db, customerId), claimsOf(db, customerId)]);
  return giftSlots(sent, claims);
}

export async function claimGift(
  customer: Customer,
  values: GiftFormValues,
): Promise<{ ok: true } | Fail> {
  return db
    .transaction(async (tx) => {
      await tx
        .select({ id: customers.id })
        .from(customers)
        .where(eq(customers.id, customer.id))
        .for("update");
      const slots = giftSlots(await sentBanks(tx, customer.id), await claimsOf(tx, customer.id));
      if (!slots.length) return fail("Chưa đủ điều kiện nhận quà.", 409);
      const slot = slots.find((s) => s.bankId === values.bankId);
      if (!slot) return fail("Ngân hàng này không có quà.", 400, "bankId");
      if (slot.claim) return fail("Đã nhập thông tin nhận quà.", 409);
      await tx.insert(giftClaims).values({
        customerId: customer.id,
        bankId: values.bankId,
        accountNumber: values.accountNumber,
        accountName: values.accountName,
      });
      return { ok: true as const };
    })
    .catch((e: unknown) => {
      if (isUniqueViolation(e, "gift_claims_customer_bank"))
        return fail("Đã nhập thông tin nhận quà.", 409);
      throw e;
    });
}

// Người có quyền Quản lý voucher đánh dấu đã chuyển quà, như trả thưởng voucher.
export async function markGiftPaid(
  actor: SessionUser,
  customerId: string,
  claimId: string,
  ip: string | null,
): Promise<{ ok: true } | Fail> {
  if (!can(actor, "vouchers")) return fail("Không có quyền đánh dấu chuyển quà.", 403);
  return db.transaction(async (tx) => {
    const [claim] = await tx
      .select({ id: giftClaims.id, paidAt: giftClaims.paidAt })
      .from(giftClaims)
      .where(and(eq(giftClaims.id, claimId), eq(giftClaims.customerId, customerId)))
      .for("update");
    if (!claim) return fail("Không tìm thấy tài khoản nhận quà.", 404);
    if (claim.paidAt) return fail("Đã đánh dấu chuyển quà.", 409);
    await tx
      .update(giftClaims)
      .set({ paidAt: new Date(), paidBy: actor.id })
      .where(and(eq(giftClaims.id, claim.id), isNull(giftClaims.paidAt)));
    await writeAudit(tx, {
      userId: actor.id,
      action: "pay_gift",
      targetType: "customers",
      targetId: customerId,
      detail: { claimId },
      ip,
    });
    return { ok: true as const };
  });
}
