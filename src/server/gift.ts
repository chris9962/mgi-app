import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "./db/client";
import { banks, customerBanks, customers, giftClaims, referralCodes, users } from "./db/schema";
import { writeAudit } from "./audit";
import { isUniqueViolation } from "./db/errors";
import type { Customer } from "./customers";
import { bankGiftOf, type GiftFormValues } from "@/lib/giftForm";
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

// Ngân hàng Đạt theo thứ tự Đạt (chốt 2026-12-04): quà khai tài khoản của mã Công ty chuyển có từ ngân hàng thứ 2.
async function passedBanks(
  ex: Executor,
  customerId: string,
): Promise<{ id: string; name: string; kind: "bank" | "wallet"; bankPays: boolean }[]> {
  return ex
    .select({
      id: banks.id,
      name: banks.name,
      kind: banks.kind,
      bankPays: sql<boolean>`${referralCodes.giftPayer} = 'bank'`,
    })
    .from(customerBanks)
    .innerJoin(banks, eq(banks.id, customerBanks.bankId))
    .innerJoin(referralCodes, eq(referralCodes.id, customerBanks.referralCodeId))
    .where(and(eq(customerBanks.customerId, customerId), eq(customerBanks.status, "passed")))
    .orderBy(asc(customerBanks.reviewedAt), asc(customerBanks.slot));
}

const receiveBanks = alias(banks, "receive_banks");

const claimsOf = (ex: Executor, customerId: string) =>
  ex
    .select({
      id: giftClaims.id,
      bankId: giftClaims.bankId,
      bankName: banks.name,
      receiveBankId: sql<string>`coalesce(${giftClaims.receiveBankId}, ${giftClaims.bankId})`,
      receiveBankName: sql<string>`coalesce(${receiveBanks.name}, ${banks.name})`,
      accountNumber: giftClaims.accountNumber,
      accountName: giftClaims.accountName,
      createdAt: giftClaims.createdAt,
      paidAt: giftClaims.paidAt,
      paidById: giftClaims.paidBy,
      paidBy: users.fullName,
    })
    .from(giftClaims)
    .innerJoin(banks, eq(banks.id, giftClaims.bankId))
    .leftJoin(receiveBanks, eq(receiveBanks.id, giftClaims.receiveBankId))
    .leftJoin(users, eq(users.id, giftClaims.paidBy))
    .where(eq(giftClaims.customerId, customerId))
    .orderBy(asc(giftClaims.createdAt), asc(giftClaims.id));

type Claim = Awaited<ReturnType<typeof claimsOf>>[number];

type Passed = Awaited<ReturnType<typeof passedBanks>>;

const receiversOf = (passed: Passed) =>
  passed.filter((b) => b.kind === "bank").map((b) => ({ bankId: b.id, bankName: b.name }));

const bankPaysOf = (passed: Passed, bankId: string) =>
  passed.some((b) => b.id === bankId && b.bankPays);

export async function giftState(customerId: string): Promise<StudentGift[]> {
  const [passed, claims] = await Promise.all([
    passedBanks(db, customerId),
    claimsOf(db, customerId),
  ]);
  // Thứ tự Đạt tính trên mọi ngân hàng; quà khai tài khoản chỉ còn ở mã Công ty chuyển.
  const slots = giftSlots(passed, claims).filter((s) => !bankPaysOf(passed, s.bankId));
  return slots.map(({ bankId, bankName, claim }) => {
    const wallet = passed.some((b) => b.id === bankId && b.kind === "wallet");
    return {
      bankId,
      bankName,
      wallet,
      receivers: wallet ? receiversOf(passed) : [],
      claim: claim && {
        bankId: claim.receiveBankId,
        bankName: claim.receiveBankName,
        accountNumber: claim.accountNumber,
        accountName: claim.accountName,
        paidAt: claim.paidAt?.toISOString() ?? null,
      },
    };
  });
}

const giftPaidUsers = alias(users, "gift_paid_users");

// Plan 2026-12-09: tab Quà tặng bỏ dòng Không đạt.
async function bankGiftsOf(customerId: string) {
  const rows = await db
    .select({
      customerBankId: customerBanks.id,
      bankId: customerBanks.bankId,
      bankName: banks.name,
      status: customerBanks.status,
      kind: banks.kind,
      giftAmount: banks.giftAmount,
      giftCoins: banks.giftCoins,
      paidAt: customerBanks.giftPaidAt,
      paidById: customerBanks.giftPaidBy,
      paidBy: giftPaidUsers.fullName,
    })
    .from(customerBanks)
    .innerJoin(banks, eq(banks.id, customerBanks.bankId))
    .innerJoin(referralCodes, eq(referralCodes.id, customerBanks.referralCodeId))
    .leftJoin(giftPaidUsers, eq(giftPaidUsers.id, customerBanks.giftPaidBy))
    .where(
      and(
        eq(customerBanks.customerId, customerId),
        inArray(customerBanks.status, ["pending", "passed"]),
        eq(referralCodes.giftPayer, "bank"),
      ),
    )
    .orderBy(asc(customerBanks.slot));
  return rows.map(({ kind, giftAmount, giftCoins, ...r }) => ({
    ...r,
    value: bankGiftOf({ kind, giftAmount, giftCoins }),
  }));
}

// banks: quà của mã Ngân hàng tự chuyển. slots, waiting: quà khai tài khoản của mã Công ty chuyển.
// waiting: dòng đã khai mà chưa thành quà, như dòng khai trước 2026-12-04 của ngân hàng chưa Đạt; chưa đánh dấu chuyển được.
export type GiftDetail = {
  banks: Awaited<ReturnType<typeof bankGiftsOf>>;
  slots: GiftSlot<Claim>[];
  waiting: (Claim & { bankPassed: boolean })[];
};

export async function giftDetail(customerId: string): Promise<GiftDetail> {
  const [bankGifts, passed, claims] = await Promise.all([
    bankGiftsOf(customerId),
    passedBanks(db, customerId),
    claimsOf(db, customerId),
  ]);
  const slots = giftSlots(passed, claims).filter((s) => !bankPaysOf(passed, s.bankId));
  const waiting = claims
    .filter((c) => !slots.some((s) => s.claim === c))
    .map((c) => ({ ...c, bankPassed: passed.some((b) => b.id === c.bankId) }));
  return { banks: bankGifts, slots, waiting };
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
      const passed = await passedBanks(tx, customer.id);
      const slots = giftSlots(passed, await claimsOf(tx, customer.id));
      if (!slots.length) return fail("Chưa đủ điều kiện nhận quà.", 409);
      const slot = slots.find((s) => s.bankId === values.bankId);
      if (!slot) return fail("Ngân hàng này không có quà.", 400, "bankId");
      if (slot.claim) return fail("Đã nhập thông tin nhận quà.", 409);
      if (bankPaysOf(passed, slot.bankId)) return fail("Ngân hàng tự chuyển quà này.", 409);
      const wallet = passed.some((b) => b.id === slot.bankId && b.kind === "wallet");
      const receiveBankId = wallet ? values.receiveBankId : slot.bankId;
      if (!receiveBankId || !receiversOf(passed).some((b) => b.bankId === receiveBankId))
        return fail("Chọn ngân hàng nhận", 400, "receiveBankId");
      await tx.insert(giftClaims).values({
        customerId: customer.id,
        bankId: values.bankId,
        receiveBankId,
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
    const slots = giftSlots(await passedBanks(tx, customerId), await claimsOf(tx, customerId));
    if (!slots.some((s) => s.claim?.id === claim.id))
      return fail("Ngân hàng chưa Đạt, chưa chuyển quà được.", 409);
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

// Mã Ngân hàng tự chuyển: ngân hàng chuyển khi học sinh gửi kiểm tra, không chờ nhân viên chấm Đạt (plan 2026-12-09 luật 17).
export async function markBankGiftPaid(
  actor: SessionUser,
  customerId: string,
  customerBankId: string,
  ip: string | null,
): Promise<{ ok: true } | Fail> {
  if (!can(actor, "vouchers")) return fail("Không có quyền đánh dấu chuyển quà.", 403);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        status: customerBanks.status,
        giftPaidAt: customerBanks.giftPaidAt,
        giftPayer: referralCodes.giftPayer,
      })
      .from(customerBanks)
      .innerJoin(referralCodes, eq(referralCodes.id, customerBanks.referralCodeId))
      .where(and(eq(customerBanks.id, customerBankId), eq(customerBanks.customerId, customerId)))
      .for("update", { of: customerBanks });
    if (!row) return fail("Không tìm thấy ngân hàng của học sinh.", 404);
    if (row.giftPayer !== "bank") return fail("Mã này do công ty chuyển quà.", 409);
    if (row.status === "selected") return fail("Ngân hàng chưa gửi kiểm tra.", 409);
    if (row.status === "failed") return fail("Ngân hàng Không đạt.", 409);
    // Chủ dự án chốt 2026-12-11: chỉ đánh dấu dòng Đạt. Dòng đã đánh dấu không trả về Chờ kiểm tra được, nên luôn còn trên trang quản lý.
    if (row.status === "pending") return fail("Ngân hàng chưa Đạt.", 409);
    if (row.giftPaidAt) return fail("Đã đánh dấu ngân hàng chuyển.", 409);
    await tx
      .update(customerBanks)
      .set({ giftPaidAt: new Date(), giftPaidBy: actor.id })
      .where(eq(customerBanks.id, customerBankId));
    await writeAudit(tx, {
      userId: actor.id,
      action: "mark_bank_gift_paid",
      targetType: "customers",
      targetId: customerId,
      detail: { customerBankId },
      ip,
    });
    return { ok: true as const };
  });
}
