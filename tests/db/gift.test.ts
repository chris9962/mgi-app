import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { insertCustomer, setupProgram, type Program } from "./fixtures";
import { cleanTestUsers, makeActor } from "./helpers";
import { db } from "../../src/server/db/client";
import { auditLog, customers, giftClaims } from "../../src/server/db/schema";
import { claimGift, giftDetail, giftState, markGiftPaid } from "../../src/server/gift";
import { GiftForm } from "../../src/lib/giftForm";
import type { SessionUser } from "../../src/lib/types";

let p: Program;
let voucherStaff: SessionUser;
let plainStaff: SessionUser;

const customerOf = async (id: string) =>
  (await db.select().from(customers).where(eq(customers.id, id)))[0];
const form = (bankId: string, extra: Record<string, unknown> = {}) =>
  GiftForm.parse({
    bankId,
    accountNumber: "0123 456 789",
    accountName: "  Trần   Minh Anh ",
    ...extra,
  });

beforeAll(async () => {
  await cleanTestUsers();
  p = await setupProgram("gift", ["A", "B", "C"]);
  voucherStaff = await makeActor("gift_voucher", "staff", ["vouchers"]);
  plainStaff = await makeActor("gift_plain", "staff");
});
afterAll(cleanTestUsers);

describe("quà 20.000 đồng mỗi ngân hàng từ ngân hàng thứ hai", () => {
  test("form: số tài khoản bỏ dấu cách và dấu chấm, 6 tới 20 chữ số; tên gọn khoảng trắng", () => {
    expect(form(p.bank.A)).toMatchObject({
      accountNumber: "0123456789",
      accountName: "Trần Minh Anh",
    });
    expect(
      GiftForm.safeParse({ bankId: p.bank.A, accountNumber: "12345", accountName: "A" }).success,
    ).toBe(false);
    expect(
      GiftForm.safeParse({ bankId: p.bank.A, accountNumber: "12a456", accountName: "A" }).success,
    ).toBe(false);
    expect(
      GiftForm.safeParse({ bankId: "x", accountNumber: "123456", accountName: "A" }).success,
    ).toBe(false);
  });

  test("gửi 1 ngân hàng thì chưa có quà; gửi 2 thì có quà của ngân hàng thứ 2, chỉ khai đúng ngân hàng đó, một lần", async () => {
    const one = await insertCustomer(p, {
      fullName: "Gift Một",
      status: "pending_review",
      submittedAt: new Date(),
      banks: [
        { key: "A", status: "pending" },
        { key: "B", status: "selected" },
      ],
    });
    expect(await giftState(one.id)).toEqual([]);
    expect(await claimGift(await customerOf(one.id), form(p.bank.A))).toMatchObject({
      ok: false,
      status: 409,
    });

    const two = await insertCustomer(p, {
      fullName: "Gift Hai",
      status: "pending_review",
      submittedAt: new Date(),
      banks: [
        { key: "A", status: "pending" },
        { key: "B", status: "passed" },
      ],
    });
    const c = await customerOf(two.id);
    expect(await giftState(two.id)).toEqual([
      { bankId: p.bank.B, bankName: expect.any(String), claim: null },
    ]);
    const outsider = (await setupProgram("gift2", ["C"])).bank.C;
    for (const bankId of [outsider, p.bank.A])
      expect(await claimGift(c, form(bankId))).toMatchObject({
        ok: false,
        status: 400,
        field: "bankId",
      });
    expect(await claimGift(c, form(p.bank.B))).toEqual({ ok: true });
    expect(await claimGift(c, form(p.bank.B))).toMatchObject({ ok: false, status: 409 });
    const [gift] = await giftState(two.id);
    expect(gift.claim).toMatchObject({
      bankName: gift.bankName,
      accountNumber: "0123456789",
      accountName: "Trần Minh Anh",
      paidAt: null,
    });
  });

  test("3 ngân hàng thì 2 quà, mỗi quà chuyển vào ngân hàng của nó; dòng khai cũ ở ngân hàng đầu tính là quà của ngân hàng thứ 2", async () => {
    const three = await insertCustomer(p, {
      fullName: "Gift Ba",
      status: "reviewed",
      submittedAt: new Date(),
      banks: [
        { key: "A", status: "passed" },
        { key: "B", status: "passed" },
        { key: "C", status: "passed" },
      ],
    });
    await db.insert(giftClaims).values({
      customerId: three.id,
      bankId: p.bank.A,
      accountNumber: "111111",
      accountName: "Gift Ba",
    });
    const c = await customerOf(three.id);
    expect(
      (await giftState(three.id)).map((g) => [g.bankId, g.claim?.accountNumber ?? null]),
    ).toEqual([
      [p.bank.B, "111111"],
      [p.bank.C, null],
    ]);
    expect(await claimGift(c, form(p.bank.B))).toMatchObject({ ok: false, status: 409 });
    expect(await claimGift(c, form(p.bank.C, { accountNumber: "333333" }))).toEqual({ ok: true });
    expect(
      (await giftState(three.id)).map((g) => [g.bankId, g.claim?.accountNumber ?? null]),
    ).toEqual([
      [p.bank.B, "111111"],
      [p.bank.C, "333333"],
    ]);
    const fresh = await insertCustomer(p, {
      fullName: "Gift Ba Mới",
      status: "reviewed",
      submittedAt: new Date(),
      banks: [
        { key: "A", status: "passed" },
        { key: "B", status: "failed" },
        { key: "C", status: "pending" },
      ],
    });
    const f = await customerOf(fresh.id);
    expect(await claimGift(f, form(p.bank.C))).toEqual({ ok: true });
    expect(await claimGift(f, form(p.bank.B))).toEqual({ ok: true });
    expect(await claimGift(f, form(p.bank.A))).toMatchObject({ status: 400, field: "bankId" });
  });

  test("đánh dấu đã chuyển từng quà: cần quyền Quản lý voucher, quà lạ hoặc của hồ sơ khác thì 404, hai lần thì 409, ghi audit", async () => {
    const two = await insertCustomer(p, {
      fullName: "Gift Trả",
      status: "pending_review",
      submittedAt: new Date(),
      banks: [
        { key: "A", status: "pending" },
        { key: "B", status: "pending" },
      ],
    });
    await claimGift(await customerOf(two.id), form(p.bank.B));
    const [claim] = await db.select().from(giftClaims).where(eq(giftClaims.customerId, two.id));
    const other = await insertCustomer(p, { fullName: "Gift Khác", status: "new" });
    expect(await markGiftPaid(voucherStaff, two.id, randomUUID(), null)).toMatchObject({
      status: 404,
    });
    expect(await markGiftPaid(voucherStaff, other.id, claim.id, null)).toMatchObject({
      status: 404,
    });
    expect(await markGiftPaid(plainStaff, two.id, claim.id, null)).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(await markGiftPaid(voucherStaff, two.id, claim.id, null)).toEqual({ ok: true });
    expect(await markGiftPaid(voucherStaff, two.id, claim.id, null)).toMatchObject({
      ok: false,
      status: 409,
    });
    const [detail] = await giftDetail(two.id);
    expect(detail.claim?.paidBy).toBe(voucherStaff.fullName);
    expect(detail.claim?.paidAt).toBeInstanceOf(Date);
    const logs = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.userId, voucherStaff.id), eq(auditLog.action, "pay_gift")));
    expect(logs.map((l) => l.detail)).toEqual([{ claimId: claim.id }]);
    const [row] = await db.select().from(giftClaims).where(eq(giftClaims.id, claim.id));
    expect(row.paidBy).toBe(voucherStaff.id);
  });
});
