import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import {
  TEST_NAME,
  cleanTestUsers,
  firstGuideId,
  makeActor,
  TEST_OPEN_URL,
  TEST_QR_KEY,
} from "./helpers";
import { db } from "../../src/server/db/client";
import { customerBanks, customers } from "../../src/server/db/schema";
import { createBank, setBankActive } from "../../src/server/banks";
import { createSchool, setSchoolActive } from "../../src/server/schools";
import { createCode, setCodeActive } from "../../src/server/referralCodes";
import { createCustomer, customerFromRequest, openBanksAtSchool } from "../../src/server/customers";
import { BankForm } from "../../src/lib/bankForm";
import { CodeForm } from "../../src/lib/codeForm";
import { CONSENT_VERSION } from "../../src/lib/consent";
import { CustomerForm } from "../../src/lib/customerForm";
import { STUDY_FUND_TEXT_ID } from "../../src/lib/bankDoneTextForm";
import { SchoolForm } from "../../src/lib/schoolForm";
import { currentYearMonth } from "../../src/lib/month";
import type { SessionUser } from "../../src/lib/types";

const MONTH = currentYearMonth();
let manager: SessionUser;
let schoolId: string;
let emptySchoolId: string;
const bank: Record<string, string> = {};

const school = async (name: string) => {
  const r = await createSchool(
    manager,
    SchoolForm.parse({
      name: TEST_NAME + name,
      provinceCode: "80",
      wardCode: "25585",
      contactName: "A",
      contactPhone: "0903111222",
      insuredGroup: "0407",
      bankDoneTextId: STUDY_FUND_TEXT_ID,
    }),
  );
  if (!r.ok) throw new Error(r.message);
  return r.id;
};
const addBank = async (key: string, sortOrder: number) => {
  const r = await createBank(
    manager,
    BankForm.parse({
      code: "ZZB1" + key,
      name: TEST_NAME + "B1 " + key,
      shortName: "ZZ gọn",
      sortOrder: String(sortOrder),
      managerIds: [],
    }),
  );
  if (!r.ok) throw new Error(r.message);
  bank[key] = r.id;
};
const addCode = async (bankKey: string, name: string, schoolIds: string[], quota = 10) => {
  const r = await createCode(
    manager,
    CodeForm.parse({
      bankId: bank[bankKey],
      guideId: await firstGuideId(bank[bankKey]),
      displayName: TEST_NAME + name,
      code: name,
      qrKey: TEST_QR_KEY,
      openUrl: TEST_OPEN_URL,
      monthlyQuota: String(quota),
      priority: "0",
      schoolIds,
    }),
  );
  if (!r.ok) throw new Error(r.message);
  return r.id;
};

const form = (extra: Record<string, unknown> = {}) => ({
  schoolId,
  fullName: "  Trần   Minh Anh ",
  className: " Ấp  Phú Hoà ",
  phone: "0987654321",
  dob: "2000-01-01",
  consent: true,
  ...extra,
});

beforeAll(async () => {
  await cleanTestUsers();
  manager = await makeActor("b1_manager", "manager");
  schoolId = await school("THPT B1");
  emptySchoolId = await school("THPT B1 trống");
  await addBank("MB", 1);
  await addBank("VPB", 2);
  await addBank("OFF", 3);
  await addBank("STOP", 4);
  await addBank("FAR", 5);
  await addCode("MB", "B1-MB", [schoolId]);
  await addCode("VPB", "B1-VPB", [schoolId]);
  await addCode("OFF", "B1-OFF", [schoolId]);
  await setBankActive(manager, bank.OFF, false);
  await setCodeActive(manager, await addCode("STOP", "B1-STOP", [schoolId]), false);
  await addCode("FAR", "B1-FAR", [await school("THPT B1 xa")]);
  await addBank("FULL", 6);
  const full = await addCode("FULL", "B1-FULL", [schoolId], 1);
  const [holder] = await db
    .insert(customers)
    .values({
      schoolId,
      fullName: "HS",
      nameSearch: "hs",
      className: "10A1",
      phone: "0910000101",
      tokenHash: "zz-b1-full",
    })
    .returning({ id: customers.id });
  await db.insert(customerBanks).values({
    customerId: holder.id,
    bankId: bank.FULL,
    slot: 1,
    referralCodeId: full,
    referralCode: "B1-FULL",
    guideId: await firstGuideId(bank.FULL),
    yearMonth: MONTH,
  });
});
afterAll(cleanTestUsers);

describe("ngân hàng mở ở trường", () => {
  test("chỉ ngân hàng đang mở có mã đang dùng còn lượt gắn cho trường, xếp theo thứ tự", async () => {
    expect((await openBanksAtSchool(schoolId, MONTH)).map((b) => b.id)).toEqual([
      bank.MB,
      bank.VPB,
    ]);
    expect(await openBanksAtSchool(emptySchoolId, MONTH)).toEqual([]);
  });
});

describe("B1 khai thông tin", () => {
  test("dữ liệu sai bị từ chối", () => {
    const fails = (extra: Record<string, unknown>) =>
      CustomerForm.safeParse(form(extra)).success === false;
    expect(fails({ fullName: " " })).toBe(true);
    expect(fails({ className: "A".repeat(31) })).toBe(true);
    expect(fails({ phone: "09876543210" })).toBe(true);
    expect(fails({ schoolId: "abc" })).toBe(true);
  });

  test("ngày sinh lưu vào hồ sơ; dưới 18 tuổi lưu SĐT phụ huynh, đủ 18 tuổi để trống", async () => {
    const minor = await createCustomer(
      CustomerForm.parse(
        form({ phone: "0987654330", dob: "2015-03-04", parentPhone: "0912 345 678" }),
      ),
      null,
    );
    const adult = await createCustomer(
      CustomerForm.parse(
        form({ phone: "0987654331", dob: "2000-01-01", parentPhone: "0912345678" }),
      ),
      null,
    );
    if (!minor.ok || !adult.ok) throw new Error("Không tạo được hồ sơ");
    const read = async (id: string) =>
      (
        await db
          .select({
            dob: customers.dob,
            phone: customers.phone,
            parentPhone: customers.parentPhone,
          })
          .from(customers)
          .where(eq(customers.id, id))
      )[0];
    expect(await read(minor.id)).toEqual({
      dob: "2015-03-04",
      phone: "0987654330",
      parentPhone: "0912345678",
    });
    expect(await read(adult.id)).toEqual({
      dob: "2000-01-01",
      phone: "0987654331",
      parentPhone: null,
    });
  });

  test("lưu hồ sơ: đơn vị giữ đúng chữ, họ tên và đơn vị gọn khoảng trắng, name_search bỏ dấu, IP", async () => {
    const r = await createCustomer(CustomerForm.parse(form()), "203.0.113.7");
    if (!r.ok) throw new Error(r.message);
    const [row] = await db.select().from(customers).where(eq(customers.id, r.id));
    expect(row).toMatchObject({
      fullName: "Trần Minh Anh",
      className: "Ấp Phú Hoà",
      nameSearch: "tran minh anh",
      phone: "0987654321",
      status: "new",
      createdIp: "203.0.113.7",
    });
    expect(row.consentVersion).toBe(CONSENT_VERSION);
    expect(row.consentAt).toBeInstanceOf(Date);
    const found = await customerFromRequest(
      new Request("http://bank.localhost", { headers: { Authorization: `Bearer ${r.token}` } }),
    );
    expect(found?.id).toBe(r.id);
  });

  test("form cũ còn gửi existingBankIds: máy chủ bỏ qua, hồ sơ vẫn là new", async () => {
    const parsed = CustomerForm.parse(
      form({ phone: "0987654322", existingBankIds: [bank.MB, bank.VPB, bank.FULL] }),
    );
    expect(parsed).not.toHaveProperty("existingBankIds");
    const r = await createCustomer(parsed, null);
    if (!r.ok) throw new Error(r.message);
    const [row] = await db
      .select({ status: customers.status })
      .from(customers)
      .where(eq(customers.id, r.id));
    expect(row.status).toBe("new");
  });

  test("trường không có hoặc đã đóng thì không tạo hồ sơ", async () => {
    expect(
      await createCustomer(
        CustomerForm.parse(form({ schoolId: "00000000-0000-4000-8000-000000000000" })),
        null,
      ),
    ).toMatchObject({ ok: false, status: 404 });
    const closed = await school("THPT B1 đóng");
    await setSchoolActive(manager, closed, false);
    expect(
      await createCustomer(CustomerForm.parse(form({ schoolId: closed })), null),
    ).toMatchObject({ ok: false, status: 409 });
  });
});
