import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { cleanTestUsers, makeActor } from "./helpers";
import { insertCustomer, insertVoucher, setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import {
  banks,
  customers,
  insuranceOrders,
  vouchers,
  zaloMessages,
} from "../../src/server/db/schema";
import { cancelOrder, createOrder } from "../../src/server/insuranceOrders";
import { listVouchers, PAGE_SIZE } from "../../src/server/vouchers";
import { InsuranceOrderForm } from "../../src/lib/insuranceForm";
import { parseVoucherFilters } from "../../src/lib/voucherFilters";
import type { SessionUser } from "../../src/lib/types";

let p: Program;
let holder: SessionUser;
let other: SessionUser;

const list = (actor: SessionUser, sp: Record<string, string>, page = 1) =>
  listVouchers(actor, parseVoucherFilters(sp), page);
const codes = async (actor: SessionUser, sp: Record<string, string>) =>
  (await list(actor, sp)).rows.map((r) => r.code);

async function issue(fullName: string, code: string, issuedAt: Date) {
  const c = await insertCustomer(p, {
    fullName,
    status: "reviewed",
    submittedAt: issuedAt,
    banks: [{ key: "A", status: "passed" }],
  });
  await db.insert(vouchers).values({ customerId: c.id, code, issuedAt });
}

beforeAll(async () => {
  await cleanTestUsers();
  p = await setupProgram("voucher", ["A", "B"]);
  holder = await makeActor("voucher_holder", "staff", ["vouchers"]);
  other = await makeActor("voucher_other", "staff", ["schools"]);
  await issue("Vchds Trần Minh Anh", "ZZVCH-TMA-11A3-K7Q2", new Date("2026-11-04T07:05:00Z"));
  await issue("Vchds Nguyễn Gia Bảo", "ZZVCH-NGB-11A1-M4XT", new Date("2026-11-03T17:30:00Z"));
  await issue("Vchds Lý Thanh Tâm", "ZZVCH-LTT-12A1-B9NC", new Date("2026-11-03T03:02:00Z"));
  for (let i = 0; i < 16; i++)
    await issue(
      `Vchpage Học Sinh ${i}`,
      `ZZVPG-HS-10A${i}-AAAA`,
      new Date(Date.UTC(2026, 9, 1, 0, i)),
    );
});
afterAll(cleanTestUsers);

describe("Trang Mã voucher", () => {
  test("người có quyền Quản lý voucher thấy mọi mã, mới cấp trước; người không có quyền không thấy gì", async () => {
    expect(await codes(holder, { q: "zzvch" })).toEqual([
      "ZZVCH-TMA-11A3-K7Q2",
      "ZZVCH-NGB-11A1-M4XT",
      "ZZVCH-LTT-12A1-B9NC",
    ]);
    expect((await list(other, { q: "zzvch" })).rows).toEqual([]);
  });

  test("dòng có họ tên, lớp, trường, ngày cấp", async () => {
    const [row] = (await list(holder, { q: "zzvch-tma" })).rows;
    expect([row.fullName, row.className, row.schoolName]).toEqual([
      "Vchds Trần Minh Anh",
      "11A3",
      p.schoolName,
    ]);
    expect(row.issuedAt.toISOString()).toBe("2026-11-04T07:05:00.000Z");
  });

  test("tìm theo mã không phân biệt hoa thường, theo họ tên không dấu", async () => {
    expect(await codes(holder, { q: "zzvch-ngb" })).toEqual(["ZZVCH-NGB-11A1-M4XT"]);
    expect(await codes(holder, { q: "vchds ly thanh" })).toEqual(["ZZVCH-LTT-12A1-B9NC"]);
    expect(await codes(holder, { q: "zzvch_" })).toEqual([]);
  });

  test("tìm theo SĐT hoặc SĐT phụ huynh", async () => {
    await db
      .update(customers)
      .set({ phone: "0933111203", parentPhone: "0933111204" })
      .where(eq(customers.fullName, "Vchds Lý Thanh Tâm"));
    expect(await codes(holder, { q: "0933111203" })).toEqual(["ZZVCH-LTT-12A1-B9NC"]);
    expect(await codes(holder, { q: "0933111204" })).toEqual(["ZZVCH-LTT-12A1-B9NC"]);
  });

  test("lọc ngày cấp theo giờ Việt Nam", async () => {
    expect(await codes(holder, { q: "zzvch", from: "2026-11-04", to: "2026-11-04" })).toEqual([
      "ZZVCH-TMA-11A3-K7Q2",
      "ZZVCH-NGB-11A1-M4XT",
    ]);
    expect(await codes(holder, { q: "zzvch", to: "2026-11-03" })).toEqual(["ZZVCH-LTT-12A1-B9NC"]);
  });

  test("15 dòng một trang", async () => {
    const first = await list(holder, { q: "zzvpg" });
    expect([first.rows.length, first.total]).toEqual([PAGE_SIZE, 16]);
    expect((await list(holder, { q: "zzvpg" }, 9)).rows.length).toBe(1);
  });
});

describe("trạng thái mã", () => {
  const now = new Date("2026-11-25T08:00:00Z");
  async function fresh(fullName: string) {
    const c = await insertCustomer(p, {
      fullName,
      status: "reviewed",
      banks: [{ key: "A", status: "passed" }],
    });
    return insertVoucher(c.id);
  }
  const order = async (voucherId: string, fullName: string) => {
    const r = await createOrder(
      holder,
      voucherId,
      InsuranceOrderForm.parse({
        product: "student",
        startDate: "2026-11-26",
        fullName,
        className: "11A3",
        dob: "2000-05-15",
        gender: "female",
        idNumber: "079210001234",
        schoolName: "THPT Vchstate",
      }),
      null,
      now,
    );
    if (!r.ok) throw new Error(r.message);
    return r.id;
  };

  test("lọc theo trạng thái và tin Zalo; huỷ đơn thì mã về Chưa có bảo hiểm; mọi người xem được Mã voucher nhận SĐT, địa chỉ", async () => {
    const issued = await fresh("Vchstate Đã Cấp");
    const ordered = await fresh("Vchstate Đang Tạo");
    const insured = await fresh("Vchstate Đã Có");
    const cancelled = await fresh("Vchstate Đã Huỷ");
    await order(ordered.id, "Vchstate Đang Tạo");
    await db
      .update(insuranceOrders)
      .set({ status: "done" })
      .where(eq(insuranceOrders.id, await order(insured.id, "Vchstate Đã Có")));
    await cancelOrder(p.manager, await order(cancelled.id, "Vchstate Đã Huỷ"), "Nhầm", null);
    await db.insert(zaloMessages).values({
      customerId: issued.customerId,
      voucherId: issued.id,
      kind: "voucher",
      toPhone: "0987654321",
      status: "failed",
      attempts: 3,
    });
    const sorted = async (state: string) => (await codes(holder, { q: "vchstate", state })).sort();
    expect(await sorted("issued")).toEqual([issued.code, cancelled.code].sort());
    expect(await sorted("ordered")).toEqual([ordered.code]);
    expect(await sorted("insured")).toEqual([insured.code]);
    expect(await codes(holder, { q: "vchstate", zalo: "failed" })).toEqual([issued.code]);
    const states = Object.fromEntries(
      (await list(holder, { q: "vchstate" })).rows.map((r) => [r.code, r.state]),
    );
    expect(states).toEqual({
      [issued.code]: "issued",
      [ordered.code]: "ordered",
      [insured.code]: "insured",
      [cancelled.code]: "issued",
    });
    expect((await list(holder, { q: "vchstate" })).rows.every((r) => r.info !== null)).toBe(true);
  });
});

describe("mỗi mã một dòng", () => {
  test("học sinh có 2 mã: 2 dòng, cột Ngân hàng ghi ngân hàng cấp mã, tin Zalo là tin của chính mã", async () => {
    const c = await insertCustomer(p, {
      fullName: "Vchbank Hai Mã",
      status: "reviewed",
      banks: [
        { key: "A", status: "passed" },
        { key: "B", status: "passed" },
      ],
    });
    const fromA = await insertVoucher(c.id, c.rows.A);
    const [fromB] = await db
      .insert(vouchers)
      .values({ customerId: c.id, customerBankId: c.rows.B, code: "ZZVCB-HM-11A1-BBBB" })
      .returning();
    await db.insert(zaloMessages).values({
      customerId: c.id,
      voucherId: fromB.id,
      kind: "voucher",
      toPhone: "0987654321",
      status: "sent",
    });
    const name = async (key: "A" | "B") =>
      (await db.select({ name: banks.name }).from(banks).where(eq(banks.id, p.bank[key])))[0].name;
    const rows = (await list(holder, { q: "vchbank" })).rows;
    expect(Object.fromEntries(rows.map((r) => [r.code, [r.bankName, r.zaloStatus]]))).toEqual({
      [fromA.code]: [await name("A"), null],
      [fromB.code]: [await name("B"), "sent"],
    });
    expect(await codes(holder, { q: "vchbank", zalo: "sent" })).toEqual([fromB.code]);
  });

  test("mã có nhiều lần gửi Zalo: một dòng; cột và bộ lọc Tin Zalo theo lần gửi mới nhất", async () => {
    const c = await insertCustomer(p, {
      fullName: "Vchresend Gửi Lại",
      status: "reviewed",
      banks: [{ key: "A", status: "passed" }],
    });
    const v = await insertVoucher(c.id, c.rows.A);
    const base = { customerId: c.id, voucherId: v.id, kind: "voucher", toPhone: "0987654321" };
    await db.insert(zaloMessages).values({ ...base, status: "failed", attempts: 3 });
    await db.insert(zaloMessages).values({ ...base, status: "sent", attempts: 1 });
    const r = await list(holder, { q: "vchresend" });
    expect([r.total, r.rows.map((x) => [x.code, x.zaloStatus])]).toEqual([1, [[v.code, "sent"]]]);
    expect(await codes(holder, { q: "vchresend", zalo: "sent" })).toEqual([v.code]);
    expect(await codes(holder, { q: "vchresend", zalo: "failed" })).toEqual([]);
  });
});
