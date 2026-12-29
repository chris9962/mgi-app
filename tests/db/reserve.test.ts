import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import {
  TEST_NAME,
  cleanTestUsers,
  firstGuideId,
  fakeStore,
  makeActor,
  TEST_OPEN_URL,
  TEST_QR_KEY,
} from "./helpers";
import { db } from "../../src/server/db/client";
import {
  banks,
  customerBanks,
  customers,
  referralCodeMonths,
  referralCodes,
} from "../../src/server/db/schema";
import { createBank, setBankActive } from "../../src/server/banks";
import { createSchool } from "../../src/server/schools";
import { createCode } from "../../src/server/referralCodes";
import {
  createCustomer,
  reserveBanks,
  studentState,
  type Customer,
} from "../../src/server/customers";
import { BankForm } from "../../src/lib/bankForm";
import { CodeForm } from "../../src/lib/codeForm";
import { CustomerForm } from "../../src/lib/customerForm";
import { STUDY_FUND_TEXT_ID } from "../../src/lib/bankDoneTextForm";
import { SchoolForm } from "../../src/lib/schoolForm";
import type { SessionUser } from "../../src/lib/types";

const MONTH = "2026-11";
let manager: SessionUser;
let phoneSeq = 200;
const bank: Record<string, string> = {};
const code: Record<string, string> = {};
const school: Record<string, string> = {};

const addSchool = async (key: string) => {
  const r = await createSchool(
    manager,
    SchoolForm.parse({
      name: TEST_NAME + "B2 " + key,
      provinceCode: "80",
      wardCode: "25585",
      contactName: "A",
      contactPhone: "0903111222",
      insuredGroup: "0407",
      bankDoneTextId: STUDY_FUND_TEXT_ID,
    }),
  );
  if (!r.ok) throw new Error(r.message);
  school[key] = r.id;
};
const addBank = async (key: string, sortOrder: number) => {
  const r = await createBank(
    manager,
    BankForm.parse({
      code: "ZZB2" + key,
      name: TEST_NAME + "B2 " + key,
      shortName: "ZZ gọn",
      sortOrder: String(sortOrder),
      managerIds: [],
    }),
  );
  if (!r.ok) throw new Error(r.message);
  bank[key] = r.id;
};
const addCode = async (
  key: string,
  bankKey: string,
  schoolKey: string,
  quota: number,
  priority = 0,
) => {
  const r = await createCode(
    manager,
    CodeForm.parse({
      bankId: bank[bankKey],
      guideId: await firstGuideId(bank[bankKey]),
      displayName: TEST_NAME + "B2 " + key,
      code: key,
      qrKey: TEST_QR_KEY,
      openUrl: TEST_OPEN_URL,
      monthlyQuota: String(quota),
      priority: String(priority),
      schoolIds: [school[schoolKey]],
    }),
  );
  if (!r.ok) throw new Error(r.message);
  code[key] = r.id;
};

async function student(schoolKey: string): Promise<Customer> {
  phoneSeq += 1;
  const r = await createCustomer(
    CustomerForm.parse({
      schoolId: school[schoolKey],
      fullName: "Học Sinh",
      className: "10A1",
      phone: `0910000${phoneSeq}`,
      dob: "2000-01-01",
      consent: true,
    }),
    null,
  );
  if (!r.ok) throw new Error(r.message);
  const [row] = await db.select().from(customers).where(eq(customers.id, r.id));
  return row;
}

const rowsOf = (customerId: string) =>
  db
    .select()
    .from(customerBanks)
    .where(eq(customerBanks.customerId, customerId))
    .orderBy(customerBanks.slot);
const statusOf = async (customerId: string) =>
  (await db.select({ s: customers.status }).from(customers).where(eq(customers.id, customerId)))[0]
    .s;

beforeAll(async () => {
  await cleanTestUsers();
  manager = await makeActor("b2_manager", "manager");
  for (const k of ["S", "RACE", "GONE", "MONTH", "COVER", "R1", "R2", "R3"]) await addSchool(k);
  for (const [i, k] of ["A", "B", "C", "D", "E", "G", "H", "P", "Q", "X", "Y"].entries())
    await addBank(k, i + 1);
  await addCode("A-LOW", "A", "S", 10, 1);
  await addCode("A-HIGH", "A", "S", 10, 5);
  await addCode("B-1", "B", "S", 10);
  await addCode("C-1", "C", "S", 10);
  await addCode("D-FULL", "D", "S", 1);
  const holder = await student("S");
  await db.insert(customerBanks).values({
    customerId: holder.id,
    bankId: bank.D,
    slot: 1,
    referralCodeId: code["D-FULL"],
    referralCode: "D-FULL",
    guideId: await firstGuideId(bank.D),
    yearMonth: MONTH,
  });
  await addCode("E-RACE", "E", "RACE", 3);
  await addCode("G-GONE", "G", "GONE", 1);
  await addCode("H-MONTH", "H", "MONTH", 1);
  await addCode("P-1", "P", "COVER", 10);
  await addCode("Q-1", "Q", "COVER", 10);
  for (const k of ["X", "Y"]) {
    const r = await createCode(
      manager,
      CodeForm.parse({
        bankId: bank[k],
        guideId: await firstGuideId(bank[k]),
        displayName: TEST_NAME + "B2 " + k + "-SHARED",
        code: k + "-SHARED",
        qrKey: TEST_QR_KEY,
        openUrl: TEST_OPEN_URL,
        monthlyQuota: "3",
        priority: "0",
        schoolIds: [school.R1, school.R2, school.R3],
      }),
    );
    if (!r.ok) throw new Error(r.message);
    code[k + "-SHARED"] = r.id;
  }
});
afterAll(cleanTestUsers);

describe("B2 danh sách đủ điều kiện", () => {
  test("loại ngân hàng mã hết lượt", async () => {
    const c = await student("S");
    expect((await studentState(c, MONTH)).eligibleBanks.map((b) => b.id)).toEqual([
      bank.A,
      bank.B,
      bank.C,
    ]);
  });

  test("mỗi ngân hàng kèm link logo ký từ khoá logo ở bảng banks, chưa có logo thì null", async () => {
    const key = "logos/2026-11-09/3f2b9c1e-8a4d-4f6b-9c2e-1a2b3c4d5e6f.webp";
    await db.update(banks).set({ logoKey: key }).where(eq(banks.id, bank.B));
    const c = await student("S");
    expect(
      (await studentState(c, MONTH, fakeStore().store)).eligibleBanks.map((b) => b.logoUrl),
    ).toEqual([null, `https://s3.test/${key}?get`, null]);
  });

  test("mọi ngân hàng của trường bị tắt sau khi khai thì hồ sơ vẫn là new, danh sách rỗng", async () => {
    const c = await student("COVER");
    await setBankActive(manager, bank.P, false);
    await setBankActive(manager, bank.Q, false);
    const state = await studentState(c, MONTH);
    expect([state.customer.status, state.eligibleBanks]).toEqual(["new", []]);
    expect(await statusOf(c.id)).toBe("new");
    await setBankActive(manager, bank.P, true);
    await setBankActive(manager, bank.Q, true);
  });
});

describe("B2 giữ chỗ", () => {
  test("chọn từ 1 tới hết ngân hàng còn lượt; rỗng hay trùng thì từ chối (chủ dự án chốt 2026-11-17)", async () => {
    const c = await student("S");
    expect(await reserveBanks(c, [], MONTH)).toMatchObject({
      ok: false,
      field: "bankIds",
      message: "Chọn ngân hàng.",
    });
    expect(await reserveBanks(c, [bank.A, bank.A], MONTH)).toMatchObject({
      ok: false,
      field: "bankIds",
      message: "Ngân hàng bị trùng.",
    });
    expect(await rowsOf(c.id)).toEqual([]);
    expect(await reserveBanks(c, [bank.A, bank.B, bank.C], MONTH)).toEqual({ ok: true });
    expect((await rowsOf(c.id)).map((r) => r.slot)).toEqual([1, 2, 3]);
    const one = await student("S");
    expect(await reserveBanks(one, [bank.B], MONTH)).toEqual({ ok: true });
    expect((await rowsOf(one.id)).map((r) => r.slot)).toEqual([1]);
  });

  test("chọn trước là vị trí 1; mã ưu tiên cao nhất; chép mã; tạo dòng tháng; học sinh sang banks_selected", async () => {
    const c = await student("S");
    expect(await reserveBanks(c, [bank.C, bank.A], MONTH)).toEqual({ ok: true });
    const rows = await rowsOf(c.id);
    expect(
      rows.map((r) => [r.slot, r.bankId, r.referralCodeId, r.referralCode, r.yearMonth, r.status]),
    ).toEqual([
      [1, bank.C, code["C-1"], "C-1", MONTH, "selected"],
      [2, bank.A, code["A-HIGH"], "A-HIGH", MONTH, "selected"],
    ]);
    const [month] = await db
      .select()
      .from(referralCodeMonths)
      .where(
        and(
          eq(referralCodeMonths.referralCodeId, code["A-HIGH"]),
          eq(referralCodeMonths.yearMonth, MONTH),
        ),
      );
    expect(month.quota).toBe(10);
    expect(await statusOf(c.id)).toBe("banks_selected");
    expect(await reserveBanks(c, [bank.B, bank.A], MONTH)).toMatchObject({
      ok: false,
      status: 409,
    });
  });

  test("chép Mã DAO SALE lúc chia mã; sửa số ở mã thì học sinh đã nhận mã vẫn thấy số cũ", async () => {
    const setDao = (daoSale: string | null) =>
      db.update(referralCodes).set({ daoSale }).where(eq(referralCodes.id, code["C-1"]));
    await setDao("12345");
    const c = await student("S");
    expect(await reserveBanks(c, [bank.C, bank.B], MONTH)).toEqual({ ok: true });
    await setDao("12346");
    const { banks: mine } = await studentState(c, MONTH, fakeStore().store);
    expect(mine.map((b) => [b.bankCode, b.daoSale, b.referralCode])).toEqual([
      ["ZZB2C", "12345", "C-1"],
      ["ZZB2B", "", "B-1"],
    ]);
    await setDao(null);
  });

  test("mọi ngân hàng của trường đã có dòng trong hồ sơ thì không còn ngân hàng để mở thêm", async () => {
    const c = await student("COVER");
    expect(await reserveBanks(c, [bank.P, bank.Q], MONTH)).toEqual({ ok: true });
    await db
      .update(customerBanks)
      .set({ status: "pending" })
      .where(eq(customerBanks.customerId, c.id));
    expect(await reserveBanks(c, [bank.P], MONTH)).toEqual({
      ok: false,
      status: 409,
      message: "Không còn ngân hàng nào để mở thêm.",
    });
  });

  test("mã hết lượt thì không giữ được", async () => {
    const c = await student("S");
    expect(await reserveBanks(c, [bank.A, bank.D], MONTH)).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(await rowsOf(c.id)).toEqual([]);
  });

  test("còn 1 thì chọn đúng 1, vị trí 1", async () => {
    const c = await student("COVER");
    await setBankActive(manager, bank.Q, false);
    expect(await reserveBanks(c, [bank.P, bank.Q], MONTH)).toMatchObject({ ok: false });
    expect(await reserveBanks(c, [bank.P], MONTH)).toEqual({ ok: true });
    await setBankActive(manager, bank.Q, true);
    expect((await rowsOf(c.id)).map((r) => [r.slot, r.bankId])).toEqual([[1, bank.P]]);
  });

  test("mã hết lượt sau khi khai thì hồ sơ vẫn là new, lúc mở web hoặc lúc bấm Tiếp tục", async () => {
    const [waiting, pressing] = [await student("GONE"), await student("GONE")];
    expect(await reserveBanks(await student("GONE"), [bank.G], MONTH)).toEqual({ ok: true });
    expect(await reserveBanks(pressing, [bank.G], MONTH)).toMatchObject({ ok: false, status: 409 });
    expect(await statusOf(pressing.id)).toBe("new");
    const state = await studentState(waiting, MONTH);
    expect([state.customer.status, state.eligibleBanks]).toEqual(["new", []]);
    expect(await statusOf(waiting.id)).toBe("new");
  });

  test("nhiều học sinh giữ chỗ cùng lúc không vượt quota", async () => {
    const list = await Promise.all(Array.from({ length: 6 }, () => student("RACE")));
    const results = await Promise.all(list.map((c) => reserveBanks(c, [bank.E], MONTH)));
    expect(results.filter((r) => r.ok).length).toBe(3);
    expect(
      (
        await db
          .select()
          .from(customerBanks)
          .where(eq(customerBanks.referralCodeId, code["E-RACE"]))
      ).length,
    ).toBe(3);
  });

  test("giữ chỗ song song ở 3 trường dùng chung mã của 2 ngân hàng: không vượt quota, không deadlock", async () => {
    const list = await Promise.all(
      ["R1", "R2", "R3"].flatMap((k) => Array.from({ length: 4 }, () => student(k))),
    );
    const results = await Promise.all(
      list.map((c, i) => reserveBanks(c, i % 2 ? [bank.X, bank.Y] : [bank.Y, bank.X], MONTH)),
    );
    expect(results.filter((r) => r.ok).length).toBe(3);
    expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.status === 409)).toBe(true);
    for (const k of ["X-SHARED", "Y-SHARED"])
      expect(
        (await db.select().from(customerBanks).where(eq(customerBanks.referralCodeId, code[k])))
          .length,
      ).toBe(3);
  });

  test("giữ chỗ tháng 10, đánh dấu ở tháng 11 vẫn tính lượt tháng 10", async () => {
    const oct = await student("MONTH");
    expect(await reserveBanks(oct, [bank.H], "2026-10")).toEqual({ ok: true });
    await db
      .update(customerBanks)
      .set({ status: "passed" })
      .where(eq(customerBanks.customerId, oct.id));
    expect((await rowsOf(oct.id))[0].yearMonth).toBe("2026-10");
    expect(await reserveBanks(await student("MONTH"), [bank.H], "2026-10")).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(await reserveBanks(await student("MONTH"), [bank.H], "2026-11")).toEqual({ ok: true });
  });

  test("tháng sai dạng thì không ghi", async () => {
    const c = await student("S");
    await expect(reserveBanks(c, [bank.A, bank.B], "2026-13")).rejects.toThrow();
  });
});
