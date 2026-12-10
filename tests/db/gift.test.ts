import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { insertCustomer, setupProgram, type Program } from "./fixtures";
import { cleanTestUsers, makeActor } from "./helpers";
import { db } from "../../src/server/db/client";
import { auditLog, banks, customers, giftClaims, referralCodes } from "../../src/server/db/schema";
import { claimGift, giftDetail, giftState, markGiftPaid } from "../../src/server/gift";
import { GiftForm } from "../../src/lib/giftForm";
import type { SessionUser } from "../../src/lib/types";

let p: Program;
let w: Program;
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
  p = await setupProgram("gift", ["A", "B", "C"], { giftPayer: "company" });
  w = await setupProgram("giftw", ["A", "B", "W"], { giftPayer: "company" });
  await db.update(banks).set({ kind: "wallet" }).where(eq(banks.id, w.bank.W));
  voucherStaff = await makeActor("gift_voucher", "staff", ["vouchers"]);
  plainStaff = await makeActor("gift_plain", "staff");
});
afterAll(cleanTestUsers);

describe("quà 20.000 đồng mỗi ngân hàng từ ngân hàng Đạt thứ hai", () => {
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

  test("chưa Đạt thì chưa có quà; Đạt 2 ngân hàng thì quà của ngân hàng Đạt thứ 2, chỉ khai đúng ngân hàng đó, một lần", async () => {
    const one = await insertCustomer(p, {
      fullName: "Gift Một",
      status: "pending_review",
      submittedAt: new Date(),
      banks: [
        { key: "A", status: "passed" },
        { key: "B", status: "pending" },
      ],
    });
    expect(await giftState(one.id)).toEqual([]);
    expect(await claimGift(await customerOf(one.id), form(p.bank.B))).toMatchObject({
      ok: false,
      status: 409,
    });

    const two = await insertCustomer(p, {
      fullName: "Gift Hai",
      status: "reviewed",
      submittedAt: new Date(),
      banks: [
        { key: "A", status: "passed" },
        { key: "B", status: "passed" },
      ],
    });
    const c = await customerOf(two.id);
    expect(await giftState(two.id)).toEqual([
      {
        bankId: p.bank.B,
        bankName: expect.any(String),
        wallet: false,
        bankPays: false,
        receivers: [],
        claim: null,
      },
    ]);
    const outsider = (await setupProgram("gift2", ["C"], { giftPayer: "company" })).bank.C;
    for (const bankId of [outsider, p.bank.A])
      expect(await claimGift(c, form(bankId))).toMatchObject({
        ok: false,
        status: 400,
        field: "bankId",
      });
    expect(await claimGift(c, form(p.bank.B, { receiveBankId: p.bank.A }))).toEqual({ ok: true });
    expect(await claimGift(c, form(p.bank.B))).toMatchObject({ ok: false, status: 409 });
    const [gift] = await giftState(two.id);
    expect(gift.claim).toMatchObject({
      bankId: p.bank.B,
      bankName: gift.bankName,
      accountNumber: "0123456789",
      accountName: "Trần Minh Anh",
      paidAt: null,
    });
  });

  test("mã Ngân hàng tự chuyển: quà không khai tài khoản, tab Quà không có tài khoản; dòng đã khai trước khi đổi vẫn giữ", async () => {
    const b = await setupProgram("giftbank", ["A", "B"], { giftPayer: "company" });
    const both = [
      { key: "A", status: "passed" as const, reviewedAt: new Date(Date.now() - 1000) },
      { key: "B", status: "passed" as const, reviewedAt: new Date() },
    ];
    const before = await insertCustomer(b, {
      fullName: "Gift Đã Khai",
      status: "reviewed",
      submittedAt: new Date(),
      banks: both,
    });
    expect(await claimGift(await customerOf(before.id), form(b.bank.B))).toEqual({ ok: true });
    await db.update(referralCodes).set({ giftPayer: "bank" }).where(eq(referralCodes.id, b.code.B));

    const after = await insertCustomer(b, {
      fullName: "Gift Ngân Hàng",
      status: "reviewed",
      submittedAt: new Date(),
      banks: both,
    });
    expect(await giftState(after.id)).toEqual([
      expect.objectContaining({ bankId: b.bank.B, bankPays: true, claim: null }),
    ]);
    expect(await claimGift(await customerOf(after.id), form(b.bank.B))).toMatchObject({
      ok: false,
      status: 409,
    });
    expect((await giftDetail(after.id)).slots).toEqual([
      expect.objectContaining({ bankId: b.bank.B, bankPays: true, claim: null }),
    ]);

    const [kept] = await giftState(before.id);
    expect(kept).toMatchObject({ bankPays: true, claim: { accountNumber: "0123456789" } });
  });

  test("quà tính theo thứ tự Đạt, không theo thứ tự chọn; ngân hàng Không đạt không có quà", async () => {
    const t = Date.now();
    const late = await insertCustomer(p, {
      fullName: "Gift Thứ Tự",
      status: "reviewed",
      submittedAt: new Date(),
      banks: [
        { key: "A", status: "passed", reviewedAt: new Date(t + 2000) },
        { key: "B", status: "passed", reviewedAt: new Date(t) },
        { key: "C", status: "failed" },
      ],
    });
    expect((await giftState(late.id)).map((g) => g.bankId)).toEqual([p.bank.A]);
  });

  test("3 ngân hàng Đạt thì 2 quà, mỗi quà chuyển vào ngân hàng của nó; dòng khai cũ ở ngân hàng Đạt đầu tính là quà của ngân hàng thứ 2", async () => {
    const t = Date.now();
    const three = await insertCustomer(p, {
      fullName: "Gift Ba",
      status: "reviewed",
      submittedAt: new Date(),
      banks: [
        { key: "A", status: "passed", reviewedAt: new Date(t) },
        { key: "B", status: "passed", reviewedAt: new Date(t + 1000) },
        { key: "C", status: "passed", reviewedAt: new Date(t + 2000) },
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
      (await giftState(three.id)).map((g) => [g.bankId, g.claim?.bankId, g.claim?.accountNumber]),
    ).toEqual([
      [p.bank.B, p.bank.A, "111111"],
      [p.bank.C, undefined, undefined],
    ]);
    expect(await claimGift(c, form(p.bank.B))).toMatchObject({ ok: false, status: 409 });
    expect(await claimGift(c, form(p.bank.C, { accountNumber: "333333" }))).toEqual({ ok: true });
    expect(
      (await giftState(three.id)).map((g) => [g.bankId, g.claim?.accountNumber ?? null]),
    ).toEqual([
      [p.bank.B, "111111"],
      [p.bank.C, "333333"],
    ]);
  });

  test("quà của ví chuyển vào ngân hàng loại Ngân hàng đã Đạt mà học sinh chọn", async () => {
    const t = Date.now();
    const s = await insertCustomer(w, {
      fullName: "Gift Ví",
      status: "reviewed",
      submittedAt: new Date(),
      banks: [
        { key: "A", status: "passed", reviewedAt: new Date(t) },
        { key: "W", status: "passed", reviewedAt: new Date(t + 1000) },
        { key: "B", status: "pending" },
      ],
    });
    const c = await customerOf(s.id);
    const [gift] = await giftState(s.id);
    expect(gift).toMatchObject({
      bankId: w.bank.W,
      wallet: true,
      receivers: [{ bankId: w.bank.A, bankName: expect.any(String) }],
      claim: null,
    });
    for (const receiveBankId of [undefined, w.bank.W, w.bank.B])
      expect(
        await claimGift(c, form(w.bank.W, receiveBankId ? { receiveBankId } : {})),
      ).toMatchObject({ ok: false, status: 400, field: "receiveBankId" });
    expect(await claimGift(c, form(w.bank.W, { receiveBankId: w.bank.A }))).toEqual({ ok: true });
    const [claimed] = await giftState(s.id);
    expect(claimed.claim).toMatchObject({
      bankId: w.bank.A,
      bankName: gift.receivers[0].bankName,
      accountNumber: "0123456789",
    });
    const [detail] = (await giftDetail(s.id)).slots;
    expect(detail.claim).toMatchObject({
      bankId: w.bank.W,
      receiveBankName: gift.receivers[0].bankName,
    });
  });

  test("dòng khai của ngân hàng chưa Đạt chờ ở tab Quà, chưa đánh dấu chuyển được", async () => {
    const s = await insertCustomer(p, {
      fullName: "Gift Chờ",
      status: "pending_review",
      submittedAt: new Date(),
      banks: [
        { key: "A", status: "passed" },
        { key: "B", status: "pending" },
      ],
    });
    const [old] = await db
      .insert(giftClaims)
      .values({
        customerId: s.id,
        bankId: p.bank.B,
        accountNumber: "222222",
        accountName: "Gift Chờ",
      })
      .returning({ id: giftClaims.id });
    expect(await giftState(s.id)).toEqual([]);
    const detail = await giftDetail(s.id);
    expect(detail.slots).toEqual([]);
    expect(detail.waiting.map((c) => [c.id, c.bankPassed])).toEqual([[old.id, false]]);
    expect(await markGiftPaid(voucherStaff, s.id, old.id, null)).toMatchObject({
      ok: false,
      status: 409,
    });
  });

  test("đánh dấu đã chuyển từng quà: cần quyền Quản lý voucher, quà lạ hoặc của hồ sơ khác thì 404, hai lần thì 409, ghi audit", async () => {
    const two = await insertCustomer(p, {
      fullName: "Gift Trả",
      status: "reviewed",
      submittedAt: new Date(),
      banks: [
        { key: "A", status: "passed" },
        { key: "B", status: "passed" },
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
    const [detail] = (await giftDetail(two.id)).slots;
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
