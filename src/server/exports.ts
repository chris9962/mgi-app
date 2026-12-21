import { asc, count, eq, inArray, sql } from "drizzle-orm";
import { db } from "./db/client";
import { banks, customers, giftClaims, schools } from "./db/schema";
import { writeAudit } from "./audit";
import { allCustomerBanks, countCustomerBanks, type CustomerBankRow } from "./customerBankList";
import { banksOf, customerOrder, customerWhere } from "./customerList";
import { joinCustomerRows } from "./exportRows";
import { allOrders, countOrders, type ExportOrderRow } from "./insuranceList";
import { allSchools } from "./schools";
import { voucherRows, voucherWhere, type VoucherRow } from "./vouchers";
import { buildExcel, EXCEL_GROUP_COLORS, type ExcelColumn } from "@/lib/excel";
import { CUSTOMER_BANK_STATUS_LABEL, type CustomerBankFilters } from "@/lib/customerBankFilters";
import { CUSTOMER_STATUS_LABEL, type CustomerFilters } from "@/lib/customerFilters";
import { formatDateTime, formatDay } from "@/lib/dates";
import { EXPORT_COLUMNS, type ExportScreen } from "@/lib/exportColumns";
import { GIFT_AMOUNT } from "@/lib/giftForm";
import { giftSlots } from "@/lib/giftSlots";
import { certificateNo, ORDER_STATUS_LABEL, PRODUCT_LABEL } from "@/lib/insurance";
import type { InsuranceFilters } from "@/lib/insuranceFilters";
import { studentLink } from "@/lib/links";
import { can } from "@/lib/permissions";
import type { SessionUser } from "@/lib/types";
import type { VoucherFilters } from "@/lib/voucherFilters";
import { VOUCHER_STATE_LABEL } from "@/lib/voucherState";
import { ZALO_STATUS_LABEL } from "@/lib/zaloFilters";

// Trần số dòng một file: dựng ExcelJS trong bộ nhớ máy chủ, danh sách dài hơn thì lọc bớt.
export const EXPORT_LIMIT = 20_000;

type Fail = { ok: false; message: string; status: 400 | 403 };
export type ExportResult = { ok: true; bytes: Uint8Array; fileName: string } | Fail;

const DENIED: Fail = { ok: false, message: "Không có quyền xuất Excel.", status: 403 };
const tooMany = (n: number): Fail => ({
  ok: false,
  message: `Danh sách có ${n} dòng, quá ${EXPORT_LIMIT} dòng một file. Lọc bớt rồi xuất lại.`,
  status: 400,
});
const NO_COLUMN: Fail = { ok: false, message: "Chọn ít nhất một cột.", status: 400 };
const today = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

type Column<T> = ExcelColumn<T> & { key: string };

const GROUP_COLOR: Record<string, string> = {
  "Học sinh": EXCEL_GROUP_COLORS.customer,
  "Ngân hàng": EXCEL_GROUP_COLORS.account,
  Trường: EXCEL_GROUP_COLORS.customer,
  "Hồ sơ học sinh": EXCEL_GROUP_COLORS.account,
  Voucher: EXCEL_GROUP_COLORS.gift,
  "Đơn bảo hiểm": EXCEL_GROUP_COLORS.insurance,
  "Nhân sự": EXCEL_GROUP_COLORS.staff,
};

// Tên cột và tên nhóm lấy từ danh sách của hộp Xuất Excel, file ghi VIẾT HOA.
function named(screen: ExportScreen, key: string) {
  const c = EXPORT_COLUMNS[screen].find((o) => o.key === key);
  if (!c) throw new Error(`Thiếu cột ${screen}.${key} trong EXPORT_COLUMNS`);
  return {
    key,
    header: c.label.toUpperCase(),
    group: c.group.toUpperCase(),
    groupColor: GROUP_COLOR[c.group],
  };
}

// keys null: người gọi không chọn cột, lấy đủ.
const picked = <T>(columns: Column<T>[], keys: string[] | null): Column<T>[] =>
  keys ? columns.filter((c) => keys.includes(c.key)) : columns;

const withStt = <T>(first: Column<T>, columns: Column<T>[]): ExcelColumn<T>[] => [
  {
    group: first.group,
    groupColor: first.groupColor,
    header: "STT",
    width: 6,
    value: (_, i) => i + 1,
    total: (rows) => rows.length,
  },
  ...columns,
];

type CustomerExportRow = Awaited<ReturnType<typeof customerRows>>[number];

async function customerRows(actor: SessionUser, f: CustomerFilters) {
  const rows = await db
    .select({
      id: customers.id,
      fullName: customers.fullName,
      className: customers.className,
      schoolName: schools.name,
      dob: customers.dob,
      phone: customers.phone,
      parentPhone: customers.parentPhone,
      status: customers.status,
      submittedAt: customers.submittedAt,
    })
    .from(customers)
    .innerJoin(schools, eq(schools.id, customers.schoolId))
    .where(customerWhere(actor, f))
    .orderBy(...customerOrder);
  const ids = rows.map((r) => r.id);
  const [bankRows, gifts] = await Promise.all([
    banksOf(actor, ids),
    ids.length
      ? db
          .select({
            customerId: giftClaims.customerId,
            bankId: giftClaims.bankId,
            receiveBankName: banks.name,
            accountNumber: giftClaims.accountNumber,
            accountName: giftClaims.accountName,
            paidAt: giftClaims.paidAt,
          })
          .from(giftClaims)
          // Quà của ví ghi ngân hàng nhận học sinh chọn; dòng khai trước 2026-12-04 nhận ở chính ngân hàng có quà.
          .innerJoin(
            banks,
            eq(banks.id, sql`coalesce(${giftClaims.receiveBankId}, ${giftClaims.bankId})`),
          )
          .where(inArray(giftClaims.customerId, ids))
          .orderBy(asc(giftClaims.createdAt), asc(giftClaims.id))
      : [],
  ]);
  const giftsOf = new Map<string, typeof gifts>();
  for (const g of gifts) giftsOf.set(g.customerId, [...(giftsOf.get(g.customerId) ?? []), g]);
  return joinCustomerRows(rows, bankRows, []).map((r) => {
    // Cùng thứ tự Đạt và cùng hàm giftSlots với tab Quà: dòng khai chưa thành quà không hiện trong file.
    const passed = r.banks
      .filter((b) => b.status === "passed")
      .sort(
        (a, b) =>
          (a.reviewedAt?.getTime() ?? 0) - (b.reviewedAt?.getTime() ?? 0) || a.slot - b.slot,
      );
    return {
      ...r,
      firstPassedBankId: passed[0]?.bankId ?? null,
      // Như giftState: thứ tự Đạt tính trên mọi ngân hàng, quà khai tài khoản chỉ còn ở mã Công ty chuyển.
      gifts: giftSlots(
        passed.map((b) => ({ id: b.bankId, name: b.name })),
        giftsOf.get(r.id) ?? [],
      ).filter((s) => passed.find((b) => b.bankId === s.bankId)?.giftPayer !== "bank"),
    };
  });
}

type ExportBank = { id: string; code: string };

// Mỗi ngân hàng một nhóm cột chuyển khoản quà (chốt 2026-12-04, docs/2026-12-04-customer-export-bank-transfer.html).
const bankColumns = (bank: ExportBank, index: number): Column<CustomerExportRow>[] => {
  const g = (key: string) => ({
    ...named("customers", key),
    group: bank.code,
    groupColor: index % 2 ? EXCEL_GROUP_COLORS.app : EXCEL_GROUP_COLORS.account,
  });
  const row = (r: CustomerExportRow) => r.banks.find((b) => b.bankId === bank.id);
  const gift = (r: CustomerExportRow) => r.gifts.find((s) => s.bankId === bank.id);
  const claim = (r: CustomerExportRow) => gift(r)?.claim;
  // Như tab Quà: quà của mã Ngân hàng tự chuyển có từ lúc gửi kiểm tra, bỏ Không đạt.
  const bankGift = (r: CustomerExportRow) => {
    const b = row(r);
    return b?.giftPayer === "bank" && (b.status === "pending" || b.status === "passed")
      ? b
      : undefined;
  };
  // Ví tặng xu và voucher, không có số tiền.
  const amount = (r: CustomerExportRow) => {
    const b = bankGift(r);
    if (b) return b.kind === "wallet" ? 0 : b.giftAmount;
    return gift(r) ? GIFT_AMOUNT : 0;
  };
  return [
    {
      ...g("bankStatus"),
      width: 14,
      value: (r) => {
        const b = row(r);
        return b ? CUSTOMER_BANK_STATUS_LABEL[b.status] : "";
      },
      total: (rows) => rows.filter((r) => row(r)?.status === "passed").length,
    },
    {
      ...g("receiveBank"),
      width: 16,
      value: (r) => claim(r)?.receiveBankName ?? "",
    },
    {
      ...g("accountNumber"),
      width: 18,
      type: "text",
      value: (r) => claim(r)?.accountNumber ?? "",
    },
    { ...g("accountName"), width: 24, value: (r) => claim(r)?.accountName ?? "" },
    {
      ...g("giftAmount"),
      width: 14,
      type: "number",
      value: (r) => amount(r) || "",
      total: (rows) => rows.reduce((n, r) => n + amount(r), 0),
    },
    {
      ...g("giftTransfer"),
      width: 22,
      value: (r) => {
        const b = bankGift(r);
        if (b) return b.giftPaidAt ? formatDateTime(b.giftPaidAt) : "Chờ ngân hàng chuyển";
        if (row(r)?.giftPayer === "bank") return "";
        if (r.firstPassedBankId === bank.id) return "Đạt đầu, không có quà";
        const s = gift(r);
        if (!s) return "";
        if (!s.claim) return "Chưa nhập tài khoản";
        return s.claim.paidAt ? formatDateTime(s.claim.paidAt) : "Chờ chuyển";
      },
      total: (rows) => rows.filter((r) => bankGift(r)?.giftPaidAt || claim(r)?.paidAt).length,
    },
  ];
};

const customer = (key: string) => named("customers", key);
const CUSTOMER_COLUMNS: Column<CustomerExportRow>[] = [
  { ...customer("fullName"), width: 24, transform: "name", value: (r) => r.fullName },
  { ...customer("className"), width: 18, value: (r) => r.className },
  { ...customer("schoolName"), width: 26, value: (r) => r.schoolName },
  { ...customer("dob"), width: 12, value: (r) => (r.dob ? formatDay(r.dob) : "") },
  { ...customer("phone"), width: 14, type: "text", value: (r) => r.phone },
  { ...customer("parentPhone"), width: 14, type: "text", value: (r) => r.parentPhone ?? "" },
  { ...customer("status"), width: 16, value: (r) => CUSTOMER_STATUS_LABEL[r.status] },
  {
    ...customer("submittedAt"),
    width: 17,
    value: (r) => (r.submittedAt ? formatDateTime(r.submittedAt) : ""),
  },
];

export async function exportCustomers(
  actor: SessionUser,
  f: CustomerFilters,
  ip: string | null,
  keys: string[] | null = null,
): Promise<ExportResult> {
  if (!can(actor, "export_excel") || !can(actor, "customers")) return DENIED;
  if (keys?.length === 0) return NO_COLUMN;
  const [{ n }] = await db.select({ n: count() }).from(customers).where(customerWhere(actor, f));
  if (n > EXPORT_LIMIT) return tooMany(n);
  const rows = await customerRows(actor, f);
  const bankIds = [...new Set(rows.flatMap((r) => r.banks.map((b) => b.bankId)))];
  // Ngân hàng có trong file, xếp như trang Cấu hình ngân hàng.
  const exportBanks = bankIds.length
    ? await db
        .select({ id: banks.id, code: banks.code })
        .from(banks)
        .where(inArray(banks.id, bankIds))
        .orderBy(sql`${banks.active} desc`, asc(banks.sortOrder), asc(banks.name))
    : [];
  const bytes = await buildExcel({
    sheetName: "Hồ sơ học sinh",
    columns: withStt(
      CUSTOMER_COLUMNS[0],
      picked([...CUSTOMER_COLUMNS, ...exportBanks.flatMap(bankColumns)], keys),
    ),
    rows,
  });
  await writeAudit(db, {
    userId: actor.id,
    action: "export_excel",
    targetType: "customers",
    targetId: "list",
    detail: { filters: f, rows: rows.length },
    ip,
  });
  return { ok: true, bytes, fileName: `ho-so-hoc-sinh-${today()}.xlsx` };
}

const CHECK_TEXT = { pending: "Đang kiểm", failed: "Không kiểm được" } as const;
const customerBank = (key: string) => named("customer-banks", key);
const CUSTOMER_BANK_COLUMNS: Column<CustomerBankRow>[] = [
  { ...customerBank("createdAt"), width: 17, value: (r) => formatDateTime(r.createdAt) },
  { ...customerBank("fullName"), width: 24, transform: "name", value: (r) => r.fullName },
  { ...customerBank("className"), width: 18, value: (r) => r.className },
  { ...customerBank("schoolName"), width: 26, value: (r) => r.schoolName },
  { ...customerBank("phone"), width: 14, type: "text", value: (r) => r.phone },
  { ...customerBank("bankName"), width: 16, value: (r) => r.bankName },
  { ...customerBank("referralCode"), width: 16, type: "text", value: (r) => r.referralCode },
  { ...customerBank("daoSale"), width: 14, type: "text", value: (r) => r.daoSale },
  {
    ...customerBank("status"),
    width: 14,
    value: (r) => CUSTOMER_BANK_STATUS_LABEL[r.status],
    total: (rows) => rows.filter((r) => r.status === "passed").length,
  },
  {
    ...customerBank("photoCheck"),
    width: 14,
    value: (r) =>
      !r.check
        ? ""
        : r.check.status === "done"
          ? `${r.check.passed}/${r.check.total}`
          : CHECK_TEXT[r.check.status],
  },
  { ...customerBank("reviewer"), width: 20, value: (r) => r.reviewer ?? "" },
  {
    ...customerBank("reviewedAt"),
    width: 17,
    value: (r) => (r.reviewedAt ? formatDateTime(r.reviewedAt) : ""),
  },
];

export async function exportCustomerBanks(
  actor: SessionUser,
  f: CustomerBankFilters,
  ip: string | null,
  keys: string[] | null = null,
): Promise<ExportResult> {
  if (!can(actor, "export_excel") || !can(actor, "customers")) return DENIED;
  if (keys?.length === 0) return NO_COLUMN;
  const n = await countCustomerBanks(actor, f);
  if (n > EXPORT_LIMIT) return tooMany(n);
  const rows = await allCustomerBanks(actor, f);
  const bytes = await buildExcel({
    sheetName: "Ngân hàng",
    columns: withStt(CUSTOMER_BANK_COLUMNS[0], picked(CUSTOMER_BANK_COLUMNS, keys)),
    rows,
  });
  await writeAudit(db, {
    userId: actor.id,
    action: "export_excel",
    targetType: "customer_banks",
    targetId: "list",
    detail: { filters: f, rows: rows.length },
    ip,
  });
  return { ok: true, bytes, fileName: `ngan-hang-${today()}.xlsx` };
}

type SchoolExportRow = Awaited<ReturnType<typeof allSchools>>[number];
const school = (key: string) => named("schools", key);
const SCHOOL_COLUMNS: Column<SchoolExportRow>[] = [
  { ...school("name"), width: 30, value: (r) => r.name },
  { ...school("wardName"), width: 22, value: (r) => r.wardName },
  { ...school("provinceName"), width: 20, value: (r) => r.provinceName },
  { ...school("contactName"), width: 22, value: (r) => r.contactName },
  { ...school("contactPhone"), width: 14, type: "text", value: (r) => r.contactPhone },
  { ...school("active"), width: 12, value: (r) => (r.active ? "Đang mở" : "Đã đóng") },
  {
    ...school("qrLink"),
    width: 40,
    value: (r) => studentLink(r.id),
    link: (r) => studentLink(r.id),
  },
  {
    ...school("classCount"),
    width: 10,
    value: (r) => r.classCount,
    total: (rows) => rows.reduce((s, r) => s + r.classCount, 0),
  },
  {
    ...school("customerCount"),
    width: 10,
    value: (r) => r.customerCount,
    total: (rows) => rows.reduce((s, r) => s + r.customerCount, 0),
  },
  {
    ...school("passedCount"),
    width: 10,
    value: (r) => r.passedCount,
    total: (rows) => rows.reduce((s, r) => s + r.passedCount, 0),
  },
];

export async function exportSchools(
  actor: SessionUser,
  q: string,
  ip: string | null,
  keys: string[] | null = null,
): Promise<ExportResult> {
  if (!can(actor, "export_excel") || !can(actor, "schools")) return DENIED;
  if (keys?.length === 0) return NO_COLUMN;
  const rows = await allSchools(q, EXPORT_LIMIT + 1);
  if (rows.length > EXPORT_LIMIT) return tooMany(rows.length);
  const bytes = await buildExcel({
    sheetName: "Trường",
    columns: withStt(SCHOOL_COLUMNS[0], picked(SCHOOL_COLUMNS, keys)),
    rows,
  });
  await writeAudit(db, {
    userId: actor.id,
    action: "export_excel",
    targetType: "schools",
    targetId: "list",
    detail: { filters: { q }, rows: rows.length },
    ip,
  });
  return { ok: true, bytes, fileName: `truong-${today()}.xlsx` };
}

const voucher = (key: string) => named("vouchers", key);
const VOUCHER_COLUMNS: Column<VoucherRow>[] = [
  { ...voucher("issuedAt"), width: 17, value: (r) => formatDateTime(r.issuedAt) },
  { ...voucher("code"), width: 24, type: "text", value: (r) => r.code },
  { ...voucher("bank"), width: 16, value: (r) => r.bankName ?? "" },
  {
    ...voucher("zalo"),
    width: 12,
    value: (r) => (r.zaloStatus ? ZALO_STATUS_LABEL[r.zaloStatus] : ""),
  },
  { ...voucher("state"), width: 18, value: (r) => VOUCHER_STATE_LABEL[r.state] },
  {
    ...voucher("certificate"),
    width: 26,
    type: "text",
    value: (r) => r.order?.certificateNo ?? "",
  },
  { ...voucher("fullName"), width: 24, transform: "name", value: (r) => r.fullName },
  { ...voucher("className"), width: 18, value: (r) => r.className },
  { ...voucher("schoolName"), width: 26, value: (r) => r.schoolName },
];

export async function exportVouchers(
  actor: SessionUser,
  f: VoucherFilters,
  ip: string | null,
  keys: string[] | null = null,
): Promise<ExportResult> {
  if (!can(actor, "export_excel") || !can(actor, "vouchers")) return DENIED;
  if (keys?.length === 0) return NO_COLUMN;
  const rows = await voucherRows(voucherWhere(f), { limit: EXPORT_LIMIT + 1, offset: 0 });
  if (rows.length > EXPORT_LIMIT) return tooMany(rows.length);
  const bytes = await buildExcel({
    sheetName: "Mã voucher",
    columns: withStt(VOUCHER_COLUMNS[0], picked(VOUCHER_COLUMNS, keys)),
    rows,
  });
  await writeAudit(db, {
    userId: actor.id,
    action: "export_excel",
    targetType: "vouchers",
    targetId: "list",
    detail: { filters: f, rows: rows.length },
    ip,
  });
  return { ok: true, bytes, fileName: `ma-voucher-${today()}.xlsx` };
}

const order = (key: string) => named("insurance", key);
const INSURANCE_COLUMNS: Column<ExportOrderRow>[] = [
  { ...order("createdAt"), width: 17, value: (r) => formatDateTime(r.createdAt) },
  { ...order("code"), width: 14, type: "text", value: (r) => r.code },
  { ...order("licensePlate"), width: 14, type: "text", value: (r) => r.licensePlate },
  { ...order("product"), width: 34, value: (r) => PRODUCT_LABEL[r.product] },
  {
    ...order("fee"),
    width: 12,
    type: "number",
    value: (r) => r.fee,
    total: (rows) => rows.reduce((n, r) => n + r.fee, 0),
  },
  { ...order("startDate"), width: 13, value: (r) => formatDay(r.startDate) },
  { ...order("endDate"), width: 13, value: (r) => formatDay(r.endDate) },
  { ...order("status"), width: 14, value: (r) => ORDER_STATUS_LABEL[r.status] },
  { ...order("certificateNo"), width: 26, type: "text", value: (r) => certificateNo(r) },
  { ...order("fullName"), width: 24, transform: "name", value: (r) => r.fullName },
  { ...order("className"), width: 18, value: (r) => r.className },
  { ...order("schoolName"), width: 26, value: (r) => r.schoolName },
  // Đơn không có người tạo là đơn học sinh tự lấy, trang chi tiết đơn ghi "Học sinh".
  { ...order("createdBy"), width: 24, value: (r) => r.createdByName ?? "Học sinh" },
  { ...order("handledBy"), width: 24, value: (r) => r.handledByName ?? "" },
];

export async function exportInsurance(
  actor: SessionUser,
  f: InsuranceFilters,
  ip: string | null,
  keys: string[] | null = null,
): Promise<ExportResult> {
  if (!can(actor, "export_excel") || !can(actor, "insurance")) return DENIED;
  if (keys?.length === 0) return NO_COLUMN;
  const n = await countOrders(f);
  if (n > EXPORT_LIMIT) return tooMany(n);
  const rows = await allOrders(f);
  const bytes = await buildExcel({
    sheetName: "Đơn bảo hiểm",
    columns: withStt(INSURANCE_COLUMNS[0], picked(INSURANCE_COLUMNS, keys)),
    rows,
  });
  await writeAudit(db, {
    userId: actor.id,
    action: "export_excel",
    targetType: "insurance_orders",
    targetId: "list",
    detail: { filters: f, rows: rows.length },
    ip,
  });
  return { ok: true, bytes, fileName: `don-bao-hiem-${today()}.xlsx` };
}
