import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { TEST_NAME, cleanTestUsers, makeActor } from "./helpers";
import { db } from "../../src/server/db/client";
import { auditLog, customers, schools } from "../../src/server/db/schema";
import {
  createSchool,
  listSchools,
  searchSchoolOptions,
  setSchoolActive,
  updateSchool,
} from "../../src/server/schools";
import { STUDY_FUND_TEXT_ID, UNION_FUND_TEXT_ID } from "../../src/lib/bankDoneTextForm";
import { SchoolForm } from "../../src/lib/schoolForm";
import type { SessionUser } from "../../src/lib/types";

const form = (name: string, extra: Record<string, string> = {}) =>
  SchoolForm.parse({
    name: TEST_NAME + name,
    provinceCode: "80",
    wardCode: "25585",
    contactName: "Lê Thu Hương",
    contactPhone: "0903111222",
    insuredGroup: "0407",
    bankDoneTextId: STUDY_FUND_TEXT_ID,
    ...extra,
  });

let actor: SessionUser;
beforeAll(async () => {
  await cleanTestUsers();
  actor = await makeActor("school_admin", "staff", ["schools"]);
});
afterAll(cleanTestUsers);

describe("trường", () => {
  test("tạo trường rồi tìm được theo tên trường và tên xã", async () => {
    const r = await createSchool(actor, form("THPT Nguyễn Du"));
    if (!r.ok) throw new Error(r.message);
    const byName = await listSchools({ q: TEST_NAME + "THPT Nguyễn", page: 1 });
    expect(byName.rows.map((x) => x.id)).toContain(r.id);
    const row = byName.rows.find((x) => x.id === r.id)!;
    expect(row.wardName).toBe("Xã Châu Thành");
    expect(row.provinceName).toBe("Tỉnh Tây Ninh");
    expect(row.customerCount).toBe(0);
    const byWard = await listSchools({ q: "Châu Thành", page: 1 });
    expect(byWard.total).toBeGreaterThanOrEqual(1);
  });

  test("xã không thuộc tỉnh đã chọn bị từ chối", async () => {
    const r = await createSchool(actor, form("Sai xã", { provinceCode: "01" }));
    expect(r).toMatchObject({ ok: false, field: "wardCode" });
  });

  test("sửa, đóng trường và ghi audit_log", async () => {
    const r = await createSchool(actor, form("Sửa"));
    if (!r.ok) throw new Error(r.message);
    expect((await updateSchool(actor, r.id, form("Đã sửa", { insuredGroup: "0408" }))).ok).toBe(
      true,
    );
    expect((await setSchoolActive(actor, r.id, false)).ok).toBe(true);
    const [row] = await db.select().from(schools).where(eq(schools.id, r.id));
    expect(row.name).toBe(TEST_NAME + "Đã sửa");
    expect(row.insuredGroup).toBe("0408");
    expect(row.active).toBe(false);
    const actions = (
      await db
        .select({ a: auditLog.action })
        .from(auditLog)
        .where(and(eq(auditLog.userId, actor.id), eq(auditLog.targetId, r.id)))
    ).map((x) => x.a);
    expect(actions.sort()).toEqual(["close_school", "create_school", "update_school"]);
  });

  test("trường lưu bộ câu đã chọn; sửa trường đổi được bộ câu", async () => {
    const r = await createSchool(actor, form("Bộ câu"));
    if (!r.ok) throw new Error(r.message);
    const read = async () =>
      (await listSchools({ q: TEST_NAME + "Bộ câu", page: 1 })).rows.find((x) => x.id === r.id);
    expect((await read())?.bankDoneTextId).toBe(STUDY_FUND_TEXT_ID);
    const edited = await updateSchool(
      actor,
      r.id,
      form("Bộ câu", { bankDoneTextId: UNION_FUND_TEXT_ID }),
    );
    expect(edited.ok).toBe(true);
    expect((await read())?.bankDoneTextId).toBe(UNION_FUND_TEXT_ID);
  });

  test("bộ câu không có trong danh sách bị từ chối ở ô Bộ câu, lúc tạo và lúc sửa", async () => {
    const UNKNOWN = "00000000-0000-4000-8000-000000000000";
    const fail = { ok: false, field: "bankDoneTextId", status: 400 };
    expect(
      await createSchool(actor, form("Sai bộ câu", { bankDoneTextId: UNKNOWN })),
    ).toMatchObject(fail);
    const r = await createSchool(actor, form("Sửa sai bộ câu"));
    if (!r.ok) throw new Error(r.message);
    expect(
      await updateSchool(actor, r.id, form("Sửa sai bộ câu", { bankDoneTextId: UNKNOWN })),
    ).toMatchObject(fail);
  });

  test("ô chọn trường ghi tên kèm tên xã, bỏ trường đã đóng", async () => {
    const options = await searchSchoolOptions(TEST_NAME);
    const labels = options.map((o) => o.label);
    expect(labels).toContain(`${TEST_NAME}THPT Nguyễn Du - Châu Thành`);
    expect(labels.some((l) => l.includes("Đã sửa"))).toBe(false);
  });
});

test("cột Hồ sơ và Đạt ≥ 1 đếm đúng hồ sơ của trường", async () => {
  const r = await createSchool(actor, form("Đếm hồ sơ"));
  if (!r.ok) throw new Error(r.message);
  const base = {
    schoolId: r.id,
    fullName: "A",
    nameSearch: "a",
    className: "11A1",
    phone: "0900000002",
  };
  await db.insert(customers).values([
    { ...base, tokenHash: "zz-test-1-" + r.id },
    { ...base, tokenHash: "zz-test-2-" + r.id, firstPassedAt: new Date() },
  ]);
  const row = (await listSchools({ q: TEST_NAME + "Đếm hồ sơ", page: 1 })).rows[0];
  expect(row.customerCount).toBe(2);
  expect(row.passedCount).toBe(1);
});
