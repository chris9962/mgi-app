import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { cleanTestUsers, makeActor } from "./helpers";
import { insertCustomer, insertVoucher, setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import { auditLog, vouchers, zaloMessages } from "../../src/server/db/schema";
import { cancelOrder, createOrder } from "../../src/server/insuranceOrders";
import { confirmPurchase, listVouchers, PAGE_SIZE, undoPurchase } from "../../src/server/vouchers";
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
  p = await setupProgram("voucher", ["A"]);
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

describe("Xác nhận mua", () => {
  const now = new Date("2026-11-25T08:00:00Z");
  const values = (patch: Partial<Parameters<typeof confirmPurchase>[2]> = {}) => ({
    messageAt: new Date("2026-11-25T07:30:00Z"),
    messageSender: "Nguyễn Lan",
    messageText: "Tôi xác nhận mua",
    ...patch,
  });
  async function fresh(fullName = "Vchconfirm Trần Minh Anh") {
    const c = await insertCustomer(p, {
      fullName,
      status: "reviewed",
      banks: [{ key: "A", status: "passed" }],
    });
    return insertVoucher(c.id);
  }

  test("lưu bằng chứng, người xác nhận, ghi audit; bấm lần hai báo đã xác nhận và giữ bằng chứng cũ", async () => {
    const v = await fresh();
    expect(await confirmPurchase(holder, v.id, values(), null, now)).toEqual({ ok: true });
    expect(
      await confirmPurchase(holder, v.id, values({ messageSender: "Người khác" }), null, now),
    ).toMatchObject({ ok: false, status: 409 });
    const [row] = await db.select().from(vouchers).where(eq(vouchers.id, v.id));
    expect([row.confirmedBy, row.confirmedAt, row.messageSender, row.messageText]).toEqual([
      holder.id,
      now,
      "Nguyễn Lan",
      "Tôi xác nhận mua",
    ]);
    expect(
      await db
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.action, "confirm_purchase"), eq(auditLog.targetId, v.id))),
    ).toHaveLength(1);
  });

  test("giờ nhận tin ở tương lai hoặc trước lúc cấp mã bị từ chối; không quyền 403; mã lạ 404", async () => {
    const v = await fresh();
    const at = (iso: string) => values({ messageAt: new Date(iso) });
    for (const bad of ["2026-11-25T08:01:00Z", "2026-11-20T02:59:00Z"])
      expect([bad, await confirmPurchase(holder, v.id, at(bad), null, now)]).toMatchObject([
        bad,
        { ok: false, status: 400, field: "messageAt" },
      ]);
    expect(await confirmPurchase(other, v.id, values(), null, now)).toMatchObject({ status: 403 });
    expect(
      await confirmPurchase(holder, "3f2b9c1e-8a4d-4f6b-9c2e-1a2b3c4d5e6f", values(), null, now),
    ).toMatchObject({ status: 404 });
    // Ô nhập chỉ có tới phút: tin cùng phút với lúc cấp mã vẫn hợp lệ.
    expect(await confirmPurchase(holder, v.id, at("2026-11-20T03:00:00Z"), null, now)).toEqual({
      ok: true,
    });
  });

  test("hai nhân viên cùng bấm: chỉ một người ghi được", async () => {
    const v = await fresh();
    const results = await Promise.all([
      confirmPurchase(holder, v.id, values({ messageSender: "Một" }), null, now),
      confirmPurchase(p.manager, v.id, values({ messageSender: "Hai" }), null, now),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  test("bỏ xác nhận: mã về Đã cấp, xoá bằng chứng, audit giữ bằng chứng cũ; xác nhận lại được", async () => {
    const v = await fresh();
    expect(await undoPurchase(holder, v.id, null)).toMatchObject({ status: 409 });
    await confirmPurchase(holder, v.id, values(), null, now);
    expect(await undoPurchase(other, v.id, null)).toMatchObject({ status: 403 });
    expect(await undoPurchase(holder, v.id, null)).toEqual({ ok: true });
    const [row] = await db.select().from(vouchers).where(eq(vouchers.id, v.id));
    expect([
      row.confirmedAt,
      row.confirmedBy,
      row.messageAt,
      row.messageText,
      row.messageSender,
    ]).toEqual([null, null, null, "", ""]);
    const [log] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "undo_purchase"), eq(auditLog.targetId, v.id)));
    expect((log.detail as { before: unknown }).before).toMatchObject({
      confirmedBy: holder.id,
      messageSender: "Nguyễn Lan",
      messageText: "Tôi xác nhận mua",
    });
    expect(await confirmPurchase(holder, v.id, values(), null, now)).toEqual({ ok: true });
    expect(await undoPurchase(holder, "3f2b9c1e-8a4d-4f6b-9c2e-1a2b3c4d5e6f", null)).toMatchObject({
      status: 404,
    });
  });

  test("bỏ xác nhận: mã còn đơn thì từ chối, huỷ đơn rồi thì được", async () => {
    const v = await fresh();
    const seller = await makeActor("voucher_undo", "staff", ["vouchers", "insurance"]);
    await confirmPurchase(holder, v.id, values(), null, now);
    const order = await createOrder(
      seller,
      v.id,
      InsuranceOrderForm.parse({
        product: "student",
        startDate: "2026-11-26",
        fullName: "Vchconfirm Trần Minh Anh",
        className: "11A3",
      }),
      null,
      now,
    );
    if (!order.ok) throw new Error(order.message);
    expect(await undoPurchase(holder, v.id, null)).toMatchObject({
      status: 409,
      message: expect.stringMatching(/^Mã này đã có đơn DH-/),
    });
    await cancelOrder(seller, order.id, "Nhầm", null);
    expect(await undoPurchase(holder, v.id, null)).toEqual({ ok: true });
  });

  test("lọc theo trạng thái và tin Zalo; SĐT, địa chỉ chỉ trả cho người có quyền Bảo hiểm", async () => {
    const issued = await fresh("Vchstate Đã Cấp");
    const confirmed = await fresh("Vchstate Đã Xác Nhận");
    await confirmPurchase(holder, confirmed.id, values(), null, now);
    await db.insert(zaloMessages).values({
      customerId: issued.customerId,
      kind: "voucher",
      toPhone: "0987654321",
      status: "failed",
      attempts: 3,
    });
    expect(await codes(holder, { q: "vchstate", state: "issued" })).toEqual([issued.code]);
    expect(await codes(holder, { q: "vchstate", state: "confirmed" })).toEqual([confirmed.code]);
    expect(await codes(holder, { q: "vchstate", state: "insured" })).toEqual([]);
    expect(await codes(holder, { q: "vchstate", zalo: "failed" })).toEqual([issued.code]);
    const seller = await makeActor("voucher_seller", "staff", ["vouchers", "insurance"]);
    expect((await list(holder, { q: "vchstate" })).rows.map((r) => r.info)).toEqual([null, null]);
    expect((await list(seller, { q: "vchstate" })).rows[0].info).not.toBeNull();
  });
});
