import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { cleanTestUsers, makeActor } from "./helpers";
import { insertCustomer, setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import { auditLog, customerBanks } from "../../src/server/db/schema";
import { markBankGiftPaid } from "../../src/server/gift";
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
  test("dòng Chờ kiểm tra, Đạt, Không đạt của mã Ngân hàng tự chuyển: lưu giờ, người bấm và audit", async () => {
    const c = await insertCustomer(p, {
      fullName: "Bankgift Trần Minh Anh",
      status: "reviewed",
      submittedAt: new Date(),
      banks: [
        { key: "A", status: "pending" },
        { key: "B", status: "passed" },
        { key: "C", status: "failed" },
      ],
    });
    for (const key of ["A", "B", "C"]) {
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
    expect(audits).toHaveLength(3);
    expect(audits[0]).toEqual({
      detail: { customerBankId: c.rows.A },
      ip: "203.0.113.30",
    });
  });

  test("bấm 2 lần thì lần sau báo đã đánh dấu, giờ đánh dấu giữ lần đầu", async () => {
    const c = await insertCustomer(p, {
      fullName: "Bankgift Hai Lần",
      status: "pending_review",
      submittedAt: new Date(),
      banks: [{ key: "A", status: "pending" }],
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

  test("dòng chưa gửi, dòng của mã Công ty chuyển, dòng của hồ sơ khác: từ chối, không ghi gì", async () => {
    const c = await insertCustomer(p, {
      fullName: "Bankgift Từ Chối",
      status: "banks_selected",
      banks: [{ key: "D", status: "selected" }],
    });
    expect(await markBankGiftPaid(holder, c.id, c.rows.D, null)).toEqual({
      ok: false,
      status: 409,
      message: "Ngân hàng chưa gửi kiểm tra.",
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
    for (const row of [c.rows.D, co.rows.E]) expect((await paidOf(row)).at).toBeNull();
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
      status: "pending_review",
      submittedAt: new Date(),
      banks: [{ key: "B", status: "pending" }],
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
