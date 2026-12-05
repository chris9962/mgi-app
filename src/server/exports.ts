import { asc, count, eq, inArray, sql } from "drizzle-orm";
import { db } from "./db/client";
import { banks, customers, giftClaims, schools } from "./db/schema";
import { writeAudit } from "./audit";
import { allCustomerBanks, countCustomerBanks, type CustomerBankRow } from "./customerBankList";
import { banksOf, customerOrder, customerWhere } from "./customerList";
import { joinCustomerRows } from "./exportRows";
import { allSchools } from "./schools";
import { voucherRows, voucherWhere, type VoucherRow } from "./vouchers";
import { buildExcel, EXCEL_GROUP_COLORS, type ExcelColumn } from "@/lib/excel";
import { CUSTOMER_BANK_STATUS_LABEL, type CustomerBankFilters } from "@/lib/customerBankFilters";
import { CUSTOMER_STATUS_LABEL, type CustomerFilters } from "@/lib/customerFilters";
import { formatDateTime } from "@/lib/dates";
import { GIFT_AMOUNT } from "@/lib/giftForm";
import { giftSlots } from "@/lib/giftSlots";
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
const today = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

const STUDENT = { group: "HỌC SINH", groupColor: EXCEL_GROUP_COLORS.customer };

type CustomerExportRow = Awaited<ReturnType<typeof customerRows>>[number];

async function customerRows(actor: SessionUser, f: CustomerFilters) {
  const rows = await db
    .select({
      id: customers.id,
      fullName: customers.fullName,
      className: customers.className,
      schoolName: schools.name,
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
      gifts: giftSlots(
        passed.map((b) => ({ id: b.bankId, name: b.name })),
        giftsOf.get(r.id) ?? [],
      ),
    };
  });
}

type ExportBank = { id: string; code: string };

// Mỗi ngân hàng một nhóm cột chuyển khoản quà (chốt 2026-12-04, docs/2026-12-04-customer-export-bank-transfer.html).
const bankColumns = (bank: ExportBank, index: number): ExcelColumn<CustomerExportRow>[] => {
  const g = {
    group: bank.code,
    groupColor: index % 2 ? EXCEL_GROUP_COLORS.app : EXCEL_GROUP_COLORS.account,
  };
  const row = (r: CustomerExportRow) => r.banks.find((b) => b.bankId === bank.id);
  const gift = (r: CustomerExportRow) => r.gifts.find((s) => s.bankId === bank.id);
  const claim = (r: CustomerExportRow) => gift(r)?.claim;
  const amount = (r: CustomerExportRow) => (gift(r) && !claim(r)?.paidAt ? GIFT_AMOUNT : 0);
  return [
    {
      ...g,
      header: "TRẠNG THÁI",
      width: 14,
      value: (r) => {
        const b = row(r);
        return b ? CUSTOMER_BANK_STATUS_LABEL[b.status] : "";
      },
      total: (rows) => rows.filter((r) => row(r)?.status === "passed").length,
    },
    {
      ...g,
      header: "NGÂN HÀNG NHẬN",
      width: 16,
      value: (r) => claim(r)?.receiveBankName ?? "",
    },
    {
      ...g,
      header: "SỐ TÀI KHOẢN",
      width: 18,
      type: "text",
      value: (r) => claim(r)?.accountNumber ?? "",
    },
    { ...g, header: "TÊN CHỦ TÀI KHOẢN", width: 24, value: (r) => claim(r)?.accountName ?? "" },
    {
      ...g,
      header: "SỐ TIỀN CẦN CK",
      width: 14,
      type: "number",
      value: (r) => amount(r) || "",
      total: (rows) => rows.reduce((n, r) => n + amount(r), 0),
    },
    {
      ...g,
      header: "CHUYỂN QUÀ",
      width: 22,
      value: (r) => {
        if (r.firstPassedBankId === bank.id) return "Đạt đầu, không có quà";
        const s = gift(r);
        if (!s) return "";
        if (!s.claim) return "Chưa nhập tài khoản";
        return s.claim.paidAt ? formatDateTime(s.claim.paidAt) : "Chờ chuyển";
      },
      total: (rows) => rows.filter((r) => claim(r)?.paidAt).length,
    },
  ];
};

const customerColumns = (exportBanks: ExportBank[]): ExcelColumn<CustomerExportRow>[] => [
  { ...STUDENT, header: "STT", width: 6, value: (_, i) => i + 1, total: (rows) => rows.length },
  { ...STUDENT, header: "HỌ TÊN", width: 24, transform: "name", value: (r) => r.fullName },
  { ...STUDENT, header: "LỚP", width: 8, value: (r) => r.className },
  { ...STUDENT, header: "TRƯỜNG", width: 26, value: (r) => r.schoolName },
  { ...STUDENT, header: "SĐT PHỤ HUYNH", width: 14, type: "text", value: (r) => r.parentPhone },
  { ...STUDENT, header: "TRẠNG THÁI", width: 16, value: (r) => CUSTOMER_STATUS_LABEL[r.status] },
  {
    ...STUDENT,
    header: "GỬI LÚC",
    width: 17,
    value: (r) => (r.submittedAt ? formatDateTime(r.submittedAt) : ""),
  },
  ...exportBanks.flatMap(bankColumns),
];

export async function exportCustomers(
  actor: SessionUser,
  f: CustomerFilters,
  ip: string | null,
): Promise<ExportResult> {
  if (!can(actor, "export_excel") || !can(actor, "customers")) return DENIED;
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
    columns: customerColumns(exportBanks),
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

const BANK = { group: "NGÂN HÀNG", groupColor: EXCEL_GROUP_COLORS.account };
const CHECK_TEXT = { pending: "Đang kiểm", failed: "Không kiểm được" } as const;
const CUSTOMER_BANK_COLUMNS: ExcelColumn<CustomerBankRow>[] = [
  { ...STUDENT, header: "STT", width: 6, value: (_, i) => i + 1, total: (rows) => rows.length },
  { ...STUDENT, header: "NGÀY", width: 17, value: (r) => formatDateTime(r.createdAt) },
  { ...STUDENT, header: "HỌ TÊN", width: 24, transform: "name", value: (r) => r.fullName },
  { ...STUDENT, header: "LỚP", width: 8, value: (r) => r.className },
  { ...STUDENT, header: "TRƯỜNG", width: 26, value: (r) => r.schoolName },
  { ...STUDENT, header: "SĐT PHỤ HUYNH", width: 14, type: "text", value: (r) => r.parentPhone },
  { ...BANK, header: "NGÂN HÀNG", width: 16, value: (r) => r.bankName },
  { ...BANK, header: "MÃ GIỚI THIỆU", width: 16, type: "text", value: (r) => r.referralCode },
  {
    ...BANK,
    header: "TRẠNG THÁI",
    width: 14,
    value: (r) => CUSTOMER_BANK_STATUS_LABEL[r.status],
    total: (rows) => rows.filter((r) => r.status === "passed").length,
  },
  {
    ...BANK,
    header: "XÁC THỰC ẢNH",
    width: 14,
    value: (r) =>
      !r.check
        ? ""
        : r.check.status === "done"
          ? `${r.check.passed}/${r.check.total}`
          : CHECK_TEXT[r.check.status],
  },
  { ...BANK, header: "NGƯỜI KIỂM", width: 20, value: (r) => r.reviewer ?? "" },
  {
    ...BANK,
    header: "KIỂM LÚC",
    width: 17,
    value: (r) => (r.reviewedAt ? formatDateTime(r.reviewedAt) : ""),
  },
];

export async function exportCustomerBanks(
  actor: SessionUser,
  f: CustomerBankFilters,
  ip: string | null,
): Promise<ExportResult> {
  if (!can(actor, "export_excel") || !can(actor, "customers")) return DENIED;
  const n = await countCustomerBanks(actor, f);
  if (n > EXPORT_LIMIT) return tooMany(n);
  const rows = await allCustomerBanks(actor, f);
  const bytes = await buildExcel({ sheetName: "Ngân hàng", columns: CUSTOMER_BANK_COLUMNS, rows });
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
const SCHOOL = { group: "TRƯỜNG", groupColor: EXCEL_GROUP_COLORS.customer };
const COUNTS = { group: "HỒ SƠ HỌC SINH", groupColor: EXCEL_GROUP_COLORS.account };
const SCHOOL_COLUMNS: ExcelColumn<SchoolExportRow>[] = [
  { ...SCHOOL, header: "STT", width: 6, value: (_, i) => i + 1, total: (rows) => rows.length },
  { ...SCHOOL, header: "TRƯỜNG", width: 30, value: (r) => r.name },
  { ...SCHOOL, header: "XÃ/PHƯỜNG", width: 22, value: (r) => r.wardName },
  { ...SCHOOL, header: "TỈNH", width: 20, value: (r) => r.provinceName },
  { ...SCHOOL, header: "NGƯỜI LIÊN HỆ", width: 22, value: (r) => r.contactName },
  { ...SCHOOL, header: "SĐT LIÊN HỆ", width: 14, type: "text", value: (r) => r.contactPhone },
  { ...SCHOOL, header: "TRẠNG THÁI", width: 12, value: (r) => (r.active ? "Đang mở" : "Đã đóng") },
  {
    ...SCHOOL,
    header: "LINK QR",
    width: 40,
    value: (r) => studentLink(r.id),
    link: (r) => studentLink(r.id),
  },
  {
    ...COUNTS,
    header: "HỒ SƠ",
    width: 10,
    value: (r) => r.customerCount,
    total: (rows) => rows.reduce((s, r) => s + r.customerCount, 0),
  },
  {
    ...COUNTS,
    header: "ĐẠT ≥ 1",
    width: 10,
    value: (r) => r.passedCount,
    total: (rows) => rows.reduce((s, r) => s + r.passedCount, 0),
  },
];

export async function exportSchools(
  actor: SessionUser,
  q: string,
  ip: string | null,
): Promise<ExportResult> {
  if (!can(actor, "export_excel") || !can(actor, "schools")) return DENIED;
  const rows = await allSchools(q, EXPORT_LIMIT + 1);
  if (rows.length > EXPORT_LIMIT) return tooMany(rows.length);
  const bytes = await buildExcel({ sheetName: "Trường", columns: SCHOOL_COLUMNS, rows });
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

const VOUCHER = { group: "VOUCHER", groupColor: EXCEL_GROUP_COLORS.gift };
const VOUCHER_COLUMNS: ExcelColumn<VoucherRow>[] = [
  { ...VOUCHER, header: "STT", width: 6, value: (_, i) => i + 1, total: (rows) => rows.length },
  { ...VOUCHER, header: "NGÀY CẤP", width: 17, value: (r) => formatDateTime(r.issuedAt) },
  { ...VOUCHER, header: "MÃ VOUCHER", width: 24, type: "text", value: (r) => r.code },
  {
    ...VOUCHER,
    header: "TIN ZALO",
    width: 12,
    value: (r) => (r.zaloStatus ? ZALO_STATUS_LABEL[r.zaloStatus] : ""),
  },
  { ...VOUCHER, header: "TRẠNG THÁI", width: 18, value: (r) => VOUCHER_STATE_LABEL[r.state] },
  {
    ...VOUCHER,
    header: "GIẤY CHỨNG NHẬN",
    width: 26,
    type: "text",
    value: (r) => r.order?.certificateNo ?? "",
  },
  { ...STUDENT, header: "HỌ TÊN", width: 24, transform: "name", value: (r) => r.fullName },
  { ...STUDENT, header: "LỚP", width: 8, value: (r) => r.className },
  { ...STUDENT, header: "TRƯỜNG", width: 26, value: (r) => r.schoolName },
];

export async function exportVouchers(
  actor: SessionUser,
  f: VoucherFilters,
  ip: string | null,
): Promise<ExportResult> {
  if (!can(actor, "export_excel") || !can(actor, "vouchers")) return DENIED;
  const rows = await voucherRows(voucherWhere(f), { limit: EXPORT_LIMIT + 1, offset: 0 });
  if (rows.length > EXPORT_LIMIT) return tooMany(rows.length);
  const bytes = await buildExcel({ sheetName: "Mã voucher", columns: VOUCHER_COLUMNS, rows });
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
