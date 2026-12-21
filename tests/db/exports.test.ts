import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import ExcelJS from "exceljs";
import { and, eq, inArray } from "drizzle-orm";
import { cleanTestUsers, makeActor } from "./helpers";
import { addPhotoCheck, insertCustomer, setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import { createClass, setClassActive } from "../../src/server/classes";
import { ClassForm } from "../../src/lib/classForm";
import { auditLog, banks, customerBanks, giftClaims, vouchers } from "../../src/server/db/schema";
import {
  exportCustomerBanks,
  exportCustomers,
  exportSchools,
  exportVouchers,
} from "../../src/server/exports";
import { parseCustomerBankFilters } from "../../src/lib/customerBankFilters";
import { EXPORT_COLUMNS, type ExportScreen } from "../../src/lib/exportColumns";
import { parseCustomerFilters } from "../../src/lib/customerFilters";
import { parseVoucherFilters } from "../../src/lib/voucherFilters";
import type { SessionUser } from "../../src/lib/types";

let p: Program;
let exporterA: SessionUser;
let viewerA: SessionUser;
let voucherExporter: SessionUser;

async function sheet(bytes: Uint8Array) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as unknown as ArrayBuffer);
  return wb.worksheets[0];
}
// Dòng dữ liệu bắt đầu từ dòng 4, sau 3 tầng đầu bảng.
const column = (ws: ExcelJS.Worksheet, header: string) => {
  const idx = (ws.getRow(3).values as unknown[]).indexOf(header);
  return Array.from({ length: ws.rowCount - 3 }, (_, i) => ws.getRow(i + 4).getCell(idx).value);
};
// Tên cột lặp lại ở mỗi nhóm ngân hàng: dòng 1 ghi mã ngân hàng ở ô đầu của nhóm, tìm tên cột từ ô đó.
const groupColumn = (ws: ExcelJS.Worksheet, group: string, header: string) => {
  const start = (ws.getRow(1).values as unknown[]).indexOf(group);
  const idx = (ws.getRow(3).values as unknown[]).indexOf(header, start);
  return { idx, cell: (row: number) => ws.getRow(row).getCell(idx).value };
};
// Mã ngân hàng do setupProgram("export") đặt.
const [CODE_A, CODE_B] = ["ZEXPORA", "ZEXPORB"];
const audits = (userId: string) =>
  db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.userId, userId), eq(auditLog.action, "export_excel")));

beforeAll(async () => {
  await cleanTestUsers();
  p = await setupProgram("export", ["A", "B"], { giftPayer: "company" });
  exporterA = await makeActor("export_staff_a", "staff", ["export_excel"], [p.bank.A]);
  viewerA = await makeActor("export_viewer_a", "staff", [], [p.bank.A]);
  voucherExporter = await makeActor("export_voucher", "staff", ["export_excel", "vouchers"]);
  const anh = await insertCustomer(p, {
    fullName: "Xuatds Trần Minh Anh",
    phone: "0987654321",
    dob: "2009-03-04",
    parentPhone: "0912345678",
    status: "reviewed",
    submittedAt: new Date("2026-11-03T02:48:00Z"),
    banks: [
      { key: "A", status: "passed" },
      { key: "B", status: "failed" },
    ],
  });
  await addPhotoCheck(anh.rows.A, 1, 2);
  await db.update(customerBanks).set({ daoSale: "01234" }).where(eq(customerBanks.id, anh.rows.A));
  await db.insert(vouchers).values({
    customerId: anh.id,
    customerBankId: anh.rows.A,
    code: "ZZXUAT-TMA-11A3-K7Q2",
    issuedAt: new Date("2026-11-04T07:05:00Z"),
  });
  await insertCustomer(p, {
    fullName: "Xuatds Lê Hoàng Nam",
    status: "pending_review",
    submittedAt: new Date(),
    banks: [{ key: "B", status: "pending" }],
  });
  await insertCustomer(p, {
    fullName: "Xuatds Phạm Thu Hà",
    status: "pending_review",
    submittedAt: new Date(),
    banks: [{ key: "A", status: "pending" }],
  });
});
afterAll(cleanTestUsers);

describe("xuất Excel hồ sơ", () => {
  test("đúng phạm vi và bộ lọc của người xuất, ghi audit", async () => {
    const r = await exportCustomers(exporterA, parseCustomerFilters({ q: "xuatds" }), "10.0.0.2");
    if (!r.ok) throw new Error(r.message);
    expect(r.fileName).toMatch(/^ho-so-hoc-sinh-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const ws = await sheet(r.bytes);
    expect(column(ws, "HỌ TÊN")).toEqual(["XUATDS PHAM THU HA", "XUATDS TRAN MINH ANH"]);
    expect(column(ws, "NGÀY SINH")).toEqual(["", "04/03/2009"]);
    expect(column(ws, "SĐT")[1]).toBe("0987654321");
    expect(column(ws, "SĐT PHỤ HUYNH")).toEqual(["", "0912345678"]);
    expect([...new Set((ws.getRow(1).values as unknown[]).filter(Boolean))]).toEqual([
      "HỌC SINH",
      CODE_A,
      CODE_B,
    ]);
    // Cột trạng thái dòng ngân hàng cùng tên với file trang Ngân hàng.
    const headers = ws.getRow(3).values as unknown[];
    expect(headers.includes("KẾT QUẢ")).toBe(false);
    expect(
      ["MÃ VOUCHER", "NGÀY CẤP", "MÃ GIỚI THIỆU", "NGƯỜI KIỂM", "KIỂM LÚC", "TK NHẬN QUÀ"].filter(
        (h) => headers.includes(h),
      ),
    ).toEqual([]);
    const status = headers.flatMap((h, i) => (h === "TRẠNG THÁI" ? [i] : []));
    expect(status.length).toBe(3);
    expect([ws.getRow(5).getCell(status[1]).value, ws.getRow(5).getCell(status[2]).value]).toEqual([
      "Đạt",
      "Không đạt",
    ]);
    expect(ws.getRow(1).getCell(1).value).toBe("HỌC SINH");
    expect(ws.getRow(2).getCell(1).value).toBe(2);
    const [a] = await audits(exporterA.id);
    expect([a.targetType, (a.detail as { rows: number }).rows]).toEqual(["customers", 2]);

    const filtered = await exportCustomers(
      exporterA,
      parseCustomerFilters({ q: "xuatds", status: "reviewed" }),
      null,
    );
    expect(filtered.ok && column(await sheet(filtered.bytes), "HỌ TÊN")).toEqual([
      "XUATDS TRAN MINH ANH",
    ]);
  });

  test("thiếu quyền Xuất Excel thì 403, không ghi audit", async () => {
    expect(await exportCustomers(viewerA, parseCustomerFilters({}), null)).toMatchObject({
      ok: false,
      status: 403,
    });
    expect((await audits(viewerA.id)).length).toBe(0);
  });
});

describe("xuất Excel trường và voucher", () => {
  test("trường theo ô tìm, có số lớp, số hồ sơ và số đạt; số lớp đếm cả lớp đã đóng", async () => {
    for (const name of ["10A1", "10A2"]) {
      const k = await createClass(p.manager, p.schoolId, ClassForm.parse({ name }));
      if (!k.ok) throw new Error(k.message);
      if (name === "10A2") await setClassActive(p.manager, k.id, false);
    }
    const r = await exportSchools(p.manager, "thpt export", null);
    if (!r.ok) throw new Error(r.message);
    const ws = await sheet(r.bytes);
    expect(column(ws, "TRƯỜNG")).toEqual([p.schoolName]);
    expect(column(ws, "LỚP")).toEqual([2]);
    expect(column(ws, "HỒ SƠ")).toEqual([3]);
    expect((await audits(p.manager.id)).some((a) => a.targetType === "schools")).toBe(true);
    expect(await exportSchools(exporterA, "", null)).toMatchObject({ ok: false, status: 403 });
  });

  test("voucher cần quyền Quản lý voucher và Xuất Excel", async () => {
    const r = await exportVouchers(voucherExporter, parseVoucherFilters({ q: "zzxuat" }), null);
    if (!r.ok) throw new Error(r.message);
    const ws = await sheet(r.bytes);
    expect(column(ws, "MÃ VOUCHER")).toEqual(["ZZXUAT-TMA-11A3-K7Q2"]);
    // Cột ngày đứng đầu, ngay sau STT, như mọi bảng. Mỗi mã một dòng nên ngân hàng cấp mã đứng ngay sau mã.
    expect((ws.getRow(3).values as unknown[]).slice(1, 5)).toEqual([
      "STT",
      "NGÀY CẤP",
      "MÃ VOUCHER",
      "NGÂN HÀNG",
    ]);
    expect(column(ws, "NGÂN HÀNG")).toEqual(["ZZTEST export A"]);
    expect(await exportVouchers(exporterA, parseVoucherFilters({}), null)).toMatchObject({
      ok: false,
      status: 403,
    });
  });
});

describe("xuất Excel trang Ngân hàng", () => {
  test("mỗi ngân hàng một dòng, đúng phạm vi và bộ lọc của người xuất, ghi audit", async () => {
    const r = await exportCustomerBanks(
      exporterA,
      parseCustomerBankFilters({ q: "xuatds" }),
      "10.0.0.3",
    );
    if (!r.ok) throw new Error(r.message);
    expect(r.fileName).toMatch(/^ngan-hang-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const ws = await sheet(r.bytes);
    expect(ws.getRow(1).getCell(1).value).toBe("HỌC SINH");
    expect(ws.getRow(2).getCell(1).value).toBe(2);
    expect(column(ws, "HỌ TÊN")).toEqual(["XUATDS PHAM THU HA", "XUATDS TRAN MINH ANH"]);
    expect(column(ws, "NGÂN HÀNG")).toEqual([`ZZTEST export A`, `ZZTEST export A`]);
    expect(column(ws, "MÃ GIỚI THIỆU")).toEqual(["CODE-A", "CODE-A"]);
    expect(column(ws, "MÃ DAO SALE")).toEqual(["", "01234"]);
    const headers = ws.getRow(3).values as unknown[];
    expect(headers.indexOf("MÃ DAO SALE")).toBe(headers.indexOf("MÃ GIỚI THIỆU") + 1);
    expect(column(ws, "TRẠNG THÁI")).toEqual(["Chờ kiểm tra", "Đạt"]);
    expect(column(ws, "XÁC THỰC ẢNH")).toEqual(["", "1/2"]);
    expect(column(ws, "SĐT")[1]).toBe("0987654321");
    const a = (await audits(exporterA.id)).find((x) => x.targetType === "customer_banks");
    expect((a?.detail as { rows: number }).rows).toBe(2);

    const all = await exportCustomerBanks(
      p.manager,
      parseCustomerBankFilters({ q: "xuatds" }),
      null,
    );
    expect(all.ok && column(await sheet(all.bytes), "NGÂN HÀNG").length).toBe(4);
    const failed = await exportCustomerBanks(
      p.manager,
      parseCustomerBankFilters({ q: "xuatds", status: "failed" }),
      null,
    );
    expect(failed.ok && column(await sheet(failed.bytes), "NGÂN HÀNG")).toEqual([
      "ZZTEST export B",
    ]);
  });

  test("thiếu quyền Xuất Excel thì 403, không ghi audit", async () => {
    expect(await exportCustomerBanks(viewerA, parseCustomerBankFilters({}), null)).toMatchObject({
      ok: false,
      status: 403,
    });
    expect((await audits(viewerA.id)).length).toBe(0);
  });
});

// Chạy cuối file: ca này thêm hồ sơ vào trường chung, các ca đếm hồ sơ của trường ở trên không bị đổi số.
describe("xuất Excel hồ sơ: nhóm cột chuyển khoản theo ngân hàng", () => {
  test("mã Công ty chuyển: mỗi ngân hàng ghi tài khoản nhận và số tiền quà theo thứ tự Đạt như tab Quà", async () => {
    const t = (h: number) => new Date(`2026-12-04T0${h}:00:00Z`);
    const passedAB = [
      { key: "A", status: "passed" as const, reviewedAt: t(1) },
      { key: "B", status: "passed" as const, reviewedAt: t(2) },
    ];
    const claim = (
      customerId: string,
      key: "A" | "B",
      over: Partial<typeof giftClaims.$inferInsert> = {},
    ) =>
      db.insert(giftClaims).values({
        customerId,
        bankId: p.bank[key],
        accountNumber: "0123456789",
        accountName: "NGUYEN VAN QUA",
        ...over,
      });
    const one = await insertCustomer(p, {
      fullName: "Xuatqua Một",
      status: "reviewed",
      banks: passedAB,
    });
    await claim(one.id, "B");
    const two = await insertCustomer(p, {
      fullName: "Xuatqua Hai",
      status: "reviewed",
      banks: [
        { key: "B", status: "passed", reviewedAt: t(1) },
        { key: "A", status: "passed", reviewedAt: t(2) },
      ],
    });
    // Quà của ví: nhận ở ngân hàng khác, đã chuyển.
    await claim(two.id, "A", {
      receiveBankId: p.bank.B,
      paidAt: new Date("2026-12-04T08:20:00Z"),
    });
    const three = await insertCustomer(p, {
      fullName: "Xuatqua Ba",
      status: "pending_review",
      banks: [
        { key: "A", status: "passed", reviewedAt: t(1) },
        { key: "B", status: "pending" },
      ],
    });
    // Dòng khai trước 2026-12-04 của ngân hàng chưa Đạt: chưa thành quà nên không hiện.
    await claim(three.id, "B");
    await insertCustomer(p, { fullName: "Xuatqua Bốn", status: "reviewed", banks: passedAB });

    const r = await exportCustomers(p.manager, parseCustomerFilters({ q: "xuatqua" }), null);
    if (!r.ok) throw new Error(r.message);
    const ws = await sheet(r.bytes);
    const names = column(ws, "HỌ TÊN");
    const HEADERS = [
      "TRẠNG THÁI",
      "NGÂN HÀNG NHẬN",
      "SỐ TÀI KHOẢN",
      "TÊN CHỦ TÀI KHOẢN",
      "SỐ TIỀN QUÀ",
      "CHUYỂN QUÀ",
    ];
    const at = (group: string, row: number) =>
      HEADERS.map((h) => groupColumn(ws, group, h).cell(row));
    const of = (group: string, name: string) => at(group, names.indexOf(name) + 4);
    const first = ["Đạt", "", "", "", "", "Đạt đầu, không có quà"];
    const bankB = "ZZTEST export B";

    expect(of(CODE_A, "XUATQUA MOT")).toEqual(first);
    expect(of(CODE_B, "XUATQUA MOT")).toEqual([
      "Đạt",
      bankB,
      "0123456789",
      "NGUYEN VAN QUA",
      20_000,
      "Chờ chuyển",
    ]);
    expect(of(CODE_B, "XUATQUA HAI")).toEqual(first);
    expect(of(CODE_A, "XUATQUA HAI")).toEqual([
      "Đạt",
      bankB,
      "0123456789",
      "NGUYEN VAN QUA",
      20_000,
      "04/12/2026 15:20",
    ]);
    expect(of(CODE_A, "XUATQUA BA")).toEqual(first);
    expect(of(CODE_B, "XUATQUA BA")).toEqual(["Chờ kiểm tra", "", "", "", "", ""]);
    expect(of(CODE_B, "XUATQUA BON")).toEqual(["Đạt", "", "", "", 20_000, "Chưa nhập tài khoản"]);
    // Dòng tổng: số hồ sơ Đạt, tổng tiền quà, số quà đã chuyển.
    expect(at(CODE_A, 2)).toEqual([4, "", "", "", 20_000, 1]);
    expect(at(CODE_B, 2)).toEqual([3, "", "", "", 40_000, 0]);
    expect(ws.getColumn(groupColumn(ws, CODE_B, "SỐ TIỀN QUÀ").idx).numFmt).toBe("#,##0");
    // Số tài khoản là chữ: Excel không bỏ số 0 ở đầu.
    expect(ws.getColumn(groupColumn(ws, CODE_B, "SỐ TÀI KHOẢN").idx).numFmt).toBe("@");
  });

  test("mã Ngân hàng tự chuyển: số tiền của ngân hàng ở dòng Chờ kiểm tra, Đạt; cột Chuyển quà ghi giờ đánh dấu hoặc Chờ ngân hàng chuyển; không có tài khoản nhận", async () => {
    const q = await setupProgram("xbank", ["A", "B", "W"]);
    await db.update(banks).set({ giftAmount: 50_000 }).where(eq(banks.id, q.bank.B));
    await db.update(banks).set({ kind: "wallet" }).where(eq(banks.id, q.bank.W));
    const one = await insertCustomer(q, {
      fullName: "Xuatnh Một",
      status: "pending_review",
      banks: [
        { key: "A", status: "passed" },
        { key: "B", status: "pending" },
        { key: "W", status: "passed" },
      ],
    });
    await db
      .update(customerBanks)
      .set({ giftPaidAt: new Date("2026-12-10T03:05:00Z"), giftPaidBy: q.manager.id })
      .where(eq(customerBanks.id, one.rows.A));
    await insertCustomer(q, {
      fullName: "Xuatnh Hai",
      status: "reviewed",
      banks: [
        { key: "A", status: "failed" },
        { key: "B", status: "selected" },
      ],
    });
    const r = await exportCustomers(q.manager, parseCustomerFilters({ q: "xuatnh" }), null);
    if (!r.ok) throw new Error(r.message);
    const ws = await sheet(r.bytes);
    const names = column(ws, "HỌ TÊN");
    const HEADERS = ["TRẠNG THÁI", "NGÂN HÀNG NHẬN", "SỐ TÀI KHOẢN", "SỐ TIỀN QUÀ", "CHUYỂN QUÀ"];
    const at = (group: string, row: number) =>
      HEADERS.map((h) => groupColumn(ws, group, h).cell(row));
    const of = (group: string, name: string) => at(group, names.indexOf(name) + 4);
    expect(of("ZXBANKA", "XUATNH MOT")).toEqual(["Đạt", "", "", 30_000, "10/12/2026 10:05"]);
    expect(of("ZXBANKB", "XUATNH MOT")).toEqual([
      "Chờ kiểm tra",
      "",
      "",
      50_000,
      "Chờ ngân hàng chuyển",
    ]);
    expect(of("ZXBANKW", "XUATNH MOT")).toEqual(["Đạt", "", "", "", "Chờ ngân hàng chuyển"]);
    expect(of("ZXBANKA", "XUATNH HAI")).toEqual(["Không đạt", "", "", "", ""]);
    expect(of("ZXBANKB", "XUATNH HAI")[3]).toBe("");
    expect(at("ZXBANKA", 2)).toEqual([1, "", "", 30_000, 1]);
    expect(at("ZXBANKB", 2)).toEqual([0, "", "", 50_000, 0]);
  });

  test("chỉ ngân hàng có hồ sơ trong file mới có nhóm, xếp như Cấu hình ngân hàng: đang dùng trước, rồi thứ tự, rồi tên", async () => {
    const q = await setupProgram("xorder", ["A", "B", "C", "D"], { giftPayer: "company" });
    await insertCustomer(q, {
      fullName: "Xuatthutu Một",
      status: "pending_review",
      banks: [
        { key: "A", status: "pending" },
        { key: "B", status: "pending" },
        { key: "C", status: "pending" },
      ],
    });
    // C thứ tự nhỏ nhất; A, B cùng thứ tự nên xếp theo tên; A ngừng dùng nên xuống cuối; D không ai chọn.
    await db.update(banks).set({ sortOrder: 1 }).where(eq(banks.id, q.bank.C));
    await db
      .update(banks)
      .set({ sortOrder: 5 })
      .where(inArray(banks.id, [q.bank.A, q.bank.B]));
    await db.update(banks).set({ active: false }).where(eq(banks.id, q.bank.A));

    const r = await exportCustomers(q.manager, parseCustomerFilters({ q: "xuatthutu" }), null);
    if (!r.ok) throw new Error(r.message);
    const ws = await sheet(r.bytes);
    expect([...new Set((ws.getRow(1).values as unknown[]).filter(Boolean))]).toEqual([
      "HỌC SINH",
      "ZXORDEC",
      "ZXORDEB",
      "ZXORDEA",
    ]);
  });
});

describe("xuất Excel theo hộp chọn cột", () => {
  const headers = (ws: ExcelJS.Worksheet) => (ws.getRow(3).values as unknown[]).slice(1);
  const labels = (screen: ExportScreen, group?: string) =>
    EXPORT_COLUMNS[screen]
      .filter((c) => !group || c.group === group)
      .map((c) => c.label.toUpperCase());

  test("không gửi cột thì file có đủ cột như hộp chọn cột, đúng thứ tự", async () => {
    const schools = await exportSchools(p.manager, "thpt export", null);
    const vouchers = await exportVouchers(voucherExporter, parseVoucherFilters({}), null);
    const rows = await exportCustomerBanks(exporterA, parseCustomerBankFilters({}), null);
    const customers = await exportCustomers(exporterA, parseCustomerFilters({ q: "xuatds" }), null);
    for (const [screen, r] of [
      ["schools", schools],
      ["vouchers", vouchers],
      ["customer-banks", rows],
    ] as const) {
      if (!r.ok) throw new Error(r.message);
      expect([screen, headers(await sheet(r.bytes))]).toEqual([screen, ["STT", ...labels(screen)]]);
    }
    if (!customers.ok) throw new Error(customers.message);
    // Mỗi ngân hàng có trong file lặp lại các cột của nhóm Ngân hàng.
    expect(headers(await sheet(customers.bytes))).toEqual([
      "STT",
      ...labels("customers", "Học sinh"),
      ...labels("customers", "Ngân hàng"),
      ...labels("customers", "Ngân hàng"),
    ]);
  });

  test("chỉ dựng cột đã tick, STT luôn đứng đầu; cột của nhóm Ngân hàng áp cho mọi ngân hàng", async () => {
    const schools = await exportSchools(p.manager, "thpt export", null, ["customerCount", "name"]);
    if (!schools.ok) throw new Error(schools.message);
    expect(headers(await sheet(schools.bytes))).toEqual(["STT", "TRƯỜNG", "HỒ SƠ"]);
    const customers = await exportCustomers(
      exporterA,
      parseCustomerFilters({ q: "xuatds" }),
      null,
      ["fullName", "bankStatus"],
    );
    if (!customers.ok) throw new Error(customers.message);
    const ws = await sheet(customers.bytes);
    expect(headers(ws)).toEqual(["STT", "HỌ TÊN", "TRẠNG THÁI", "TRẠNG THÁI"]);
    expect([...new Set((ws.getRow(1).values as unknown[]).filter(Boolean))]).toEqual([
      "HỌC SINH",
      CODE_A,
      CODE_B,
    ]);
  });

  test("không tick cột nào thì 400, không ghi audit", async () => {
    const before = (await audits(exporterA.id)).length;
    expect(await exportCustomers(exporterA, parseCustomerFilters({}), null, [])).toEqual({
      ok: false,
      message: "Chọn ít nhất một cột.",
      status: 400,
    });
    expect((await audits(exporterA.id)).length).toBe(before);
  });
});
