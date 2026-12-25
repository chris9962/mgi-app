import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { cleanTestUsers, fakeStore } from "./helpers";
import { setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import { bankGuides, customerBanks, customers } from "../../src/server/db/schema";
import {
  createCustomer,
  markGuideProgress,
  reserveBanks,
  studentState,
  type Customer,
} from "../../src/server/customers";
import { CustomerForm } from "../../src/lib/customerForm";
import { codeDisplayOf, newBankGuide } from "../../src/lib/guideSteps";
import { POST as guideRoute } from "../../src/app/api/customers/me/guide/route";

const MONTH = "2026-11";
const SITE = `http://${process.env.STUDENT_HOST ?? "bank.localhost"}:3100`;
let p: Program;
let phoneSeq = 700;

async function student(): Promise<{ customer: Customer; token: string }> {
  phoneSeq += 1;
  const r = await createCustomer(
    CustomerForm.parse({
      schoolId: p.schoolId,
      fullName: "Học Sinh Xem Video",
      className: "10A1",
      phone: `0930000${phoneSeq}`,
      dob: "2000-01-01",
      consent: true,
    }),
    null,
  );
  if (!r.ok) throw new Error(r.message);
  const customer = await fresh(r.id);
  expect(await reserveBanks(customer, [p.bank.a, p.bank.b], MONTH)).toEqual({ ok: true });
  return { customer: await fresh(r.id), token: r.token };
}
const fresh = async (id: string) =>
  (await db.select().from(customers).where(eq(customers.id, id)))[0];
const progress = async (c: Customer) =>
  (await studentState(await fresh(c.id), MONTH, fakeStore().store)).banks.map((b) => ({
    bankId: b.bankId,
    videoWatched: b.videoWatched,
    linkOpened: b.linkOpened,
  }));
const rowOf = async (c: Customer, bankId: string) =>
  (await db.select().from(customerBanks).where(eq(customerBanks.customerId, c.id))).find(
    (r) => r.bankId === bankId,
  )!;
const req = (body: unknown, auth?: string, origin = SITE) =>
  new Request(`${SITE}/api/customers/me/guide`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      ...(auth ? { Authorization: auth } : {}),
    },
    body: JSON.stringify(body),
  });

beforeAll(async () => {
  await cleanTestUsers();
  p = await setupProgram("vgate", ["a", "b"]);
});
afterAll(cleanTestUsers);

describe("bước 1 của hướng dẫn: máy chủ nhớ theo hồ sơ và ngân hàng", () => {
  test("ngân hàng vừa chọn: chưa xem hết video, chưa bấm Mở link QR", async () => {
    const { customer } = await student();
    expect(await progress(customer)).toEqual([
      { bankId: p.bank.a, videoWatched: false, linkOpened: false },
      { bankId: p.bank.b, videoWatched: false, linkOpened: false },
    ]);
  });

  test("xem hết video của một ngân hàng: chỉ ngân hàng đó được ghi, link vẫn chưa bấm", async () => {
    const { customer } = await student();
    const a = await rowOf(customer, p.bank.a);
    expect(await markGuideProgress(customer, { customerBankId: a.id, step: "video" })).toEqual({
      ok: true,
    });
    expect(await progress(customer)).toEqual([
      { bankId: p.bank.a, videoWatched: true, linkOpened: false },
      { bankId: p.bank.b, videoWatched: false, linkOpened: false },
    ]);
  });

  test("bấm Mở link QR: ghi riêng, không cần đã xem hết video (video không tải được vẫn làm tiếp)", async () => {
    const { customer } = await student();
    const b = await rowOf(customer, p.bank.b);
    expect(await markGuideProgress(customer, { customerBankId: b.id, step: "link" })).toEqual({
      ok: true,
    });
    expect(await progress(customer)).toEqual([
      { bankId: p.bank.a, videoWatched: false, linkOpened: false },
      { bankId: p.bank.b, videoWatched: false, linkOpened: true },
    ]);
  });

  test("ghi lại lần hai thì giữ giờ của lần đầu", async () => {
    const { customer } = await student();
    const a = await rowOf(customer, p.bank.a);
    await markGuideProgress(customer, { customerBankId: a.id, step: "video" });
    const first = (await rowOf(customer, p.bank.a)).videoWatchedAt;
    expect(first).toBeInstanceOf(Date);
    await markGuideProgress(customer, { customerBankId: a.id, step: "video" });
    expect((await rowOf(customer, p.bank.a)).videoWatchedAt).toEqual(first);
  });

  test("dòng ngân hàng của hồ sơ khác: 404, dòng đó không đổi", async () => {
    const mine = await student();
    const other = await student();
    const theirs = await rowOf(other.customer, p.bank.a);
    expect(
      await markGuideProgress(mine.customer, { customerBankId: theirs.id, step: "video" }),
    ).toMatchObject({ ok: false, status: 404 });
    expect((await progress(other.customer))[0].videoWatched).toBe(false);
  });
});

describe("mã bắt buộc sao chép: máy chủ nhớ từng mã theo hồ sơ và ngân hàng", () => {
  const copied = async (c: Customer) =>
    (await studentState(await fresh(c.id), MONTH, fakeStore().store)).banks.map((b) => [
      b.bankId,
      b.referralCodeCopied,
      b.daoSaleCopied,
    ]);

  test("ngân hàng vừa chọn: chưa sao chép mã nào", async () => {
    const { customer } = await student();
    expect(await copied(customer)).toEqual([
      [p.bank.a, false, false],
      [p.bank.b, false, false],
    ]);
  });

  test("sao chép từng mã: ghi riêng từng mã, chỉ ở ngân hàng đó; video và link không đổi", async () => {
    const { customer } = await student();
    const a = await rowOf(customer, p.bank.a);
    expect(await markGuideProgress(customer, { customerBankId: a.id, step: "daoSale" })).toEqual({
      ok: true,
    });
    expect(await copied(customer)).toEqual([
      [p.bank.a, false, true],
      [p.bank.b, false, false],
    ]);
    expect(
      await markGuideProgress(customer, { customerBankId: a.id, step: "referralCode" }),
    ).toEqual({ ok: true });
    expect(await copied(customer)).toEqual([
      [p.bank.a, true, true],
      [p.bank.b, false, false],
    ]);
    expect(await progress(customer)).toEqual([
      { bankId: p.bank.a, videoWatched: false, linkOpened: false },
      { bankId: p.bank.b, videoWatched: false, linkOpened: false },
    ]);
  });

  test("sao chép lại lần hai thì giữ giờ của lần đầu", async () => {
    const { customer } = await student();
    const a = await rowOf(customer, p.bank.a);
    await markGuideProgress(customer, { customerBankId: a.id, step: "referralCode" });
    const first = (await rowOf(customer, p.bank.a)).referralCodeCopiedAt;
    expect(first).toBeInstanceOf(Date);
    await markGuideProgress(customer, { customerBankId: a.id, step: "referralCode" });
    expect((await rowOf(customer, p.bank.a)).referralCodeCopiedAt).toEqual(first);
  });

  test("web học sinh đọc lựa chọn của hướng dẫn mà mã đang chọn; hướng dẫn chưa chọn thì Không hiện", async () => {
    const base = newBankGuide(null).steps;
    await db
      .update(bankGuides)
      .set({ steps: { ...base, code: { ...base.code, display: "required" } } })
      .where(eq(bankGuides.id, p.guide.a));
    const { customer } = await student();
    const state = await studentState(await fresh(customer.id), MONTH, fakeStore().store);
    expect(state.banks.map((b) => [b.bankId, codeDisplayOf(b.steps)])).toEqual([
      [p.bank.a, "required"],
      [p.bank.b, "hidden"],
    ]);
    await db.update(bankGuides).set({ steps: base }).where(eq(bankGuides.id, p.guide.a));
  });
});

describe("route POST /api/customers/me/guide", () => {
  test("thiếu Bearer thì 401, trang khác gửi thì 403, body sai thì 400", async () => {
    const { customer, token } = await student();
    const a = await rowOf(customer, p.bank.a);
    const body = { customerBankId: a.id, step: "video" };
    expect((await guideRoute(req(body))).status).toBe(401);
    expect((await guideRoute(req(body, `Bearer ${token}`, "http://evil.example"))).status).toBe(
      403,
    );
    expect(
      (await guideRoute(req({ customerBankId: a.id, step: "photos" }, `Bearer ${token}`))).status,
    ).toBe(400);
    expect((await progress(customer))[0].videoWatched).toBe(false);
  });

  test("token đúng, bước sao chép mã: 204 và mã đó được ghi", async () => {
    const { customer, token } = await student();
    const a = await rowOf(customer, p.bank.a);
    const res = await guideRoute(
      req({ customerBankId: a.id, step: "referralCode" }, `Bearer ${token}`),
    );
    expect(res.status).toBe(204);
    const row = await rowOf(customer, p.bank.a);
    expect([row.referralCodeCopiedAt !== null, row.daoSaleCopiedAt]).toEqual([true, null]);
  });

  test("token đúng: 204 và ngân hàng được ghi", async () => {
    const { customer, token } = await student();
    const a = await rowOf(customer, p.bank.a);
    const res = await guideRoute(req({ customerBankId: a.id, step: "link" }, `Bearer ${token}`));
    expect(res.status).toBe(204);
    expect((await progress(customer))[0]).toEqual({
      bankId: p.bank.a,
      videoWatched: false,
      linkOpened: true,
    });
  });
});
