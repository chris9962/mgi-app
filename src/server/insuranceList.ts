import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  like,
  lt,
  or,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import sharp from "sharp";
import { db } from "./db/client";
import { customers, insuranceOrderEvents, insuranceOrders, users, vouchers } from "./db/schema";
import { schoolLabels } from "./schools";
import { containsPattern, searchTerms } from "./search";
import { readImage } from "./storage";
import { certificateNo, type InsuranceProduct, type OrderStatus } from "@/lib/insurance";
import { parseInsuranceFilters, type InsuranceFilters } from "@/lib/insuranceFilters";
import { can, idNumberFor } from "@/lib/permissions";
import type { SessionUser } from "@/lib/types";
import { dayRange, type Params } from "@/lib/urlParams";

export const PAGE_SIZE = 15;

export type OrderRow = {
  id: string;
  code: string;
  product: InsuranceProduct;
  status: OrderStatus;
  customerId: string;
  fullName: string;
  className: string;
  schoolName: string;
  certificateNo: string;
  hasCertificate: boolean;
  handledBy: string | null;
  handledByName: string | null;
  createdAt: Date;
};

const handler = alias(users, "handler");
const creator = alias(users, "creator");

function orderWhere(f: InsuranceFilters): SQL | undefined {
  const { start, end } = dayRange(f.from, f.to);
  return and(
    ...searchTerms(f.q).map((t) => {
      const pattern = containsPattern(t);
      return or(
        like(insuranceOrders.code, pattern.toUpperCase()),
        like(customers.nameSearch, pattern),
        // Số giấy do nhân viên gõ ở đơn làm tay có thể là chữ thường.
        ilike(insuranceOrders.policyNumber, pattern),
        ilike(insuranceOrders.policyGcn, pattern),
        ilike(insuranceOrders.serialNumber, pattern),
        /^\d+$/.test(t) ? like(insuranceOrders.phone, pattern) : undefined,
      );
    }),
    start ? gte(insuranceOrders.createdAt, start) : undefined,
    end ? lt(insuranceOrders.createdAt, end) : undefined,
    f.school.length ? inArray(customers.schoolId, f.school) : undefined,
    f.product ? eq(insuranceOrders.product, f.product) : undefined,
    f.status ? eq(insuranceOrders.status, f.status) : undefined,
  );
}

export async function listOrders(
  actor: SessionUser,
  f: InsuranceFilters,
  page: number,
): Promise<{ rows: OrderRow[]; total: number; page: number }> {
  if (!can(actor, "insurance")) return { rows: [], total: 0, page: 1 };
  const where = orderWhere(f);
  const [{ total }] = await db
    .select({ total: count() })
    .from(insuranceOrders)
    .innerJoin(customers, eq(customers.id, insuranceOrders.customerId))
    .where(where);
  const safePage = Math.min(
    Math.max(1, Math.trunc(page) || 1),
    Math.max(1, Math.ceil(total / PAGE_SIZE)),
  );
  const rows = await db
    .select({
      id: insuranceOrders.id,
      code: insuranceOrders.code,
      product: insuranceOrders.product,
      status: insuranceOrders.status,
      customerId: insuranceOrders.customerId,
      fullName: insuranceOrders.fullName,
      className: insuranceOrders.className,
      schoolName: insuranceOrders.schoolName,
      policyNumber: insuranceOrders.policyNumber,
      policyGcn: insuranceOrders.policyGcn,
      serialNumber: insuranceOrders.serialNumber,
      certificateKey: insuranceOrders.certificateKey,
      handledBy: insuranceOrders.handledBy,
      handledByName: handler.fullName,
      createdAt: insuranceOrders.createdAt,
    })
    .from(insuranceOrders)
    .innerJoin(customers, eq(customers.id, insuranceOrders.customerId))
    .leftJoin(handler, eq(handler.id, insuranceOrders.handledBy))
    .where(where)
    .orderBy(desc(insuranceOrders.createdAt), desc(insuranceOrders.id))
    .limit(PAGE_SIZE)
    .offset((safePage - 1) * PAGE_SIZE);
  return {
    rows: rows.map(({ policyNumber, policyGcn, serialNumber, certificateKey, ...r }) => ({
      ...r,
      certificateNo: certificateNo({ product: r.product, policyNumber, policyGcn, serialNumber }),
      hasCertificate: certificateKey !== null,
    })),
    total,
    page: safePage,
  };
}

const PVI360_STATUSES: OrderStatus[] = ["manual_queued", "manual_progress", "awaiting_approval"];

// Extension tạo đơn HSSV trên PVI 360 (việc #116) chỉ tạo được đơn tai nạn học sinh đang chờ hoặc đang làm tay; đơn Chờ duyệt để extension tải GCN khi đã ký.
export async function listPvi360Orders(actor: SessionUser, f: InsuranceFilters, page: number) {
  if (!can(actor, "insurance")) return { rows: [], total: 0, page: 1, pageSize: PAGE_SIZE };
  const statuses = PVI360_STATUSES.includes(f.status as OrderStatus)
    ? [f.status as OrderStatus]
    : PVI360_STATUSES;
  const where = and(
    orderWhere({ ...f, product: "student", status: "" }),
    inArray(insuranceOrders.status, statuses),
  );
  const [{ total }] = await db
    .select({ total: count() })
    .from(insuranceOrders)
    .innerJoin(customers, eq(customers.id, insuranceOrders.customerId))
    .where(where);
  const safePage = Math.min(
    Math.max(1, Math.trunc(page) || 1),
    Math.max(1, Math.ceil(total / PAGE_SIZE)),
  );
  const rows = await db
    .select({
      id: insuranceOrders.id,
      code: insuranceOrders.code,
      status: insuranceOrders.status,
      fullName: insuranceOrders.fullName,
      className: insuranceOrders.className,
      schoolName: insuranceOrders.schoolName,
      startDate: insuranceOrders.startDate,
      endDate: insuranceOrders.endDate,
      handledBy: insuranceOrders.handledBy,
      handledByName: handler.fullName,
      policyNumber: insuranceOrders.policyNumber,
      createdAt: insuranceOrders.createdAt,
    })
    .from(insuranceOrders)
    .innerJoin(customers, eq(customers.id, insuranceOrders.customerId))
    .leftJoin(handler, eq(handler.id, insuranceOrders.handledBy))
    .where(where)
    .orderBy(desc(insuranceOrders.createdAt), desc(insuranceOrders.id))
    .limit(PAGE_SIZE)
    .offset((safePage - 1) * PAGE_SIZE);
  return { rows, total, page: safePage, pageSize: PAGE_SIZE };
}

export async function pvi360Order(actor: SessionUser, id: string) {
  const o = await getOrder(actor, id);
  if (!o) return null;
  return {
    id: o.id,
    code: o.code,
    product: o.product,
    status: o.status,
    fullName: o.fullName,
    parentName: o.parentName,
    address: o.address,
    phone: o.phone,
    dob: o.dob,
    gender: o.gender,
    idNumber: o.idNumber,
    idNumberHidden: o.idNumberHidden,
    startDate: o.startDate,
    endDate: o.endDate,
    fee: o.fee,
    sumInsured: o.sumInsured,
    handledBy: o.handledBy,
  };
}

export const countOrders = async (f: InsuranceFilters): Promise<number> =>
  (
    await db
      .select({ n: count() })
      .from(insuranceOrders)
      .innerJoin(customers, eq(customers.id, insuranceOrders.customerId))
      .where(orderWhere(f))
  )[0].n;

export type ExportOrderRow = Awaited<ReturnType<typeof allOrders>>[number];

// Xuất Excel lấy trọn danh sách theo bộ lọc đang xem, xếp như trang Bảo hiểm.
export async function allOrders(f: InsuranceFilters) {
  return db
    .select({
      code: insuranceOrders.code,
      product: insuranceOrders.product,
      status: insuranceOrders.status,
      fee: insuranceOrders.fee,
      startDate: insuranceOrders.startDate,
      endDate: insuranceOrders.endDate,
      licensePlate: insuranceOrders.licensePlate,
      policyNumber: insuranceOrders.policyNumber,
      policyGcn: insuranceOrders.policyGcn,
      serialNumber: insuranceOrders.serialNumber,
      fullName: insuranceOrders.fullName,
      className: insuranceOrders.className,
      schoolName: insuranceOrders.schoolName,
      createdByName: creator.fullName,
      handledByName: handler.fullName,
      createdAt: insuranceOrders.createdAt,
    })
    .from(insuranceOrders)
    .innerJoin(customers, eq(customers.id, insuranceOrders.customerId))
    .leftJoin(creator, eq(creator.id, insuranceOrders.createdBy))
    .leftJoin(handler, eq(handler.id, insuranceOrders.handledBy))
    .where(orderWhere(f))
    .orderBy(desc(insuranceOrders.createdAt), desc(insuranceOrders.id));
}

// Id trường trên URL không còn trong DB thì bỏ khỏi bộ lọc, chip không hiện id trần.
export async function readInsuranceFilters(sp: Params) {
  const parsed = parseInsuranceFilters(sp);
  const schools = await schoolLabels(parsed.school);
  const filters: InsuranceFilters = {
    ...parsed,
    school: parsed.school.filter((id) => schools.some((s) => s.id === id)),
  };
  return { filters, schools };
}

export async function getOrder(actor: SessionUser, id: string) {
  if (!can(actor, "insurance")) return null;
  const [row] = await db
    .select({
      order: insuranceOrders,
      voucherCode: vouchers.code,
      createdByName: creator.fullName,
      handledByName: handler.fullName,
    })
    .from(insuranceOrders)
    .innerJoin(vouchers, eq(vouchers.id, insuranceOrders.voucherId))
    .leftJoin(creator, eq(creator.id, insuranceOrders.createdBy))
    .leftJoin(handler, eq(handler.id, insuranceOrders.handledBy))
    .where(eq(insuranceOrders.id, id));
  if (!row) return null;
  const events = await db
    .select({
      id: insuranceOrderEvents.id,
      fromStatus: insuranceOrderEvents.fromStatus,
      toStatus: insuranceOrderEvents.toStatus,
      note: insuranceOrderEvents.note,
      userId: insuranceOrderEvents.userId,
      userName: users.fullName,
      createdAt: insuranceOrderEvents.createdAt,
    })
    .from(insuranceOrderEvents)
    .leftJoin(users, eq(users.id, insuranceOrderEvents.userId))
    .where(eq(insuranceOrderEvents.orderId, id))
    .orderBy(desc(insuranceOrderEvents.createdAt), desc(insuranceOrderEvents.id));
  // Một mã chỉ có một đơn chưa huỷ, nên các đơn của mã xếp theo giờ tạo là chuỗi cấp lại. Lọc theo hồ sơ để dùng index.
  const chain = await db
    .select({ id: insuranceOrders.id, code: insuranceOrders.code })
    .from(insuranceOrders)
    .where(
      and(
        eq(insuranceOrders.customerId, row.order.customerId),
        eq(insuranceOrders.voucherId, row.order.voucherId),
      ),
    )
    .orderBy(asc(insuranceOrders.createdAt), asc(insuranceOrders.id));
  const at = chain.findIndex((o) => o.id === id);
  return {
    ...row.order,
    ...idNumberFor(actor, row.order.idNumber),
    voucherCode: row.voucherCode,
    createdByName: row.createdByName,
    handledByName: row.handledByName,
    certificateNo: certificateNo(row.order),
    replaces: chain[at - 1] ?? null,
    replacedBy: chain[at + 1] ?? null,
    events,
  };
}
export type OrderDetail = NonNullable<Awaited<ReturnType<typeof getOrder>>>;

export async function orderCertificate(
  actor: SessionUser,
  id: string,
): Promise<{ code: string; key: string } | null> {
  if (!can(actor, "insurance")) return null;
  const [row] = await db
    .select({ code: insuranceOrders.code, key: insuranceOrders.certificateKey })
    .from(insuranceOrders)
    .where(eq(insuranceOrders.id, id));
  return row?.key ? { code: row.code, key: row.key } : null;
}

// JPEG: Zalo trên máy tính không nhận ảnh WebP trong tin nhắn.
export async function certificateJpeg(key: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const image = await readImage(key);
  if (!image) return null;
  return new Uint8Array(
    await sharp(image).flatten({ background: "#fff" }).jpeg({ quality: 90 }).toBuffer(),
  );
}
