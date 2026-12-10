import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { cleanTestUsers } from "./helpers";
import { setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import {
  auditLog,
  customerBanks,
  customerExistingBanks,
  customers,
} from "../../src/server/db/schema";
import { setSchoolActive } from "../../src/server/schools";
import {
  createCustomer,
  ownCustomerInfo,
  reserveBanks,
  updateOwnCustomer,
  updateOwnDetails,
  type Customer,
} from "../../src/server/customers";
import { CustomerEditForm, CustomerForm, CustomerSelfEditForm } from "../../src/lib/customerForm";

const MONTH = "2026-11";
let p: Program;
let phoneSeq = 700;

async function student(existingBankIds: string[] = []): Promise<Customer> {
  phoneSeq += 1;
  const r = await createCustomer(
    CustomerForm.parse({
      schoolId: p.schoolId,
      fullName: "Học Sinh Sửa",
      className: "10A1",
      phone: `0910000${phoneSeq}`,
      dob: "2000-01-01",
      consent: true,
      existingBankIds,
    }),
    null,
    MONTH,
  );
  if (!r.ok) throw new Error(r.message);
  return (await db.select().from(customers).where(eq(customers.id, r.id)))[0];
}
const fresh = async (c: Customer) =>
  (await db.select().from(customers).where(eq(customers.id, c.id)))[0];
const edit = (over: Record<string, unknown> = {}) =>
  CustomerSelfEditForm.parse({
    fullName: "  Tên   Mới ",
    className: "11 b2",
    phone: "0910 000 799",
    dob: "2000-01-01",
    existingBankIds: [],
    ...over,
  });

beforeAll(async () => {
  await cleanTestUsers();
  p = await setupProgram("edit", ["a", "b"]);
});
afterAll(cleanTestUsers);
beforeEach(async () => {
  await setSchoolActive(p.manager, p.schoolId, true);
});

describe("học sinh sửa thông tin trước khi gửi kiểm tra", () => {
  test("hồ sơ chưa chọn ngân hàng: đọc lại được thông tin đã khai và sửa được", async () => {
    const c = await student([p.bank.a]);
    expect(await ownCustomerInfo(c)).toMatchObject({
      ok: true,
      info: {
        fullName: "Học Sinh Sửa",
        className: "10A1",
        phone: c.phone,
        existingBankIds: [p.bank.a],
      },
    });
    expect(await updateOwnCustomer(c, edit({ existingBankIds: [p.bank.b] }), MONTH)).toEqual({
      ok: true,
    });
    const after = await fresh(c);
    expect(after).toMatchObject({
      fullName: "Tên Mới",
      nameSearch: "ten moi",
      className: "11B2",
      phone: "0910000799",
      status: "new",
    });
    expect(
      (
        await db
          .select()
          .from(customerExistingBanks)
          .where(eq(customerExistingBanks.customerId, c.id))
      ).map((r) => r.bankId),
    ).toEqual([p.bank.b]);
  });

  test("tick đủ ngân hàng thì thành no_bank, bỏ tick thì về new", async () => {
    const c = await student();
    const own = { phone: c.phone };
    expect(
      await updateOwnCustomer(c, edit({ ...own, existingBankIds: [p.bank.a, p.bank.b] }), MONTH),
    ).toEqual({ ok: true });
    expect((await fresh(c)).status).toBe("no_bank");
    expect(await updateOwnCustomer(await fresh(c), edit(own), MONTH)).toEqual({ ok: true });
    expect((await fresh(c)).status).toBe("new");
  });

  test("đã chọn ngân hàng hoặc đã gửi kiểm tra thì không sửa được", async () => {
    const c = await student();
    expect(await reserveBanks(c, [p.bank.a, p.bank.b], MONTH)).toEqual({ ok: true });
    expect(await updateOwnCustomer(c, edit(), MONTH)).toMatchObject({ ok: false, status: 409 });
    expect((await fresh(c)).fullName).toBe("Học Sinh Sửa");
    // Bước mở tài khoản vẫn đọc được thông tin: web đọc trước, xoá ngân hàng xong mới mở màn sửa.
    expect(await ownCustomerInfo(await fresh(c))).toMatchObject({ ok: true });
    await db.update(customers).set({ status: "pending_review" }).where(eq(customers.id, c.id));
    expect(await ownCustomerInfo(await fresh(c))).toMatchObject({ ok: false, status: 409 });
    expect(await updateOwnCustomer(c, edit(), MONTH)).toMatchObject({ ok: false, status: 409 });
  });

  test("trùng họ tên và SĐT phụ huynh của hồ sơ khác thì báo đã có hồ sơ; giữ nguyên của mình thì sửa được", async () => {
    const other = await student();
    const c = await student();
    expect(
      await updateOwnCustomer(c, edit({ fullName: "học sinh sửa", phone: other.phone }), MONTH),
    ).toMatchObject({ ok: false, status: 409, message: "Thông tin đã có hồ sơ.", duplicate: true });
    expect((await fresh(c)).phone).toBe(c.phone);
    expect(
      await updateOwnCustomer(
        c,
        edit({ fullName: c.fullName, className: "10A9", phone: c.phone }),
        MONTH,
      ),
    ).toEqual({ ok: true });
    expect((await fresh(c)).className).toBe("10A9");
  });

  test("trường đã đóng hoặc ngân hàng lạ thì từ chối", async () => {
    const c = await student();
    expect(
      await updateOwnCustomer(c, edit({ existingBankIds: [p.schoolId] }), MONTH),
    ).toMatchObject({ ok: false, status: 400, field: "existingBankIds" });
    await setSchoolActive(p.manager, p.schoolId, false);
    expect(await updateOwnCustomer(c, edit(), MONTH)).toMatchObject({ ok: false, status: 409 });
    expect((await fresh(c)).fullName).toBe("Học Sinh Sửa");
  });
});

describe("học sinh sửa họ tên, lớp, SĐT phụ huynh tới khi có ngân hàng Đạt", () => {
  const details = (over: Record<string, unknown> = {}) =>
    CustomerEditForm.parse({
      fullName: " Tên  Đã Gửi ",
      className: "12 c1",
      phone: "0910 000 900",
      dob: "2000-01-01",
      ...over,
    });
  async function submitted() {
    const c = await student();
    expect(await reserveBanks(c, [p.bank.a], MONTH)).toEqual({ ok: true });
    await db
      .update(customerBanks)
      .set({ status: "pending", submittedAt: new Date() })
      .where(eq(customerBanks.customerId, c.id));
    await db.update(customers).set({ status: "pending_review" }).where(eq(customers.id, c.id));
    return fresh(c);
  }

  test("đã gửi kiểm tra mà chưa có ngân hàng Đạt: sửa được, ngân hàng giữ nguyên, ghi audit", async () => {
    const c = await submitted();
    expect(await updateOwnDetails(c, details(), "203.0.113.5")).toEqual({ ok: true });
    expect(await fresh(c)).toMatchObject({
      fullName: "Tên Đã Gửi",
      nameSearch: "ten da gui",
      className: "12C1",
      phone: "0910000900",
      status: "pending_review",
    });
    const banks = await db
      .select({ status: customerBanks.status })
      .from(customerBanks)
      .where(eq(customerBanks.customerId, c.id));
    expect(banks).toEqual([{ status: "pending" }]);
    const [audit] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "update_own_customer"), eq(auditLog.targetId, c.id)));
    expect(audit).toMatchObject({
      userId: null,
      targetType: "customers",
      ip: "203.0.113.5",
      detail: {
        before: { fullName: "Học Sinh Sửa", className: "10A1", phone: c.phone },
        after: {
          fullName: "Tên Đã Gửi",
          className: "12C1",
          dob: "2000-01-01",
          phone: "0910000900",
          parentPhone: null,
        },
      },
    });
  });

  test("đổi ngày sinh sang dưới 18 tuổi thì lưu SĐT phụ huynh; đổi lại đủ 18 tuổi thì xoá", async () => {
    const c = await submitted();
    expect(
      await updateOwnDetails(
        c,
        details({ phone: "0910000901", dob: "2015-03-04", parentPhone: "0912345678" }),
        null,
      ),
    ).toEqual({ ok: true });
    expect(await fresh(c)).toMatchObject({ dob: "2015-03-04", parentPhone: "0912345678" });
    expect(
      await updateOwnDetails(c, details({ phone: "0910000901", parentPhone: "0912345678" }), null),
    ).toEqual({ ok: true });
    expect(await fresh(c)).toMatchObject({ dob: "2000-01-01", parentPhone: null });
  });

  test("có ngân hàng Đạt thì không sửa được", async () => {
    const c = await submitted();
    await db.update(customers).set({ firstPassedAt: new Date() }).where(eq(customers.id, c.id));
    expect(await updateOwnDetails(c, details(), null)).toMatchObject({ ok: false, status: 409 });
    expect((await fresh(c)).fullName).toBe("Học Sinh Sửa");
  });

  test("trùng họ tên và SĐT phụ huynh của hồ sơ khác thì báo đã có hồ sơ; giữ nguyên của mình thì sửa được", async () => {
    const other = await student();
    const c = await submitted();
    expect(
      await updateOwnDetails(c, details({ fullName: "học sinh sửa", phone: other.phone }), null),
    ).toMatchObject({ ok: false, status: 409, message: "Thông tin đã có hồ sơ.", duplicate: true });
    expect((await fresh(c)).phone).toBe(c.phone);
    expect(
      await updateOwnDetails(
        c,
        details({ fullName: c.fullName, className: "10A9", phone: c.phone }),
        null,
      ),
    ).toEqual({ ok: true });
    expect((await fresh(c)).className).toBe("10A9");
  });
});
