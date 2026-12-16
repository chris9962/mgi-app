import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { cleanTestUsers, makeActor } from "./helpers";
import { insertCustomer, setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import { auditLog, banks, customerBanks, customers } from "../../src/server/db/schema";
import { studentState } from "../../src/server/customers";
import { giftDetail, markBankGiftPaid } from "../../src/server/gift";
import { PATCH as giftRoute } from "../../src/app/api/admin/customers/[id]/gift/route";
import { SESSION_COOKIE, createSession } from "../../src/server/auth/session";
import type { SessionUser } from "../../src/lib/types";

let p: Program;
let company: Program;
let holder: SessionUser;
let other: SessionUser;

const paidOf = async (customerBankId: string) =>
  (
    await db
      .select({ at: customerBanks.giftPaidAt, by: customerBanks.giftPaidBy })
      .from(customerBanks)
      .where(eq(customerBanks.id, customerBankId))
  )[0];

beforeAll(async () => {
  await cleanTestUsers();
  p = await setupProgram("bankgift", ["A", "B", "C", "D"]);
  company = await setupProgram("bankgiftco", ["E"], { giftPayer: "company" });
  holder = await makeActor("bankgift_holder", "staff", ["vouchers"], Object.values(p.bank));
  other = await makeActor("bankgift_other", "staff", [], Object.values(p.bank));
});
afterAll(cleanTestUsers);

describe("đánh dấu Ngân hàng đã chuyển", () => {
  test("dòng Đạt của mã Ngân hàng tự chuyển: lưu giờ, người bấm và audit", async () => {
    const c = await insertCustomer(p, {
      fullName: "Bankgift Trần Minh Anh",
      status: "reviewed",
      submittedAt: new Date(),
      banks: [
        { key: "A", status: "passed" },
        { key: "B", status: "passed" },
      ],
    });
    for (const key of ["A", "B"]) {
      expect(await markBankGiftPaid(holder, c.id, c.rows[key], "203.0.113.30")).toEqual({
        ok: true,
      });
      const paid = await paidOf(c.rows[key]);
      expect(paid.at).toBeInstanceOf(Date);
      expect(paid.by).toBe(holder.id);
    }
    const audits = await db
      .select({ detail: auditLog.detail, ip: auditLog.ip })
      .from(auditLog)
      .where(and(eq(auditLog.action, "mark_bank_gift_paid"), eq(auditLog.targetId, c.id)));
    expect(audits).toHaveLength(2);
    expect(audits[0]).toEqual({
      detail: { customerBankId: c.rows.A },
      ip: "203.0.113.30",
    });
  });

  test("bấm 2 lần thì lần sau báo đã đánh dấu, giờ đánh dấu giữ lần đầu", async () => {
    const c = await insertCustomer(p, {
      fullName: "Bankgift Hai Lần",
      status: "reviewed",
      submittedAt: new Date(),
      banks: [{ key: "A", status: "passed" }],
    });
    expect(await markBankGiftPaid(holder, c.id, c.rows.A, null)).toEqual({ ok: true });
    const first = await paidOf(c.rows.A);
    expect(await markBankGiftPaid(holder, c.id, c.rows.A, null)).toEqual({
      ok: false,
      status: 409,
      message: "Đã đánh dấu ngân hàng chuyển.",
    });
    expect((await paidOf(c.rows.A)).at).toEqual(first.at);
  });

  test("dòng chưa gửi, dòng Chờ kiểm tra, dòng Không đạt, dòng của mã Công ty chuyển, dòng của hồ sơ khác: từ chối, không ghi gì", async () => {
    const c = await insertCustomer(p, {
      fullName: "Bankgift Từ Chối",
      status: "pending_review",
      submittedAt: new Date(),
      banks: [
        { key: "D", status: "selected" },
        { key: "C", status: "failed" },
        { key: "B", status: "pending" },
      ],
    });
    expect(await markBankGiftPaid(holder, c.id, c.rows.B, null)).toEqual({
      ok: false,
      status: 409,
      message: "Ngân hàng chưa Đạt.",
    });
    expect(await markBankGiftPaid(holder, c.id, c.rows.D, null)).toEqual({
      ok: false,
      status: 409,
      message: "Ngân hàng chưa gửi kiểm tra.",
    });
    expect(await markBankGiftPaid(holder, c.id, c.rows.C, null)).toEqual({
      ok: false,
      status: 409,
      message: "Ngân hàng Không đạt.",
    });
    const co = await insertCustomer(company, {
      fullName: "Bankgift Công Ty",
      status: "reviewed",
      submittedAt: new Date(),
      banks: [{ key: "E", status: "passed" }],
    });
    expect(await markBankGiftPaid(holder, co.id, co.rows.E, null)).toEqual({
      ok: false,
      status: 409,
      message: "Mã này do công ty chuyển quà.",
    });
    expect(await markBankGiftPaid(holder, c.id, co.rows.E, null)).toEqual({
      ok: false,
      status: 404,
      message: "Không tìm thấy ngân hàng của học sinh.",
    });
    for (const row of [c.rows.D, c.rows.C, c.rows.B, co.rows.E])
      expect((await paidOf(row)).at).toBeNull();
  });

  test("người không có quyền Quản lý voucher: 403", async () => {
    const c = await insertCustomer(p, {
      fullName: "Bankgift Không Quyền",
      status: "pending_review",
      submittedAt: new Date(),
      banks: [{ key: "A", status: "pending" }],
    });
    expect(await markBankGiftPaid(other, c.id, c.rows.A, null)).toEqual({
      ok: false,
      status: 403,
      message: "Không có quyền đánh dấu chuyển quà.",
    });
    expect((await paidOf(c.rows.A)).at).toBeNull();
  });

  test("route nhận customerBankId thì đánh dấu dòng ngân hàng", async () => {
    const c = await insertCustomer(p, {
      fullName: "Bankgift Route",
      status: "reviewed",
      submittedAt: new Date(),
      banks: [{ key: "B", status: "passed" }],
    });
    const { token } = await createSession(holder.id);
    const res = await giftRoute(
      new Request(`http://admin.localhost:3100/api/admin/customers/${c.id}/gift`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://admin.localhost:3100",
          Cookie: `${SESSION_COOKIE}=${token}`,
        },
        body: JSON.stringify({ customerBankId: c.rows.B }),
      }),
      { params: Promise.resolve({ id: c.id }) },
    );
    expect(res.status).toBe(204);
    expect((await paidOf(c.rows.B)).by).toBe(holder.id);
  });
});

describe("dòng tiền trên web học sinh", () => {
  test("mỗi ngân hàng đã gửi, kể cả Không đạt, có quà của ngân hàng: ngân hàng ghi tiền, ví ghi xu; dòng chưa gửi và mã Công ty chuyển không có; đánh dấu thì paid", async () => {
    await db.update(banks).set({ giftAmount: 55_000 }).where(eq(banks.id, p.bank.A));
    await db.update(banks).set({ kind: "wallet" }).where(eq(banks.id, p.bank.C));
    try {
      const c = await insertCustomer(p, {
        fullName: "Bankgift Dòng Tiền",
        status: "reviewed",
        submittedAt: new Date(),
        banks: [
          { key: "A", status: "passed" },
          { key: "B", status: "failed" },
          { key: "C", status: "pending" },
          { key: "D", status: "selected" },
        ],
      });
      const [row] = await db.select().from(customers).where(eq(customers.id, c.id));
      const state = await studentState(row);
      expect(state.banks.map((b) => [b.bankId, b.gift])).toEqual([
        [p.bank.A, { amount: 55_000, coins: false, paid: false }],
        [p.bank.B, { amount: 30_000, coins: false, paid: false }],
        [p.bank.C, { amount: 80_000, coins: true, paid: false }],
        [p.bank.D, null],
      ]);
      // Hộp chúc mừng ghi đúng quà của ngân hàng còn đang làm (chốt 2026-12-11).
      expect(state.banks.map((b) => b.giftOffer)).toEqual([
        null,
        null,
        null,
        { amount: 30_000, coins: false },
      ]);
      expect(state.banks.map((b) => b.kind)).toEqual(["bank", "bank", "wallet", "bank"]);
      expect(state.gifts).toEqual([]);
      expect(await markBankGiftPaid(holder, c.id, c.rows.A, null)).toEqual({ ok: true });
      expect((await studentState(row)).banks[0].gift).toEqual({
        amount: 55_000,
        coins: false,
        paid: true,
      });

      const co = await insertCustomer(company, {
        fullName: "Bankgift Dòng Công Ty",
        status: "reviewed",
        submittedAt: new Date(),
        banks: [{ key: "E", status: "passed" }],
      });
      const [coRow] = await db.select().from(customers).where(eq(customers.id, co.id));
      expect((await studentState(coRow)).banks.map((b) => b.gift)).toEqual([null]);
      const coSelected = await insertCustomer(company, {
        fullName: "Bankgift Công Ty Đang Làm",
        status: "banks_selected",
        banks: [{ key: "E", status: "selected" }],
      });
      const [coSelRow] = await db.select().from(customers).where(eq(customers.id, coSelected.id));
      expect((await studentState(coSelRow)).banks.map((b) => b.giftOffer)).toEqual([null]);
    } finally {
      await db.update(banks).set({ giftAmount: 30_000 }).where(eq(banks.id, p.bank.A));
      await db.update(banks).set({ kind: "bank" }).where(eq(banks.id, p.bank.C));
    }
  });
});

describe("số tiền trên thẻ ở bước Chọn ngân hàng", () => {
  test("ghi quà của ngân hàng; mã sẽ chia là mã Công ty chuyển thì không ghi", async () => {
    await db.update(banks).set({ giftAmount: 120_000 }).where(eq(banks.id, p.bank.A));
    await db.update(banks).set({ kind: "wallet", giftCoins: 90_000 }).where(eq(banks.id, p.bank.C));
    const giftsOf = async (program: Program) => {
      const c = await insertCustomer(program, { fullName: "Bankgift Thẻ", status: "new" });
      const [row] = await db.select().from(customers).where(eq(customers.id, c.id));
      const ids = Object.entries(program.bank);
      return Object.fromEntries(
        (await studentState(row)).eligibleBanks.flatMap((b) => {
          const key = ids.find(([, id]) => id === b.id)?.[0];
          return key ? [[key, b.gift]] : [];
        }),
      );
    };
    try {
      expect(await giftsOf(p)).toMatchObject({
        A: { amount: 120_000, coins: false },
        B: { amount: 30_000, coins: false },
        C: { amount: 90_000, coins: true },
      });
      expect((await giftsOf(company)).E).toBeNull();
    } finally {
      await db.update(banks).set({ giftAmount: 30_000 }).where(eq(banks.id, p.bank.A));
      await db.update(banks).set({ kind: "bank", giftCoins: 80_000 }).where(eq(banks.id, p.bank.C));
    }
  });
});

describe("tab Quà tặng ở trang quản lý", () => {
  test("liệt kê ngân hàng Chờ kiểm tra, Đạt của mã Ngân hàng tự chuyển theo thứ tự chọn; bỏ Chưa gửi, Không đạt, mã Công ty chuyển", async () => {
    await db.update(banks).set({ kind: "wallet" }).where(eq(banks.id, p.bank.C));
    try {
      const c = await insertCustomer(p, {
        fullName: "Bankgift Tab Quà",
        status: "reviewed",
        submittedAt: new Date(),
        banks: [
          { key: "C", status: "pending" },
          { key: "A", status: "passed" },
          { key: "B", status: "failed" },
          { key: "D", status: "selected" },
        ],
      });
      expect(await markBankGiftPaid(holder, c.id, c.rows.A, null)).toEqual({ ok: true });
      const detail = await giftDetail(c.id);
      expect(detail.banks).toEqual([
        {
          customerBankId: c.rows.C,
          bankId: p.bank.C,
          bankName: expect.any(String),
          status: "pending",
          value: { amount: 80_000, coins: true },
          paidAt: null,
          paidById: null,
          paidBy: null,
        },
        {
          customerBankId: c.rows.A,
          bankId: p.bank.A,
          bankName: expect.any(String),
          status: "passed",
          value: { amount: 30_000, coins: false },
          paidAt: expect.any(Date),
          paidById: holder.id,
          paidBy: expect.stringContaining("bankgift_holder"),
        },
      ]);
      expect(detail.slots).toEqual([]);

      const co = await insertCustomer(company, {
        fullName: "Bankgift Tab Công Ty",
        status: "reviewed",
        submittedAt: new Date(),
        banks: [{ key: "E", status: "passed" }],
      });
      expect((await giftDetail(co.id)).banks).toEqual([]);
    } finally {
      await db.update(banks).set({ kind: "bank" }).where(eq(banks.id, p.bank.C));
    }
  });
});
