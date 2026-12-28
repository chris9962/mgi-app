import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "./db/client";
import {
  banks,
  customerBanks,
  customers,
  insuranceOrders,
  proofPhotos,
  reviewEvents,
  schools,
  vouchers,
  zaloMessages,
} from "./db/schema";
import { writeAudit } from "./audit";
import { removeQuietly, s3PhotoStore, type PhotoStore } from "./customerPhotos";
import { syncCustomerStatus } from "./customerStatus";
import type { Tx } from "./photoChecks";
import { can, reviewsBank } from "@/lib/permissions";
import type { SessionUser } from "@/lib/types";

type Fail = { ok: false; message: string; status: 403 | 404 | 409 };
const fail = (message: string, status: Fail["status"]): Fail => ({ ok: false, message, status });
const FORBIDDEN = fail("Không có quyền xoá.", 403);
const BANK_NOT_FOUND = fail("Không tìm thấy ngân hàng của hồ sơ.", 404);
const PASSED_WITH_VOUCHER = fail("Hồ sơ đã cấp mã voucher, không xoá được ngân hàng Đạt.", 409);
const ALREADY_SUBMITTED = fail("Ngân hàng đã gửi kiểm tra, không thu hồi được.", 409);

type Store = Pick<PhotoStore, "remove">;

// Đọc khoá ảnh trước khi xoá dòng ngân hàng: cascade xoá dòng ảnh, kể cả ảnh đã bị thay.
async function photoKeys(tx: Tx, rowIds: string[]): Promise<string[]> {
  if (!rowIds.length) return [];
  return (
    await tx
      .select({ key: proofPhotos.s3Key })
      .from(proofPhotos)
      .where(inArray(proofPhotos.customerBankId, rowIds))
  ).map((r) => r.key);
}

export async function deleteCustomer(
  actor: SessionUser,
  id: string,
  ip: string | null,
  store: Store = s3PhotoStore,
): Promise<{ ok: true } | Fail> {
  if (!can(actor, "delete_customers")) return FORBIDDEN;
  const r = await db.transaction(async (tx) => {
    const [c] = await tx
      .select({
        fullName: customers.fullName,
        className: customers.className,
        phone: customers.phone,
        schoolName: schools.name,
      })
      .from(customers)
      .innerJoin(schools, eq(schools.id, customers.schoolId))
      .where(eq(customers.id, id))
      .for("update", { of: customers });
    if (!c) return fail("Không tìm thấy hồ sơ.", 404);
    const rows = await tx
      .select({ id: customerBanks.id, bank: banks.name, status: customerBanks.status })
      .from(customerBanks)
      .innerJoin(banks, eq(banks.id, customerBanks.bankId))
      .where(eq(customerBanks.customerId, id));
    const orders = await tx
      .select({
        code: insuranceOrders.code,
        status: insuranceOrders.status,
        policyNumber: insuranceOrders.policyNumber,
        pviSentAt: insuranceOrders.pviSentAt,
        key: insuranceOrders.certificateKey,
      })
      .from(insuranceOrders)
      .where(eq(insuranceOrders.customerId, id));
    // Đơn chưa huỷ gắn với hợp đồng PVI: xoá hồ sơ là mất chỗ đối chiếu.
    if (orders.some((o) => o.status !== "cancelled"))
      return fail("Hồ sơ có đơn bảo hiểm, huỷ đơn trước khi xoá.", 409);
    const ids = rows.map((row) => row.id);
    const keys = [...(await photoKeys(tx, ids)), ...orders.flatMap((o) => (o.key ? [o.key] : []))];
    const codes = await tx
      .select({ code: vouchers.code })
      .from(vouchers)
      .where(eq(vouchers.customerId, id))
      .orderBy(asc(vouchers.issuedAt));
    if (ids.length) await tx.delete(reviewEvents).where(inArray(reviewEvents.customerBankId, ids));
    await tx.delete(customerBanks).where(eq(customerBanks.customerId, id));
    await tx.delete(zaloMessages).where(eq(zaloMessages.customerId, id));
    await tx.delete(insuranceOrders).where(eq(insuranceOrders.customerId, id));
    await tx.delete(vouchers).where(eq(vouchers.customerId, id));
    await tx.delete(customers).where(eq(customers.id, id));
    const detail = {
      ...c,
      banks: rows.map(({ bank, status }) => ({ bank, status })),
      vouchers: codes.map((v) => v.code),
      orders: orders.map(({ code, status, policyNumber, pviSentAt }) => ({
        code,
        status,
        policyNumber,
        pviSentAt,
      })),
    };
    await writeAudit(tx, {
      userId: actor.id,
      action: "delete_customer",
      targetType: "customers",
      targetId: id,
      detail,
      ip,
    });
    return { ok: true as const, keys };
  });
  if (!r.ok) return r;
  await removeQuietly(store, r.keys);
  return { ok: true };
}

export async function deleteCustomerBank(
  actor: SessionUser,
  customerBankId: string,
  ip: string | null,
  store: Store = s3PhotoStore,
): Promise<{ ok: true; customerId: string } | Fail> {
  if (!can(actor, "delete_customers")) return FORBIDDEN;
  const [target] = await db
    .select({ customerId: customerBanks.customerId })
    .from(customerBanks)
    .where(eq(customerBanks.id, customerBankId));
  if (!target) return BANK_NOT_FOUND;
  const r = await db.transaction(async (tx) => {
    // Khoá hồ sơ như lúc hậu kiểm và học sinh gửi kiểm tra: thao tác cùng hồ sơ chờ nhau.
    await tx
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.id, target.customerId))
      .for("update");
    const [row] = await tx
      .select({
        bank: banks.name,
        slot: customerBanks.slot,
        status: customerBanks.status,
        referralCode: customerBanks.referralCode,
        daoSale: customerBanks.daoSale,
      })
      .from(customerBanks)
      .innerJoin(banks, eq(banks.id, customerBanks.bankId))
      .where(
        and(eq(customerBanks.id, customerBankId), eq(customerBanks.customerId, target.customerId)),
      );
    if (!row) return BANK_NOT_FOUND;
    // Chủ dự án chốt 2026-12-10: mã đã gửi tới học sinh; xoá ngân hàng Đạt thì lượt Đạt sau sẽ cấp thừa mã.
    if (row.status === "passed") {
      const [issued] = await tx
        .select({ id: vouchers.id })
        .from(vouchers)
        .where(eq(vouchers.customerId, target.customerId))
        .limit(1);
      if (issued) return PASSED_WITH_VOUCHER;
    }
    const keys = await photoKeys(tx, [customerBankId]);
    await tx.delete(reviewEvents).where(eq(reviewEvents.customerBankId, customerBankId));
    await tx.delete(customerBanks).where(eq(customerBanks.id, customerBankId));
    await syncCustomerStatus(tx, target.customerId);
    await writeAudit(tx, {
      userId: actor.id,
      action: "delete_customer_bank",
      targetType: "customer_banks",
      targetId: customerBankId,
      detail: { customerId: target.customerId, ...row },
      ip,
    });
    return { ok: true as const, keys };
  });
  if (!r.ok) return r;
  await removeQuietly(store, r.keys);
  return { ok: true, customerId: target.customerId };
}

// Chủ dự án chốt 2026-12-28: người quản ngân hàng của dòng thu hồi dòng Đang tạo để mã giới thiệu có lại một lượt.
export async function reclaimCustomerBank(
  actor: SessionUser,
  customerBankId: string,
  ip: string | null,
  store: Store = s3PhotoStore,
): Promise<{ ok: true; customerId: string } | Fail> {
  const [target] = await db
    .select({ customerId: customerBanks.customerId, bankId: customerBanks.bankId })
    .from(customerBanks)
    .where(eq(customerBanks.id, customerBankId));
  if (!target || !reviewsBank(actor, target.bankId)) return BANK_NOT_FOUND;
  const r = await db.transaction(async (tx) => {
    // Khoá hồ sơ như lúc học sinh gửi kiểm tra: lượt gửi chen vào thì dòng đã sang Chờ kiểm tra khi đọc lại.
    await tx
      .select({ id: customers.id })
      .from(customers)
      .where(eq(customers.id, target.customerId))
      .for("update");
    const [row] = await tx
      .select({
        bank: banks.name,
        slot: customerBanks.slot,
        status: customerBanks.status,
        referralCode: customerBanks.referralCode,
        daoSale: customerBanks.daoSale,
      })
      .from(customerBanks)
      .innerJoin(banks, eq(banks.id, customerBanks.bankId))
      .where(
        and(eq(customerBanks.id, customerBankId), eq(customerBanks.customerId, target.customerId)),
      );
    if (!row) return BANK_NOT_FOUND;
    if (row.status !== "selected") return ALREADY_SUBMITTED;
    const keys = await photoKeys(tx, [customerBankId]);
    await tx.delete(customerBanks).where(eq(customerBanks.id, customerBankId));
    await syncCustomerStatus(tx, target.customerId);
    await writeAudit(tx, {
      userId: actor.id,
      action: "reclaim_customer_bank",
      targetType: "customer_banks",
      targetId: customerBankId,
      detail: { customerId: target.customerId, ...row },
      ip,
    });
    return { ok: true as const, keys };
  });
  if (!r.ok) return r;
  await removeQuietly(store, r.keys);
  return { ok: true, customerId: target.customerId };
}
