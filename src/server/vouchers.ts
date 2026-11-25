import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "./db/client";
import {
  banks,
  customerBanks,
  customers,
  insuranceOrders,
  schools,
  vouchers,
  zaloMessages,
} from "./db/schema";
import { writeAudit } from "./audit";
import { schoolLabels } from "./schools";
import { containsPattern, searchTerms } from "./search";
import { can } from "@/lib/permissions";
import { dayRange } from "@/lib/urlParams";
import type { Params } from "@/lib/urlParams";
import { parseVoucherFilters, type VoucherFilters } from "@/lib/voucherFilters";
import { certificateNo, type InsuranceProduct, type OrderStatus } from "@/lib/insurance";
import { voucherState, type VoucherState } from "@/lib/voucherState";
import type { ConfirmPurchaseValues } from "@/lib/voucherForm";
import type { SessionUser } from "@/lib/types";
import { ZALO_KIND_VOUCHER, type ZaloStatus } from "@/lib/zaloFilters";

export const PAGE_SIZE = 15;

export type VoucherRow = {
  id: string;
  code: string;
  customerId: string;
  fullName: string;
  className: string;
  schoolName: string;
  issuedAt: Date;
  zaloStatus: ZaloStatus | null;
  state: VoucherState;
  order: VoucherOrder | null;
  // Thông tin cho hộp Tặng bảo hiểm; người không có quyền Bảo hiểm không nhận.
  info: { parentPhone: string; address: string; dob: string | null } | null;
};

export type VoucherOrder = {
  id: string;
  status: OrderStatus;
  product: InsuranceProduct;
  certificateNo: string;
};

// Câu con ghi rõ "vouchers"."customer_id": Drizzle in cột trần, "customer_id" trong câu con sẽ trỏ nhầm sang bảng con.
const VOUCHER_CUSTOMER = sql.raw(`"vouchers"."customer_id"`);
const VOUCHER_ID = sql.raw(`"vouchers"."id"`);

const insured = sql`exists (select 1 from ${insuranceOrders} o where o.voucher_id = ${VOUCHER_ID} and o.status = 'done')`;

const stateWhere: Record<VoucherState, SQL | undefined> = {
  issued: isNull(vouchers.confirmedAt),
  confirmed: and(isNotNull(vouchers.confirmedAt), sql`not ${insured}`),
  insured: and(isNotNull(vouchers.confirmedAt), insured),
};

export function voucherWhere(f: VoucherFilters): SQL | undefined {
  const { start, end } = dayRange(f.from, f.to);
  return and(
    // Như ô tìm tài khoản của mgst-app: mỗi từ khớp mã hoặc họ tên, "bpt07 phan trang" ra mã BPT07 của Biên Phân Trang.
    and(
      ...searchTerms(f.q).map((t) =>
        or(
          like(vouchers.code, containsPattern(t.toUpperCase())),
          like(customers.nameSearch, containsPattern(t)),
          /^\d+$/.test(t) ? like(customers.parentPhone, containsPattern(t)) : undefined,
        ),
      ),
    ),
    start ? gte(vouchers.issuedAt, start) : undefined,
    end ? lt(vouchers.issuedAt, end) : undefined,
    f.school.length ? inArray(customers.schoolId, f.school) : undefined,
    f.bank.length
      ? sql`exists (select 1 from ${customerBanks} cb where cb.customer_id = ${VOUCHER_CUSTOMER} and cb.status = 'passed' and cb.bank_id in (${sql.join(
          f.bank.map((id) => sql`${id}`),
          sql`, `,
        )}))`
      : undefined,
    f.state ? stateWhere[f.state] : undefined,
    f.zalo
      ? sql`exists (select 1 from ${zaloMessages} m where m.customer_id = ${VOUCHER_CUSTOMER} and m.kind = ${ZALO_KIND_VOUCHER} and m.status = ${f.zalo})`
      : undefined,
  );
}

const voucherColumns = {
  id: vouchers.id,
  code: vouchers.code,
  customerId: vouchers.customerId,
  fullName: customers.fullName,
  className: customers.className,
  schoolName: schools.name,
  issuedAt: vouchers.issuedAt,
  confirmedAt: vouchers.confirmedAt,
  zaloStatus: zaloMessages.status,
  parentPhone: customers.parentPhone,
  address: customers.address,
  dob: customers.dob,
  order: {
    id: insuranceOrders.id,
    status: insuranceOrders.status,
    product: insuranceOrders.product,
    policyNumber: insuranceOrders.policyNumber,
    policyGcn: insuranceOrders.policyGcn,
    serialNumber: insuranceOrders.serialNumber,
  },
};

// Một mã tối đa một đơn chưa huỷ (insurance_orders_one_per_voucher) nên join không nhân dòng.
export const voucherRows = async (
  where: SQL | undefined,
  page: { limit: number; offset: number },
): Promise<VoucherRow[]> => {
  const rows = await db
    .select(voucherColumns)
    .from(vouchers)
    .innerJoin(customers, eq(customers.id, vouchers.customerId))
    .innerJoin(schools, eq(schools.id, customers.schoolId))
    .leftJoin(
      zaloMessages,
      and(
        eq(zaloMessages.customerId, vouchers.customerId),
        eq(zaloMessages.kind, ZALO_KIND_VOUCHER),
      ),
    )
    .leftJoin(
      insuranceOrders,
      and(eq(insuranceOrders.voucherId, vouchers.id), ne(insuranceOrders.status, "cancelled")),
    )
    .where(where)
    .orderBy(desc(vouchers.issuedAt), desc(vouchers.id))
    .limit(page.limit)
    .offset(page.offset);
  return rows.map(({ order, confirmedAt, parentPhone, address, dob, ...r }) => ({
    ...r,
    state: voucherState(confirmedAt, order?.status),
    order: order && {
      id: order.id,
      status: order.status,
      product: order.product,
      certificateNo: certificateNo(order),
    },
    info: { parentPhone, address, dob },
  }));
};

// Quyền Quản lý voucher xem mọi mã đã cấp, không giới hạn theo ngân hàng.
export async function listVouchers(
  actor: SessionUser,
  f: VoucherFilters,
  page: number,
): Promise<{ rows: VoucherRow[]; total: number; page: number }> {
  if (!can(actor, "vouchers")) return { rows: [], total: 0, page: 1 };
  const where = voucherWhere(f);
  const [{ total }] = await db
    .select({ total: count() })
    .from(vouchers)
    .innerJoin(customers, eq(customers.id, vouchers.customerId))
    .where(where);
  const safePage = Math.min(
    Math.max(1, Math.trunc(page) || 1),
    Math.max(1, Math.ceil(total / PAGE_SIZE)),
  );
  const rows = await voucherRows(where, { limit: PAGE_SIZE, offset: (safePage - 1) * PAGE_SIZE });
  const withInfo = can(actor, "insurance");
  return {
    rows: withInfo ? rows : rows.map((r) => ({ ...r, info: null })),
    total,
    page: safePage,
  };
}

// Id trên URL không còn trong DB thì bỏ khỏi bộ lọc, chip và ô chọn không hiện id trần.
export async function readVoucherFilters(sp: Params) {
  const parsed = parseVoucherFilters(sp);
  const [bankOptions, schoolOptions] = await Promise.all([
    db
      .select({ id: banks.id, name: banks.name })
      .from(banks)
      .orderBy(sql`${banks.active} desc`, asc(banks.sortOrder), asc(banks.name)),
    schoolLabels(parsed.school),
  ]);
  const filters: VoucherFilters = {
    ...parsed,
    bank: parsed.bank.filter((id) => bankOptions.some((b) => b.id === id)),
    school: parsed.school.filter((id) => schoolOptions.some((s) => s.id === id)),
  };
  return { filters, banks: bankOptions, schools: schoolOptions };
}

type Fail = { ok: false; message: string; status: 400 | 403 | 404 | 409; field?: string };
const fail = (message: string, status: Fail["status"], field?: string): Fail => ({
  ok: false,
  message,
  status,
  field,
});

// Nhân viên đã đọc tin nhắn có mã trong Zalo OA; chỉ mã đã xác nhận mua mới tạo được đơn bảo hiểm.
export async function confirmPurchase(
  actor: SessionUser,
  id: string,
  values: ConfirmPurchaseValues,
  ip: string | null,
  now = new Date(),
): Promise<{ ok: true } | Fail> {
  if (!can(actor, "vouchers")) return fail("Không có quyền xác nhận mua.", 403);
  return db.transaction(async (tx) => {
    const [voucher] = await tx
      .select({
        customerId: vouchers.customerId,
        issuedAt: vouchers.issuedAt,
        confirmedAt: vouchers.confirmedAt,
      })
      .from(vouchers)
      .where(eq(vouchers.id, id))
      .for("update");
    if (!voucher) return fail("Không tìm thấy mã voucher.", 404);
    if (voucher.confirmedAt) return fail("Mã này đã xác nhận mua.", 409);
    if (values.messageAt > now)
      return fail("Giờ nhận tin không được ở tương lai.", 400, "messageAt");
    // Ô nhập chỉ có tới phút, giờ cấp mã có giây.
    if (values.messageAt.getTime() < Math.floor(voucher.issuedAt.getTime() / 60_000) * 60_000)
      return fail("Giờ nhận tin phải sau lúc cấp mã.", 400, "messageAt");
    await tx
      .update(vouchers)
      .set({ ...values, confirmedAt: now, confirmedBy: actor.id })
      .where(eq(vouchers.id, id));
    await writeAudit(tx, {
      userId: actor.id,
      action: "confirm_purchase",
      targetType: "vouchers",
      targetId: id,
      detail: { customerId: voucher.customerId, ...values },
      ip,
    });
    return { ok: true as const };
  });
}

// Nhân viên xác nhận nhầm mã. Đã có đơn thì bằng chứng mua phải giữ, muốn bỏ phải huỷ đơn trước.
export async function undoPurchase(
  actor: SessionUser,
  id: string,
  ip: string | null,
): Promise<{ ok: true } | Fail> {
  if (!can(actor, "vouchers")) return fail("Không có quyền bỏ xác nhận.", 403);
  return db.transaction(async (tx) => {
    const [voucher] = await tx
      .select({
        customerId: vouchers.customerId,
        confirmedAt: vouchers.confirmedAt,
        confirmedBy: vouchers.confirmedBy,
        messageAt: vouchers.messageAt,
        messageText: vouchers.messageText,
        messageSender: vouchers.messageSender,
      })
      .from(vouchers)
      .where(eq(vouchers.id, id))
      .for("update");
    if (!voucher) return fail("Không tìm thấy mã voucher.", 404);
    if (!voucher.confirmedAt) return fail("Mã này chưa xác nhận mua.", 409);
    const [order] = await tx
      .select({ code: insuranceOrders.code })
      .from(insuranceOrders)
      .where(and(eq(insuranceOrders.voucherId, id), ne(insuranceOrders.status, "cancelled")));
    if (order) return fail(`Mã này đã có đơn ${order.code}.`, 409);
    await tx
      .update(vouchers)
      .set({
        confirmedAt: null,
        confirmedBy: null,
        messageAt: null,
        messageText: "",
        messageSender: "",
      })
      .where(eq(vouchers.id, id));
    await writeAudit(tx, {
      userId: actor.id,
      action: "undo_purchase",
      targetType: "vouchers",
      targetId: id,
      detail: { before: voucher },
      ip,
    });
    return { ok: true as const };
  });
}
