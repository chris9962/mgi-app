import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { cleanTestUsers, fakeStore } from "./helpers";
import { setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import { customerBanks, customers } from "../../src/server/db/schema";
import {
  createCustomer,
  reserveBanks,
  studentState,
  type Customer,
} from "../../src/server/customers";
import { CustomerForm } from "../../src/lib/customerForm";

const MONTH = "2026-11";
let p: Program;
let phoneSeq = 300;

async function student(): Promise<Customer> {
  phoneSeq += 1;
  const r = await createCustomer(
    CustomerForm.parse({
      schoolId: p.schoolId,
      fullName: "Học Sinh Mở Thêm",
      className: "10A1",
      parentPhone: `0920000${phoneSeq}`,
      consent: true,
      existingBankIds: [],
    }),
    null,
    MONTH,
  );
  if (!r.ok) throw new Error(r.message);
  return fresh(r.id);
}
const fresh = async (id: string) =>
  (await db.select().from(customers).where(eq(customers.id, id)))[0];
// Test chỉ kiểm luật giữ chỗ nên đặt thẳng trạng thái đã gửi, không nộp ảnh.
async function markSent(c: Customer, bankId: string) {
  await db
    .update(customerBanks)
    .set({ status: "pending", submittedAt: new Date() })
    .where(and(eq(customerBanks.customerId, c.id), eq(customerBanks.bankId, bankId)));
  await db.update(customers).set({ status: "pending_review" }).where(eq(customers.id, c.id));
}
const eligible = async (c: Customer) =>
  (await studentState(await fresh(c.id), MONTH, fakeStore().store)).eligibleBanks.map((b) => b.id);

beforeAll(async () => {
  await cleanTestUsers();
  p = await setupProgram("addmore", ["a", "b", "c", "d"]);
});
afterAll(cleanTestUsers);

describe("mở thêm ngân hàng từ màn Kết quả", () => {
  test("còn ngân hàng mở thêm chưa gửi thì vẫn chọn thêm được ngân hàng còn lại", async () => {
    const c = await student();
    expect(await reserveBanks(c, [p.bank.a], MONTH)).toEqual({ ok: true });
    await markSent(c, p.bank.a);
    expect(await reserveBanks(await fresh(c.id), [p.bank.b], MONTH)).toEqual({ ok: true });
    expect(await eligible(c)).toEqual([p.bank.c, p.bank.d]);
    expect(await reserveBanks(await fresh(c.id), [p.bank.c], MONTH)).toEqual({ ok: true });
    const rows = await db
      .select({
        bankId: customerBanks.bankId,
        status: customerBanks.status,
        added: customerBanks.added,
      })
      .from(customerBanks)
      .where(eq(customerBanks.customerId, c.id))
      .orderBy(customerBanks.slot);
    expect(rows.map((r) => [r.bankId, r.status, r.added])).toEqual([
      [p.bank.a, "pending", false],
      [p.bank.b, "selected", true],
      [p.bank.c, "selected", true],
    ]);
  });

  test("ngân hàng chọn ở lượt đầu chưa gửi thì chưa chọn thêm được", async () => {
    const c = await student();
    expect(await reserveBanks(c, [p.bank.a, p.bank.b], MONTH)).toEqual({ ok: true });
    await markSent(c, p.bank.a);
    expect(await reserveBanks(await fresh(c.id), [p.bank.c], MONTH)).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(await eligible(c)).toEqual([]);
  });
});
