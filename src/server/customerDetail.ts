import { and, asc, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "./db/client";
import {
  bankPhotoSlots,
  banks,
  customerBanks,
  customerSessions,
  customers,
  insuranceOrders,
  photoChecks,
  proofPhotos,
  schools,
  userManagedBanks,
  users,
  vouchers,
  zaloMessages,
} from "./db/schema";
import { writeAudit } from "./audit";
import { customerWhere } from "./customerList";
import { giftDetail, type GiftDetail } from "./gift";
import { queuePhotoChecks, type Tx } from "./photoChecks";
import { reopenBlocks } from "./review";
import { classForUnit } from "./classes";
import { customerScope, reviewsBank } from "@/lib/permissions";
import { parseCustomerFilters } from "@/lib/customerFilters";
import type { InsuranceProduct, OrderStatus } from "@/lib/insurance";
import { checkItems, type PhotoCheckView } from "@/lib/photoCheck";
import { plain } from "@/lib/text";
import type { CustomerEditValues } from "@/lib/customerForm";
import type { CustomerBankStatus, CustomerStatus } from "@/lib/studentState";
import type { SessionUser } from "@/lib/types";
import type { ZaloStatus } from "@/lib/zaloFilters";

type Fail = { ok: false; message: string; status: 400 | 404 | 409 | 500; field?: string };
const fail = (message: string, status: Fail["status"], field?: string): Fail => ({
  ok: false,
  message,
  status,
  field,
});
const NOT_FOUND = fail("Không tìm thấy hồ sơ.", 404);

export type DetailPhoto = {
  id: string;
  slotId: string;
  uploaderId: string | null;
  uploadedBy: string | null;
  createdAt: Date;
  // Ảnh học sinh gửi sau giờ gửi kiểm tra của dòng: học sinh đổi ảnh lúc ngân hàng Chờ kiểm tra.
  studentChangedAt: Date | null;
};
export type DetailSlot = { id: string; name: string; removed: boolean; photo: DetailPhoto | null };
export type DetailBank = {
  id: string;
  slot: number;
  bankId: string;
  name: string;
  logoKey: string | null;
  status: CustomerBankStatus;
  referralCode: string;
  daoSale: string;
  managers: { id: string; fullName: string }[];
  reviewerId: string | null;
  reviewer: string | null;
  reviewedAt: Date | null;
  managed: boolean;
  canReopen: boolean;
  note: string;
  failReason: string;
  slots: DetailSlot[];
  photos: DetailPhoto[];
  check: PhotoCheckView | null;
};
export type DetailVoucher = {
  id: string;
  code: string;
  issuedAt: Date;
  bankName: string | null;
  insurance: { id: string; code: string; status: OrderStatus; product: InsuranceProduct } | null;
  // Mỗi lần gửi một dòng, lần mới nhất trước (chốt 2026-12-14).
  zaloSends: DetailZaloSend[];
};
export type DetailZaloSend = {
  id: string;
  status: ZaloStatus;
  toPhone: string;
  createdAt: Date;
  sentAt: Date | null;
  attempts: number;
  error: string;
};

export type CustomerDetail = {
  id: string;
  fullName: string;
  className: string;
  phone: string;
  parentPhone: string | null;
  address: string;
  dob: string | null;
  note: string;
  status: CustomerStatus;
  schoolName: string;
  submittedAt: Date | null;
  lastSeenAt: Date | null;
  duplicates: { id: string; fullName: string; schoolName: string }[];
  // Mỗi mã một thẻ Bảo hiểm và một dòng tin Zalo (chốt 2026-12-10), theo giờ cấp. bankName null: mã không còn gắn dòng ngân hàng.
  vouchers: DetailVoucher[];
  gifts: GiftDetail;
  session: { createdAt: Date; lastSeenAt: Date | null } | null;
  canEdit: boolean;
  banks: DetailBank[];
};

const uploader = alias(users, "uploader");
const voucherBanks = alias(banks, "voucher_banks");

export async function getCustomerDetail(
  actor: SessionUser,
  id: string,
): Promise<CustomerDetail | null> {
  const [c] = await db
    .select({
      id: customers.id,
      fullName: customers.fullName,
      nameSearch: customers.nameSearch,
      className: customers.className,
      phone: customers.phone,
      parentPhone: customers.parentPhone,
      address: customers.address,
      dob: customers.dob,
      note: customers.note,
      status: customers.status,
      schoolName: schools.name,
      submittedAt: customers.submittedAt,
      lastSeenAt: customers.lastSeenAt,
    })
    .from(customers)
    .innerJoin(schools, eq(schools.id, customers.schoolId))
    .where(eq(customers.id, id));
  if (!c) return null;
  const rows = await db
    .select({
      id: customerBanks.id,
      slot: customerBanks.slot,
      bankId: customerBanks.bankId,
      guideId: customerBanks.guideId,
      name: banks.name,
      logoKey: banks.logoKey,
      status: customerBanks.status,
      referralCode: customerBanks.referralCode,
      daoSale: customerBanks.daoSale,
      reviewerId: customerBanks.reviewedBy,
      reviewer: users.fullName,
      reviewedAt: customerBanks.reviewedAt,
      submittedAt: customerBanks.submittedAt,
      note: customerBanks.note,
      failReason: customerBanks.failReason,
    })
    .from(customerBanks)
    .innerJoin(banks, eq(banks.id, customerBanks.bankId))
    .leftJoin(users, eq(users.id, customerBanks.reviewedBy))
    .where(eq(customerBanks.customerId, id))
    .orderBy(asc(customerBanks.slot));
  if (!customerScope(actor).all && !rows.some((r) => reviewsBank(actor, r.bankId))) return null;

  const mine = rows.filter((r) => reviewsBank(actor, r.bankId));
  const mineIds = mine.map((r) => r.id);
  const bankIds = rows.map((r) => r.bankId);
  const [managers, slots, photos, checks, duplicates, voucherRows, orders, messages, [session]] =
    await Promise.all([
      bankIds.length
        ? db
            .select({ bankId: userManagedBanks.bankId, id: users.id, fullName: users.fullName })
            .from(userManagedBanks)
            .innerJoin(users, and(eq(users.id, userManagedBanks.userId), eq(users.active, true)))
            .where(inArray(userManagedBanks.bankId, bankIds))
            .orderBy(asc(users.fullName))
        : [],
      mine.length
        ? db
            .select()
            .from(bankPhotoSlots)
            .where(
              inArray(
                bankPhotoSlots.guideId,
                mine.map((r) => r.guideId),
              ),
            )
            .orderBy(asc(bankPhotoSlots.sortOrder), asc(bankPhotoSlots.name))
        : [],
      mineIds.length
        ? db
            .select({
              id: proofPhotos.id,
              customerBankId: proofPhotos.customerBankId,
              slotId: proofPhotos.slotId,
              uploaderId: proofPhotos.uploadedBy,
              uploadedBy: uploader.fullName,
              createdAt: proofPhotos.createdAt,
            })
            .from(proofPhotos)
            .leftJoin(uploader, eq(uploader.id, proofPhotos.uploadedBy))
            .where(
              and(inArray(proofPhotos.customerBankId, mineIds), isNull(proofPhotos.replacedAt)),
            )
        : [],
      mineIds.length
        ? db
            .selectDistinctOn([photoChecks.customerBankId])
            .from(photoChecks)
            .where(inArray(photoChecks.customerBankId, mineIds))
            .orderBy(photoChecks.customerBankId, desc(photoChecks.createdAt))
        : [],
      db
        .select({ id: customers.id, fullName: customers.fullName, schoolName: schools.name })
        .from(customers)
        .innerJoin(schools, eq(schools.id, customers.schoolId))
        .where(
          and(
            eq(customers.nameSearch, c.nameSearch),
            eq(customers.phone, c.phone),
            ne(customers.id, id),
            customerWhere(actor, parseCustomerFilters({})),
          ),
        )
        .orderBy(asc(customers.createdAt))
        .limit(10),
      db
        .select({
          id: vouchers.id,
          code: vouchers.code,
          issuedAt: vouchers.issuedAt,
          bankName: voucherBanks.name,
        })
        .from(vouchers)
        .leftJoin(customerBanks, eq(customerBanks.id, vouchers.customerBankId))
        .leftJoin(voucherBanks, eq(voucherBanks.id, customerBanks.bankId))
        .where(eq(vouchers.customerId, id))
        .orderBy(asc(vouchers.issuedAt), asc(vouchers.id)),
      // Mã chỉ có một đơn chưa huỷ (insurance_orders_one_per_voucher); đơn huỷ hết thì tặng lại được.
      db
        .select({
          voucherId: insuranceOrders.voucherId,
          id: insuranceOrders.id,
          code: insuranceOrders.code,
          status: insuranceOrders.status,
          product: insuranceOrders.product,
        })
        .from(insuranceOrders)
        .where(and(eq(insuranceOrders.customerId, id), ne(insuranceOrders.status, "cancelled"))),
      db
        .select({
          voucherId: zaloMessages.voucherId,
          id: zaloMessages.id,
          status: zaloMessages.status,
          toPhone: zaloMessages.toPhone,
          createdAt: zaloMessages.createdAt,
          sentAt: zaloMessages.sentAt,
          attempts: zaloMessages.attempts,
          error: zaloMessages.error,
        })
        .from(zaloMessages)
        .where(eq(zaloMessages.customerId, id))
        .orderBy(desc(zaloMessages.createdAt), desc(zaloMessages.id)),
      db
        .select({ createdAt: customerSessions.createdAt, lastSeenAt: customerSessions.lastSeenAt })
        .from(customerSessions)
        .where(and(eq(customerSessions.customerId, id), isNull(customerSessions.revokedAt))),
    ]);
  const blocks = await reopenBlocks(db, id);

  return {
    id: c.id,
    fullName: c.fullName,
    className: c.className,
    phone: c.phone,
    parentPhone: c.parentPhone,
    address: c.address,
    dob: c.dob,
    note: c.note,
    status: c.status,
    schoolName: c.schoolName,
    submittedAt: c.submittedAt,
    lastSeenAt: c.lastSeenAt,
    duplicates,
    vouchers: voucherRows.map((v) => {
      const order = orders.find((o) => o.voucherId === v.id);
      return {
        ...v,
        insurance: order
          ? { id: order.id, code: order.code, status: order.status, product: order.product }
          : null,
        zaloSends: messages
          .filter((m) => m.voucherId === v.id)
          .map((m) => ({
            id: m.id,
            status: m.status,
            toPhone: m.toPhone,
            createdAt: m.createdAt,
            sentAt: m.sentAt,
            attempts: m.attempts,
            error: m.error,
          })),
      };
    }),
    gifts: await giftDetail(id),
    session: session ?? null,
    canEdit: !voucherRows.length,
    banks: rows.map((r) => {
      const managed = mineIds.includes(r.id);
      const current = photos
        .filter((ph) => ph.customerBankId === r.id)
        .map((ph) => ({
          id: ph.id,
          slotId: ph.slotId,
          uploaderId: ph.uploaderId,
          uploadedBy: ph.uploadedBy,
          createdAt: ph.createdAt,
          studentChangedAt:
            !ph.uploaderId && r.submittedAt && ph.createdAt > r.submittedAt ? ph.createdAt : null,
        }));
      const check = checks.find((ch) => ch.customerBankId === r.id);
      return {
        ...r,
        managed,
        canReopen: managed && r.status === "passed" && !blocks.some((b) => b.id === r.id),
        managers: managers
          .filter((m) => m.bankId === r.bankId)
          .map(({ id, fullName }) => ({ id, fullName })),
        note: managed ? r.note : "",
        failReason: managed && r.status === "failed" ? r.failReason : "",
        photos: current,
        // Khung đã bỏ vẫn hiện nếu còn ảnh đang dùng: ảnh đã nộp giữ tên khung.
        slots: managed
          ? slots
              .filter(
                (s) =>
                  s.guideId === r.guideId &&
                  (!s.removedAt || current.some((ph) => ph.slotId === s.id)),
              )
              .map((s) => ({
                id: s.id,
                name: s.name,
                removed: Boolean(s.removedAt),
                photo: current.find((ph) => ph.slotId === s.id) ?? null,
              }))
          : [],
        check: check
          ? {
              status: check.status,
              checkedAt: check.checkedAt?.toISOString() ?? null,
              passed: check.passed,
              total: check.total,
              error: check.error,
              items: checkItems(check.result),
            }
          : null,
      };
    }),
  };
}

export const PHOTO_LINK_SECONDS = 600;

export async function photoForView(
  actor: SessionUser,
  photoId: string,
): Promise<{ ok: true; key: string } | Fail> {
  const [row] = await db
    .select({ key: proofPhotos.s3Key, bankId: customerBanks.bankId })
    .from(proofPhotos)
    .innerJoin(customerBanks, eq(customerBanks.id, proofPhotos.customerBankId))
    .where(eq(proofPhotos.id, photoId));
  if (!row || !reviewsBank(actor, row.bankId)) return fail("Không tìm thấy ảnh.", 404);
  return { ok: true, key: row.key };
}

// Khoá dòng hồ sơ trước khi đọc: đánh dấu Đạt cấp voucher chạy cùng lúc thì một trong hai chờ.
export async function lockCustomer(tx: Tx, actor: SessionUser, id: string) {
  const [c] = await tx.select().from(customers).where(eq(customers.id, id)).for("update");
  if (!c) return null;
  const rows = await tx.select().from(customerBanks).where(eq(customerBanks.customerId, id));
  if (!customerScope(actor).all && !rows.some((r) => reviewsBank(actor, r.bankId))) return null;
  return { customer: c, rows };
}

type CustomerInfoPatch = Partial<
  Pick<
    typeof customers.$inferSelect,
    "fullName" | "className" | "classId" | "phone" | "parentPhone" | "address" | "dob"
  >
>;

export type AuditedInfo = Pick<
  typeof customers.$inferSelect,
  "fullName" | "className" | "dob" | "phone" | "parentPhone"
>;

// Gọi sau khi đã khoá dòng hồ sơ.
export async function writeCustomerInfo(
  tx: Tx,
  before: { id: string; fullName: string },
  rows: { id: string; guideId: string; status: CustomerBankStatus }[],
  patch: CustomerInfoPatch,
) {
  await tx
    .update(customers)
    .set(patch.fullName === undefined ? patch : { ...patch, nameSearch: plain(patch.fullName) })
    .where(eq(customers.id, before.id));
  if (patch.fullName === undefined || patch.fullName === before.fullName) return;
  // Họ tên đổi thì kết quả tìm họ tên trên ảnh cũ không còn đúng; dòng chưa gửi kiểm tra sẽ được xếp lúc gửi.
  const sent = rows.filter((r) => r.status === "pending" || r.status === "failed");
  if (!sent.length) return;
  const named = await tx
    .selectDistinct({ guideId: bankPhotoSlots.guideId })
    .from(bankPhotoSlots)
    .where(
      and(
        inArray(
          bankPhotoSlots.guideId,
          sent.map((r) => r.guideId),
        ),
        isNull(bankPhotoSlots.removedAt),
        eq(bankPhotoSlots.checkName, true),
      ),
    );
  await queuePhotoChecks(
    tx,
    sent.filter((r) => named.some((n) => n.guideId === r.guideId)).map((r) => r.id),
  );
}

// Hồ sơ đã có voucher khoá thông tin học sinh, không khoá ghi chú.
export async function saveCustomerNote(
  actor: SessionUser,
  id: string,
  note: string,
  ip: string | null,
): Promise<{ ok: true } | Fail> {
  return db.transaction(async (tx) => {
    const locked = await lockCustomer(tx, actor, id);
    if (!locked) return NOT_FOUND;
    await tx.update(customers).set({ note }).where(eq(customers.id, id));
    await writeAudit(tx, {
      userId: actor.id,
      action: "save_customer_note",
      targetType: "customers",
      targetId: id,
      detail: { before: locked.customer.note, after: note },
      ip,
    });
    return { ok: true as const };
  });
}

export async function updateCustomerInfo(
  actor: SessionUser,
  id: string,
  values: CustomerEditValues,
  ip: string | null,
): Promise<{ ok: true } | Fail> {
  return db.transaction(async (tx) => {
    const locked = await lockCustomer(tx, actor, id);
    if (!locked) return NOT_FOUND;
    const { customer: before, rows } = locked;
    const [voucher] = await tx
      .select({ id: vouchers.id })
      .from(vouchers)
      .where(eq(vouchers.customerId, id));
    if (voucher) return fail("Hồ sơ đã có voucher, không sửa được thông tin.", 409);
    const unit = await classForUnit(tx, before.schoolId, values.className, before.classId);
    if (!unit.ok) return unit;
    const saved = {
      fullName: values.fullName,
      className: unit.schoolClass?.name ?? "",
      classId: unit.schoolClass?.id ?? null,
      dob: values.dob,
      phone: values.phone,
      // Chủ dự án chốt 2026-12-11: học sinh đã đủ 18 tuổi thì hộp sửa ẩn ô SĐT phụ huynh, máy chủ giữ số đã khai.
      parentPhone: values.parentPhone ?? before.parentPhone,
    };
    await writeCustomerInfo(tx, before, rows, saved);
    const pick = ({ fullName, className, dob, phone, parentPhone }: AuditedInfo) => ({
      fullName,
      className,
      dob,
      phone,
      parentPhone,
    });
    await writeAudit(tx, {
      userId: actor.id,
      action: "update_customer",
      targetType: "customers",
      targetId: id,
      detail: {
        before: { ...pick(before), classId: before.classId },
        after: { ...pick(saved), classId: saved.classId },
      },
      ip,
    });
    return { ok: true as const };
  });
}
