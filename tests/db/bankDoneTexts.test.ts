import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import { TEST_NAME, cleanTestUsers, fakeStore, makeActor } from "./helpers";
import { db } from "../../src/server/db/client";
import { auditLog, bankDoneTexts, customers, schools } from "../../src/server/db/schema";
import {
  bankDoneTextOptions,
  createBankDoneText,
  listBankDoneTexts,
  seedBankDoneTexts,
  updateBankDoneText,
} from "../../src/server/bankDoneTexts";
import { studentState } from "../../src/server/customers";
import {
  BankDoneTextForm,
  DEFAULT_BANK_DONE_TEXT,
  STUDY_FUND_TEXT_ID,
  UNION_FUND_TEXT_ID,
} from "../../src/lib/bankDoneTextForm";
import type { SessionUser } from "../../src/lib/types";

const UNKNOWN = "00000000-0000-4000-8000-000000000000";
const sentences = (tag: string) => ({
  invite: `Câu mời ${tag}`,
  giftLine: `Dòng quà ${tag}`,
  thanks: `Câu cảm ơn ${tag}`,
  rewardLine: `Dòng phần thưởng ${tag}`,
});
const form = (name: string, tag = name) =>
  BankDoneTextForm.parse({ name: TEST_NAME + name, ...sentences(tag) });

let admin: SessionUser;
let staff: SessionUser;
beforeAll(async () => {
  await cleanTestUsers();
  admin = await makeActor("text_admin", "admin");
  staff = await makeActor("text_staff", "staff", ["schools"]);
  await seedBankDoneTexts();
});
afterAll(cleanTestUsers);

const add = async (name: string) => {
  const r = await createBankDoneText(admin, form(name));
  if (!r.ok) throw new Error(r.message);
  return r.id;
};

describe("bộ câu", () => {
  test("tạo bộ câu: danh sách có đủ tên và 4 câu, ô chọn của hộp trường có tên", async () => {
    const id = await add("Tạo");
    expect((await listBankDoneTexts()).find((x) => x.id === id)).toEqual({
      id,
      name: TEST_NAME + "Tạo",
      ...sentences("Tạo"),
    });
    expect(await bankDoneTextOptions()).toContainEqual({ id, name: TEST_NAME + "Tạo" });
  });

  test("danh sách xếp theo lúc tạo, bộ tạo trước đứng trước", async () => {
    const first = await add("Thứ tự 1");
    const second = await add("Thứ tự 2");
    const ids = (await listBankDoneTexts()).map((x) => x.id);
    expect(ids.indexOf(first)).toBeLessThan(ids.indexOf(second));
    expect(ids.indexOf(STUDY_FUND_TEXT_ID)).toBeLessThan(ids.indexOf(UNION_FUND_TEXT_ID));
  });

  test("tên trùng, chỉ khác chữ hoa chữ thường, bị từ chối ở ô Tên bộ câu", async () => {
    await add("Trùng tên");
    const r = await createBankDoneText(admin, form("TRÙNG TÊN"));
    expect(r).toEqual({ ok: false, message: "Tên bộ câu đã có.", field: "name", status: 409 });
  });

  test("sửa bộ câu: lưu đủ 5 ô, giữ tên cũ không báo trùng, ghi audit_log", async () => {
    const id = await add("Sửa");
    expect(await updateBankDoneText(admin, id, form("Sửa", "mới"))).toEqual({ ok: true });
    expect(await updateBankDoneText(admin, id, form("Đã sửa", "mới hơn"))).toEqual({ ok: true });
    expect((await listBankDoneTexts()).find((x) => x.id === id)).toEqual({
      id,
      name: TEST_NAME + "Đã sửa",
      ...sentences("mới hơn"),
    });
    const actions = (
      await db
        .select({ a: auditLog.action })
        .from(auditLog)
        .where(and(eq(auditLog.userId, admin.id), eq(auditLog.targetId, id)))
    ).map((x) => x.a);
    expect(actions.sort()).toEqual([
      "create_bank_done_text",
      "update_bank_done_text",
      "update_bank_done_text",
    ]);
  });

  test("sửa sang tên của bộ khác bị từ chối, bộ câu không có trả 404", async () => {
    await add("Tên đã có");
    const id = await add("Tên khác");
    expect(await updateBankDoneText(admin, id, form("Tên đã có"))).toMatchObject({
      ok: false,
      field: "name",
      status: 409,
    });
    expect(await updateBankDoneText(admin, UNKNOWN, form("Không có"))).toMatchObject({
      ok: false,
      status: 404,
    });
  });

  test("tài khoản không phải Quản trị không tạo, không sửa được bộ câu", async () => {
    const id = await add("Quyền");
    expect(await createBankDoneText(staff, form("Nhân viên tạo"))).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(await updateBankDoneText(staff, id, form("Nhân viên sửa"))).toMatchObject({
      ok: false,
      status: 403,
    });
    expect((await listBankDoneTexts()).find((x) => x.id === id)?.name).toBe(TEST_NAME + "Quyền");
  });
});

const schoolWith = async (name: string, bankDoneTextId: string | null) => {
  const [row] = await db
    .insert(schools)
    .values({
      name: TEST_NAME + name,
      wardCode: "25585",
      contactName: "A",
      contactPhone: "0903111222",
      bankDoneTextId,
    })
    .returning({ id: schools.id });
  return row.id;
};
const textOf = async (schoolId: string) =>
  (await db.select().from(schools).where(eq(schools.id, schoolId)))[0].bankDoneTextId;

// Deploy chạy script mỗi lượt (deploy/deploy.sh).
describe("script tạo sẵn bộ câu", () => {
  test("có 2 bộ câu mang id cố định; chạy lại không thêm bộ", async () => {
    await seedBankDoneTexts();
    const rows = await db
      .select({ id: bankDoneTexts.id })
      .from(bankDoneTexts)
      .where(inArray(bankDoneTexts.id, [STUDY_FUND_TEXT_ID, UNION_FUND_TEXT_ID]));
    expect(rows.length).toBe(2);
  });

  test("trường chưa có bộ câu nhận bộ Quỹ khuyến học, trường đã chọn bộ khác giữ nguyên", async () => {
    const empty = await schoolWith("Chưa có bộ câu", null);
    const union = await schoolWith("Đã chọn Đoàn", UNION_FUND_TEXT_ID);
    await seedBankDoneTexts();
    expect(await textOf(empty)).toBe(STUDY_FUND_TEXT_ID);
    expect(await textOf(union)).toBe(UNION_FUND_TEXT_ID);
  });

  test("chạy lại không ghi đè câu Quản trị đã sửa", async () => {
    const [before] = await db
      .select({ thanks: bankDoneTexts.thanks })
      .from(bankDoneTexts)
      .where(eq(bankDoneTexts.id, UNION_FUND_TEXT_ID));
    const read = async () =>
      (await listBankDoneTexts()).find((x) => x.id === UNION_FUND_TEXT_ID)?.thanks;
    // Bộ câu thật của DB local: trả lại câu cũ dù test fail.
    try {
      await db
        .update(bankDoneTexts)
        .set({ thanks: "Câu Quản trị đã sửa" })
        .where(eq(bankDoneTexts.id, UNION_FUND_TEXT_ID));
      await seedBankDoneTexts();
      expect(await read()).toBe("Câu Quản trị đã sửa");
    } finally {
      await db
        .update(bankDoneTexts)
        .set({ thanks: before.thanks })
        .where(eq(bankDoneTexts.id, UNION_FUND_TEXT_ID));
    }
  });
});

describe("web học sinh", () => {
  const stateOf = async (schoolId: string, phone: string) => {
    const [row] = await db
      .insert(customers)
      .values({
        schoolId,
        fullName: "A",
        nameSearch: "a",
        className: "11A1",
        phone,
        tokenHash: "zz-test-text-" + schoolId,
      })
      .returning();
    return studentState(row, undefined, fakeStore().store);
  };

  test("hồ sơ nhận 4 câu của bộ câu mà trường đã chọn; sửa bộ câu thì hồ sơ nhận câu mới", async () => {
    const id = await add("Của trường");
    const schoolId = await schoolWith("THPT có bộ câu", id);
    const state = await stateOf(schoolId, "0900000011");
    expect(state.bankDoneText).toEqual(sentences("Của trường"));
    expect(state.school).toEqual({
      id: schoolId,
      name: TEST_NAME + "THPT có bộ câu",
      active: true,
    });
    await updateBankDoneText(admin, id, form("Của trường", "đã đổi"));
    const [row] = await db.select().from(customers).where(eq(customers.schoolId, schoolId));
    expect((await studentState(row, undefined, fakeStore().store)).bankDoneText).toEqual(
      sentences("đã đổi"),
    );
  });

  test("trường chưa chọn bộ câu: hồ sơ nhận 4 câu Quỹ khuyến học", async () => {
    const schoolId = await schoolWith("THPT chưa chọn", null);
    expect((await stateOf(schoolId, "0900000012")).bankDoneText).toEqual(DEFAULT_BANK_DONE_TEXT);
  });
});
