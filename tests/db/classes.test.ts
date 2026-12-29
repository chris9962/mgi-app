import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, asc, eq } from "drizzle-orm";
import { TEST_NAME, cleanTestUsers, makeActor } from "./helpers";
import { db } from "../../src/server/db/client";
import { auditLog, customers, schoolClasses, vouchers } from "../../src/server/db/schema";
import { createSchool, listSchools, setSchoolActive } from "../../src/server/schools";
import {
  backfillClasses,
  createClass,
  deleteClass,
  getClass,
  listClasses,
  publicClass,
  searchClassOptions,
  setClassActive,
  updateClass,
} from "../../src/server/classes";
import {
  createCustomer,
  updateOwnCustomer,
  updateOwnDetails,
  type Customer,
} from "../../src/server/customers";
import { listCustomers, readCustomerFilters } from "../../src/server/customerList";
import { updateCustomerInfo } from "../../src/server/customerDetail";
import { ClassForm } from "../../src/lib/classForm";
import { CustomerEditForm, CustomerForm, CustomerSelfEditForm } from "../../src/lib/customerForm";
import { STUDY_FUND_TEXT_ID } from "../../src/lib/bankDoneTextForm";
import { SchoolForm } from "../../src/lib/schoolForm";
import type { SessionUser } from "../../src/lib/types";

const UNKNOWN = "00000000-0000-4000-8000-000000000000";
let admin: SessionUser;
let schoolId: string;
let otherSchoolId: string;
let seq = 100;

const school = async (name: string) => {
  const r = await createSchool(
    admin,
    SchoolForm.parse({
      name: TEST_NAME + name,
      provinceCode: "80",
      wardCode: "25585",
      contactName: "Lê Thu Hương",
      contactPhone: "0903111222",
      insuredGroup: "0407",
      bankDoneTextId: STUDY_FUND_TEXT_ID,
    }),
  );
  if (!r.ok) throw new Error(r.message);
  return r.id;
};

const addClass = async (name: string, inSchool = schoolId) => {
  const r = await createClass(admin, inSchool, ClassForm.parse({ name }));
  if (!r.ok) throw new Error(r.message);
  return r.id;
};

const student = async (extra: Record<string, unknown>) => {
  seq += 1;
  return createCustomer(
    CustomerForm.parse({
      schoolId,
      fullName: `Học Sinh Lớp ${seq}`,
      className: "",
      phone: `0920000${seq}`,
      dob: "2000-01-01",
      consent: true,
      ...extra,
    }),
    null,
  );
};

const created = async (extra: Record<string, unknown>) => {
  const r = await student(extra);
  if (!r.ok) throw new Error(r.message);
  return r.id;
};

const row = async (id: string): Promise<Customer> =>
  (await db.select().from(customers).where(eq(customers.id, id)))[0];

const classOf = async (id: string) =>
  (await db.select().from(schoolClasses).where(eq(schoolClasses.id, id)))[0];

const actionsOn = async (targetId: string) =>
  (
    await db
      .select({ a: auditLog.action })
      .from(auditLog)
      .where(and(eq(auditLog.userId, admin.id), eq(auditLog.targetId, targetId)))
  )
    .map((x) => x.a)
    .sort();

const editInput = (c: Customer, className: string) => ({
  fullName: c.fullName,
  className,
  phone: c.phone,
  dob: c.dob,
});

beforeAll(async () => {
  await cleanTestUsers();
  admin = await makeActor("class_admin", "manager", ["schools"]);
  schoolId = await school("Trường có lớp");
  otherSchoolId = await school("Trường khác");
});
afterAll(cleanTestUsers);

describe("lớp của trường", () => {
  test("thêm lớp rồi tìm được theo tên lớp; lớp nhân viên thêm có nguồn staff", async () => {
    const id = await addClass("10A1");
    const list = await listClasses({ schoolId, q: "10a1", page: 1 });
    expect(list.rows.map((r) => r.id)).toEqual([id]);
    expect(list.rows[0]).toMatchObject({
      name: "10A1",
      active: true,
      source: "staff",
      customerCount: 0,
    });
  });

  test("tên trùng trong cùng trường, khác chữ hoa thường, bị từ chối ở ô Tên lớp", async () => {
    await addClass("11B2");
    const r = await createClass(admin, schoolId, ClassForm.parse({ name: "11b2" }));
    expect(r).toMatchObject({
      ok: false,
      status: 409,
      field: "name",
      message: "Tên lớp đã có trong trường này.",
    });
  });

  test("trường khác được đặt cùng tên lớp", async () => {
    await addClass("12C3");
    expect((await createClass(admin, otherSchoolId, ClassForm.parse({ name: "12C3" }))).ok).toBe(
      true,
    );
  });

  test("trường hay lớp không có thì trả 404", async () => {
    const values = ClassForm.parse({ name: "10A1" });
    expect(await createClass(admin, UNKNOWN, values)).toMatchObject({ ok: false, status: 404 });
    expect(await getClass(UNKNOWN)).toBeNull();
    expect(await setClassActive(admin, UNKNOWN, false)).toMatchObject({ ok: false, status: 404 });
    expect(await updateClass(admin, UNKNOWN, values)).toMatchObject({ ok: false, status: 404 });
    expect(await deleteClass(admin, UNKNOWN)).toMatchObject({ ok: false, status: 404 });
  });

  test("đóng, mở lớp và ghi audit_log", async () => {
    const id = await addClass("9A9");
    expect((await setClassActive(admin, id, false)).ok).toBe(true);
    expect((await getClass(id))?.active).toBe(false);
    expect((await setClassActive(admin, id, true)).ok).toBe(true);
    expect(await actionsOn(id)).toEqual(["close_class", "create_class", "open_class"]);
  });

  test("cột Hồ sơ, Đạt ≥ 1 của lớp và cột Lớp của trường đếm đúng", async () => {
    const s = await school("Trường đếm lớp");
    const a = await addClass("6A1", s);
    await addClass("6A2", s);
    const closed = await addClass("6A3", s);
    await setClassActive(admin, closed, false);
    const base = { schoolId: s, classId: a, fullName: "A", nameSearch: "a", className: "6A1" };
    await db.insert(customers).values([
      { ...base, phone: "0900000011" },
      { ...base, phone: "0900000012", firstPassedAt: new Date() },
      { schoolId: s, fullName: "B", nameSearch: "b", className: "", phone: "0900000013" },
    ]);
    const list = await listClasses({ schoolId: s, q: "", page: 1 });
    expect(list.rows.find((r) => r.id === a)).toMatchObject({ customerCount: 2, passedCount: 1 });
    const schoolRow = (await listSchools({ q: TEST_NAME + "Trường đếm lớp", page: 1 })).rows[0];
    expect(schoolRow.classCount).toBe(3);
  });

  test("web học sinh đọc lớp kèm trường; lớp không có thì null", async () => {
    const id = await addClass("7A1");
    expect(await publicClass(id)).toEqual({
      id: schoolId,
      name: TEST_NAME + "Trường có lớp",
      active: true,
      schoolClass: { id, name: "7A1", active: true },
    });
    expect(await publicClass(UNKNOWN)).toBeNull();
  });
});

describe("nguồn, bộ lọc Nguồn và dòng Không có", () => {
  test("lọc theo nguồn; dòng Không có đếm hồ sơ không thuộc lớp nào của trường", async () => {
    const s = await school("Trường lọc nguồn");
    const staffClass = await addClass("3A1", s);
    const typed = await created({ schoolId: s, className: "Ấp 3" });
    await created({ schoolId: s, className: "" });
    const passed = await created({ schoolId: s, className: "" });
    await db.update(customers).set({ firstPassedAt: new Date() }).where(eq(customers.id, passed));
    const fromProfile = (await row(typed)).classId!;
    const all = await listClasses({ schoolId: s, q: "", page: 1 });
    expect(all.rows.map((r) => `${r.id} ${r.source}`).sort()).toEqual(
      [`${staffClass} staff`, `${fromProfile} profile`].sort(),
    );
    expect(all.unassigned).toEqual({ customerCount: 2, passedCount: 1 });
    const staffOnly = await listClasses({ schoolId: s, q: "", page: 1, source: "staff" });
    expect(staffOnly.rows.map((r) => r.id)).toEqual([staffClass]);
    const profileOnly = await listClasses({ schoolId: s, q: "", page: 1, source: "profile" });
    expect(profileOnly.rows.map((r) => r.id)).toEqual([fromProfile]);
  });
});

describe("sửa tên, xoá lớp", () => {
  test("lớp không có hồ sơ thì sửa tên được, ghi audit_log", async () => {
    const id = await addClass("2A1");
    expect(await updateClass(admin, id, ClassForm.parse({ name: "2A9" }))).toEqual({ ok: true });
    expect((await getClass(id))?.name).toBe("2A9");
    expect(await actionsOn(id)).toEqual(["create_class", "update_class"]);
  });

  test("sửa tên trùng lớp khác của trường thì báo ở ô Tên lớp; đổi chữ hoa thường của chính nó được", async () => {
    await addClass("2B1");
    const id = await addClass("2B2");
    expect(await updateClass(admin, id, ClassForm.parse({ name: "2b1" }))).toMatchObject({
      ok: false,
      status: 409,
      field: "name",
    });
    expect(await updateClass(admin, id, ClassForm.parse({ name: "2b2" }))).toEqual({ ok: true });
  });

  test("lớp có hồ sơ thì không sửa tên, không xoá được", async () => {
    const id = await addClass("2C1");
    await created({ classId: id });
    expect(await updateClass(admin, id, ClassForm.parse({ name: "2C9" }))).toMatchObject({
      ok: false,
      status: 409,
      message: "Lớp đã có hồ sơ, không sửa được tên.",
    });
    expect(await deleteClass(admin, id)).toMatchObject({
      ok: false,
      status: 409,
      message: "Lớp đã có hồ sơ, không xoá được.",
    });
    expect((await getClass(id))?.name).toBe("2C1");
  });

  test("xoá lớp không có hồ sơ, cả lớp nguồn Hồ sơ; nhật ký ghi tên lớp và nguồn", async () => {
    const id = await addClass("2D1");
    expect(await deleteClass(admin, id)).toEqual({ ok: true });
    expect(await getClass(id)).toBeNull();
    const [entry] = await db
      .select({ detail: auditLog.detail })
      .from(auditLog)
      .where(and(eq(auditLog.action, "delete_class"), eq(auditLog.targetId, id)));
    expect(entry.detail).toEqual({ schoolId, name: "2D1", source: "staff" });

    const c = await created({ className: "2D2" });
    const auto = (await row(c)).classId!;
    const left = CustomerEditForm.parse(editInput(await row(c), ""));
    expect(await updateCustomerInfo(admin, c, left, null)).toEqual({ ok: true });
    expect(await deleteClass(admin, auto)).toEqual({ ok: true });
  });

  test("xoá lớp đúng lúc học sinh tạo hồ sơ vào lớp: hồ sơ không trỏ tới lớp đã xoá", async () => {
    const id = await addClass("2E1");
    const [made, removed] = await Promise.all([student({ classId: id }), deleteClass(admin, id)]);
    if (removed.ok) {
      expect(made).toMatchObject({ ok: false, status: 404 });
    } else {
      expect(removed).toMatchObject({ status: 409 });
      if (!made.ok) throw new Error(made.message);
      expect((await row(made.id)).classId).toBe(id);
    }
  });
});

describe("hồ sơ tạo từ QR lớp", () => {
  test("Đơn vị là tên lớp, không đọc chữ máy gửi lên", async () => {
    const classId = await addClass("8A1");
    const id = await created({ classId, className: "chữ gõ tay" });
    expect(await row(id)).toMatchObject({ classId, className: "8A1" });
  });

  test("lớp của trường khác bị từ chối", async () => {
    const classId = await addClass("8A3", otherSchoolId);
    expect(await student({ classId })).toMatchObject({ ok: false, field: "classId" });
  });

  test("lớp đã đóng báo Lớp đã đóng; trường đã đóng xét trước", async () => {
    const classId = await addClass("8A4");
    await setClassActive(admin, classId, false);
    expect(await student({ classId })).toMatchObject({
      ok: false,
      status: 409,
      message: "Lớp đã đóng.",
    });
    const s = await school("Trường đóng có lớp");
    const inClosed = await addClass("8A5", s);
    await setSchoolActive(admin, s, false);
    expect(await student({ schoolId: s, classId: inClosed })).toMatchObject({
      ok: false,
      message: "Trường đã đóng.",
    });
  });
});

describe("hồ sơ quét QR trường: Đơn vị tìm hoặc tạo lớp", () => {
  test("gõ tên lớp đã có, khác chữ hoa thường và khoảng trắng: hồ sơ vào lớp đó, Đơn vị ghi tên lớp", async () => {
    const classId = await addClass("1A1");
    const id = await created({ className: "  1a1 " });
    expect(await row(id)).toMatchObject({ classId, className: "1A1" });
  });

  test("gõ tên chưa có: máy chủ tạo lớp nguồn profile; hồ sơ sau gõ cùng tên vào lớp đó", async () => {
    const first = await created({ className: "Ấp  Tân  Hoà" });
    const classId = (await row(first)).classId!;
    expect(await classOf(classId)).toMatchObject({
      schoolId,
      name: "Ấp Tân Hoà",
      source: "profile",
      active: true,
      createdBy: null,
    });
    const second = await created({ className: "ấp tân hoà" });
    expect(await row(second)).toMatchObject({ classId, className: "Ấp Tân Hoà" });
  });

  test("hai học sinh gõ cùng tên mới cùng lúc: ra một lớp", async () => {
    const [a, b] = await Promise.all([
      student({ className: "1B Cùng Lúc" }),
      student({ className: "1b cùng lúc" }),
    ]);
    if (!a.ok || !b.ok) throw new Error("tạo hồ sơ lỗi");
    expect((await row(a.id)).classId).toBe((await row(b.id)).classId);
  });

  test("để trống Đơn vị: hồ sơ không thuộc lớp nào", async () => {
    const id = await created({ className: "" });
    expect(await row(id)).toMatchObject({ classId: null, className: "" });
  });

  test("gõ tên lớp đã đóng: ô Đơn vị báo Lớp đã đóng", async () => {
    const classId = await addClass("1C1");
    await setClassActive(admin, classId, false);
    expect(await student({ className: "1c1" })).toMatchObject({
      ok: false,
      status: 409,
      field: "className",
      message: "Lớp đã đóng.",
    });
  });
});

describe("sửa Đơn vị: mọi hồ sơ, cả hồ sơ quét QR lớp", () => {
  test("học sinh sửa bước 1: Đơn vị mới chuyển hồ sơ sang lớp mới", async () => {
    const classId = await addClass("8A6");
    const id = await created({ classId });
    const self = CustomerSelfEditForm.parse(editInput(await row(id), "8A6 Mới"));
    expect(await updateOwnCustomer(await row(id), self)).toEqual({ ok: true });
    const after = await row(id);
    expect(after.className).toBe("8A6 Mới");
    expect(after.classId).not.toBe(classId);
    expect((await classOf(after.classId!)).source).toBe("profile");
  });

  test("học sinh sửa ở hộp Sửa thông tin: gõ lớp đã có thì vào lớp đó, để trống thì rời lớp", async () => {
    const a = await addClass("8B1");
    const b = await addClass("8B2");
    const id = await created({ classId: a });
    const edit = async (name: string) =>
      updateOwnDetails(await row(id), CustomerEditForm.parse(editInput(await row(id), name)), null);
    expect(await edit("8b2")).toEqual({ ok: true });
    expect(await row(id)).toMatchObject({ classId: b, className: "8B2" });
    expect(await edit("")).toEqual({ ok: true });
    expect(await row(id)).toMatchObject({ classId: null, className: "" });
  });

  test("học sinh gõ tên lớp đã đóng thì báo ở ô Đơn vị; giữ lớp hiện tại đã đóng thì vẫn sửa được", async () => {
    const closed = await addClass("8C1");
    const id = await created({ className: "8C2" });
    await setClassActive(admin, closed, false);
    const edit = async (name: string, phone?: string) =>
      updateOwnDetails(
        await row(id),
        CustomerEditForm.parse({ ...editInput(await row(id), name), ...(phone ? { phone } : {}) }),
        null,
      );
    expect(await edit("8C1")).toMatchObject({
      ok: false,
      status: 409,
      field: "className",
      message: "Lớp đã đóng.",
    });
    const own = (await row(id)).classId!;
    await setClassActive(admin, own, false);
    expect(await edit("8C2", "0920007777")).toEqual({ ok: true });
    expect(await row(id)).toMatchObject({ classId: own, className: "8C2", phone: "0920007777" });
  });

  test("nhân viên gõ Đơn vị: chuyển lớp, tạo lớp mới; nhật ký ghi lớp trước và sau", async () => {
    const a = await addClass("5A1");
    const b = await addClass("5A2");
    const id = await created({ classId: a });
    const edit = async (name: string) =>
      updateCustomerInfo(admin, id, CustomerEditForm.parse(editInput(await row(id), name)), null);
    expect(await edit("5a2")).toEqual({ ok: true });
    expect(await row(id)).toMatchObject({ classId: b, className: "5A2" });
    expect(await edit("Ấp Mới")).toEqual({ ok: true });
    const fresh = (await row(id)).classId!;
    expect(await classOf(fresh)).toMatchObject({ name: "Ấp Mới", source: "profile" });
    const [entry] = await db
      .select({ detail: auditLog.detail })
      .from(auditLog)
      .where(and(eq(auditLog.action, "update_customer"), eq(auditLog.targetId, id)))
      .orderBy(asc(auditLog.createdAt))
      .limit(1);
    expect(entry.detail).toMatchObject({
      before: { className: "5A1", classId: a },
      after: { className: "5A2", classId: b },
    });
  });

  test("nhân viên gõ tên lớp đã đóng: báo ở ô Đơn vị; lớp hiện tại đã đóng vẫn sửa được SĐT", async () => {
    const a = await addClass("5C1");
    const closed = await addClass("5C2");
    await setClassActive(admin, closed, false);
    const id = await created({ classId: a });
    const c = await row(id);
    expect(
      await updateCustomerInfo(admin, id, CustomerEditForm.parse(editInput(c, "5C2")), null),
    ).toMatchObject({ ok: false, status: 409, field: "className", message: "Lớp đã đóng." });
    await setClassActive(admin, a, false);
    const phone = CustomerEditForm.parse({ ...editInput(c, "5C1"), phone: "0920008888" });
    expect(await updateCustomerInfo(admin, id, phone, null)).toEqual({ ok: true });
    expect(await row(id)).toMatchObject({ classId: a, className: "5C1", phone: "0920008888" });
  });

  test("hồ sơ đã có voucher: nhân viên không sửa được, lớp không đổi", async () => {
    const a = await addClass("5D1");
    const id = await created({ classId: a });
    await db.insert(vouchers).values({ customerId: id, code: `ZZTEST-LOP-${seq}` });
    const left = CustomerEditForm.parse(editInput(await row(id), ""));
    expect(await updateCustomerInfo(admin, id, left, null)).toMatchObject({
      ok: false,
      status: 409,
    });
    expect((await row(id)).classId).toBe(a);
  });
});

describe("script cho hồ sơ đã có trước bản này", () => {
  test("tạo lớp theo cách viết của hồ sơ sớm nhất, bỏ qua Đơn vị trống và dài quá 30 ký tự; chạy lại không đổi gì", async () => {
    const s = await school("Trường hồ sơ cũ");
    const legacy = (className: string, phone: string, at: string) => ({
      schoolId: s,
      fullName: "Cũ",
      nameSearch: "cu",
      className,
      phone,
      createdAt: new Date(at),
    });
    const ids = (
      await db
        .insert(customers)
        .values([
          legacy("10a1", "0900000101", "2026-11-01T00:00:00Z"),
          legacy(" 10A1 ", "0900000102", "2026-11-02T00:00:00Z"),
          legacy("Ấp 3", "0900000103", "2026-11-03T00:00:00Z"),
          legacy("", "0900000104", "2026-11-04T00:00:00Z"),
          legacy("x".repeat(31), "0900000105", "2026-11-05T00:00:00Z"),
        ])
        .returning({ id: customers.id })
    ).map((r) => r.id);
    expect(await backfillClasses(s)).toEqual({ classes: 2, customers: 3, skipped: 1 });
    const [a, b, c, empty, tooLong] = await Promise.all(ids.map(row));
    expect(a.classId).toBe(b.classId);
    expect([a.className, b.className, c.className]).toEqual(["10a1", "10a1", "Ấp 3"]);
    expect(await classOf(a.classId!)).toMatchObject({ name: "10a1", source: "profile" });
    expect([empty.classId, tooLong.classId]).toEqual([null, null]);
    expect(await backfillClasses(s)).toEqual({ classes: 0, customers: 0, skipped: 1 });
  });
});

describe("bộ lọc trường và lớp ở trang Hồ sơ học sinh", () => {
  test("lọc theo trường, lớp, Không có; lớp của trường khác và id lạ bị bỏ; đếm tổng theo bộ lọc", async () => {
    const school1 = await school("Lọc 1");
    const school2 = await school("Lọc 2");
    const a1 = await addClass("6A1", school1);
    const a2 = await addClass("6A2", school1);
    const b1 = await addClass("6A1", school2);
    const inA1 = await created({ schoolId: school1, classId: a1 });
    const inA2 = await created({ schoolId: school1, classId: a2 });
    const none = await created({ schoolId: school1 });
    const inB1 = await created({ schoolId: school2, classId: b1 });
    const found = async (sp: Record<string, string>) => {
      const { filters } = await readCustomerFilters(sp);
      const r = await listCustomers(admin, filters, 1);
      expect(r.total).toBe(r.rows.length);
      return r.rows.map((c) => c.id).sort();
    };
    expect(await found({ school: school1 })).toEqual([inA1, inA2, none].sort());
    expect(await found({ school: `${school1},${school2}` })).toEqual(
      [inA1, inA2, none, inB1].sort(),
    );
    expect(await found({ school: school1, class: a1 })).toEqual([inA1]);
    expect(await found({ school: school1, class: `${a1},${a2}` })).toEqual([inA1, inA2].sort());
    expect(await found({ school: school1, class: "none" })).toEqual([none]);
    expect(await found({ school: school1, class: `none,${a2}` })).toEqual([none, inA2].sort());
    expect(
      (await readCustomerFilters({ school: school1, class: `${b1},${UNKNOWN}` })).filters,
    ).toMatchObject({ school: [school1], class: [] });
    expect((await readCustomerFilters({ school: UNKNOWN, class: a1 })).filters).toMatchObject({
      school: [],
      class: [],
    });
  });

  test("ô tìm lớp: chỉ lớp của trường đang lọc, có lớp đã đóng, Không có đứng đầu; nhiều trường thì nhãn kèm tên trường", async () => {
    const school1 = await school("Tìm lớp 1");
    const school2 = await school("Tìm lớp 2");
    const a1 = await addClass("7A1", school1);
    const a2 = await addClass("7A2", school1);
    await setClassActive(admin, a2, false);
    const b1 = await addClass("7A1", school2);
    const none = { id: "none", label: "Không có" };
    expect(await searchClassOptions([school1], "")).toEqual([
      none,
      { id: a1, label: "7A1" },
      { id: a2, label: "7A2" },
    ]);
    expect(await searchClassOptions([school1], "7a2")).toEqual([{ id: a2, label: "7A2" }]);
    expect(await searchClassOptions([school1], "khong co")).toEqual([none]);
    expect(await searchClassOptions([], "")).toEqual([]);
    const both = await searchClassOptions([school1, school2], "7A1");
    expect(both).toHaveLength(2);
    expect(both).toContainEqual({ id: b1, label: `7A1 - ${TEST_NAME}Tìm lớp 2` });
  });
});
