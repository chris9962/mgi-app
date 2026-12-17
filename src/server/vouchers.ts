import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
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
import { schoolLabels } from "./schools";
import { containsPattern, searchTerms } from "./search";
import { latestZaloSend } from "./zalo/latest";
import { can, idNumberFor, type IdNumberView } from "@/lib/permissions";
import { dayRange } from "@/lib/urlParams";
import type { Params } from "@/lib/urlParams";
import { parseVoucherFilters, type VoucherFilters } from "@/lib/voucherFilters";
import { certificateNo, type InsuranceProduct, type OrderStatus } from "@/lib/insurance";
import { voucherState, type VoucherState } from "@/lib/voucherState";
import type { SessionUser } from "@/lib/types";
import type { ZaloStatus } from "@/lib/zaloFilters";

export const PAGE_SIZE = 15;

export type VoucherRow = {
  id: string;
  code: string;
  customerId: string;
  fullName: string;
  className: string;
  schoolName: string;
  issuedAt: Date;
  bankName: string | null;
  zaloStatus: ZaloStatus | null;
  state: VoucherState;
  order: VoucherOrder | null;
  // Điền sẵn hộp Tặng bảo hiểm.
  info: { phone: string; address: string; dob: string | null } & IdNumberView;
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

const orderWith = (status: SQL) =>
  sql`exists (select 1 from ${insuranceOrders} o where o.voucher_id = ${VOUCHER_ID} and ${status})`;

const stateWhere: Record<VoucherState, SQL> = {
  issued: sql`not ${orderWith(sql`o.status <> 'cancelled'`)}`,
  ordered: orderWith(sql`o.status not in ('cancelled', 'done')`),
  insured: orderWith(sql`o.status = 'done'`),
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
          /^\d+$/.test(t) ? like(customers.phone, containsPattern(t)) : undefined,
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
      ? sql`exists (select 1 from ${zaloMessages} where ${sql.raw('"zalo_messages"."voucher_id"')} = ${VOUCHER_ID} and ${sql.raw('"zalo_messages"."status"')} = ${f.zalo} and ${latestZaloSend})`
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
  bankName: banks.name,
  zaloStatus: zaloMessages.status,
  phone: customers.phone,
  address: customers.address,
  dob: customers.dob,
  idNumber: customers.idNumber,
  order: {
    id: insuranceOrders.id,
    status: insuranceOrders.status,
    product: insuranceOrders.product,
    policyNumber: insuranceOrders.policyNumber,
    policyGcn: insuranceOrders.policyGcn,
    serialNumber: insuranceOrders.serialNumber,
  },
};

// Một mã tối đa một đơn chưa huỷ (insurance_orders_one_per_voucher) và chỉ join lần gửi Zalo mới nhất nên join không nhân dòng.
export const voucherRows = async (
  actor: SessionUser,
  where: SQL | undefined,
  page: { limit: number; offset: number },
): Promise<VoucherRow[]> => {
  const rows = await db
    .select(voucherColumns)
    .from(vouchers)
    .innerJoin(customers, eq(customers.id, vouchers.customerId))
    .innerJoin(schools, eq(schools.id, customers.schoolId))
    .leftJoin(customerBanks, eq(customerBanks.id, vouchers.customerBankId))
    .leftJoin(banks, eq(banks.id, customerBanks.bankId))
    .leftJoin(zaloMessages, and(eq(zaloMessages.voucherId, vouchers.id), latestZaloSend))
    .leftJoin(
      insuranceOrders,
      and(eq(insuranceOrders.voucherId, vouchers.id), ne(insuranceOrders.status, "cancelled")),
    )
    .where(where)
    .orderBy(desc(vouchers.issuedAt), desc(vouchers.id))
    .limit(page.limit)
    .offset(page.offset);
  return rows.map(({ order, phone, address, dob, idNumber, ...r }) => ({
    ...r,
    state: voucherState(order?.status),
    order: order && {
      id: order.id,
      status: order.status,
      product: order.product,
      certificateNo: certificateNo(order),
    },
    info: { phone, address, dob, ...idNumberFor(actor, idNumber) },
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
  const rows = await voucherRows(actor, where, {
    limit: PAGE_SIZE,
    offset: (safePage - 1) * PAGE_SIZE,
  });
  return { rows, total, page: safePage };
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
