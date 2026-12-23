import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import ExcelJS from "exceljs";
import { and, desc, eq, inArray, notInArray } from "drizzle-orm";
import { ALL_API, cleanTestUsers, FAKE_WEBP, fakeStore, makeActor, setPviRoutes } from "./helpers";
import { insertCustomer, insertVoucher, setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import {
  auditLog,
  customers,
  insuranceOrderEvents,
  insuranceOrders,
  banks,
  notifications,
  photoChecks,
  schools,
  vouchers,
  zaloMessages,
} from "../../src/server/db/schema";
import { deleteCustomer } from "../../src/server/customerDelete";
import { exportInsurance } from "../../src/server/exports";
import { getCustomerDetail } from "../../src/server/customerDetail";
import { studentState } from "../../src/server/customers";
import {
  cancelOrder,
  claimInsurance,
  createOrder,
  finishOrder,
  recreateOrder,
  resendOrder,
  setOrderStatus,
  submitOrder,
  takeOrder,
  toManual,
  updateOrder,
} from "../../src/server/insuranceOrders";
import {
  getOrder,
  listOrders,
  listPvi360Orders,
  orderCertificate,
  pvi360Order,
} from "../../src/server/insuranceList";
import { listVouchers } from "../../src/server/vouchers";
import { getSettings, saveSettings } from "../../src/server/settings";
import { EXPORT_COLUMNS } from "../../src/lib/exportColumns";
import { type InsuranceProduct } from "../../src/lib/insurance";
import { InsuranceOrderForm } from "../../src/lib/insuranceForm";
import { parseInsuranceFilters } from "../../src/lib/insuranceFilters";
import { parseVoucherFilters } from "../../src/lib/voucherFilters";
import type { SessionUser } from "../../src/lib/types";

let p: Program;
let seller: SessionUser;
let noRight: SessionUser;
let viewer: SessionUser;
let restoreRoutes: () => Promise<void>;

// 10:00 ngày 2026-11-25 giờ Việt Nam.
const now = new Date("2026-11-25T03:00:00Z");
const ID_NUMBER = "079210001234";
const form = (product: InsuranceProduct, patch: Record<string, unknown> = {}) => {
  const base = { product, startDate: "2026-11-26" };
  const own = {
    motorbike: {
      fullName: "Bhds Trần Minh Anh",
      phone: "0987654321",
      address: "12 Lê Lợi",
      licensePlate: "84B1-12345",
      vehicleType: "1002",
      chassisNumber: "",
      engineNumber: "",
      acceptOverlap: true,
    },
    electric: {
      fullName: "Bhds Trần Minh Anh",
      phone: "0987654321",
      address: "12 Lê Lợi",
      dob: "2009-05-01",
      householdSize: "4",
    },
    student: {
      fullName: "Bhds Trần Minh Anh",
      className: "11A3",
      dob: "2000-05-15",
      gender: "female",
      idNumber: ID_NUMBER,
      schoolName: "THPT Bhds",
    },
  }[product];
  return InsuranceOrderForm.parse({ ...base, ...own, ...patch });
};

async function issued(fullName = "Bhds Trần Minh Anh") {
  const c = await insertCustomer(p, {
    fullName,
    phone: "0987654321",
    status: "reviewed",
    banks: [{ key: "A", status: "passed" }],
  });
  const v = await insertVoucher(c.id, c.rows.A);
  return { customerId: c.id, voucherId: v.id, code: v.code, rows: c.rows };
}
async function ordered(product: InsuranceProduct = "motorbike") {
  const c = await issued();
  const r = await createOrder(seller, c.voucherId, form(product), null, now);
  if (!r.ok) throw new Error(r.message);
  return { ...c, id: r.id };
}
async function orderedManual(product?: InsuranceProduct) {
  const o = await ordered(product);
  await set(o.id, { status: "manual_queued" });
  return o;
}
const orderRow = async (id: string) =>
  (await db.select().from(insuranceOrders).where(eq(insuranceOrders.id, id)))[0];
const customerRow = async (id: string) =>
  (await db.select().from(customers).where(eq(customers.id, id)))[0];
const set = (id: string, values: Partial<typeof insuranceOrders.$inferInsert>) =>
  db.update(insuranceOrders).set(values).where(eq(insuranceOrders.id, id));
const photo = { policyNumber: "GCN-01", photo: FAKE_WEBP };

beforeAll(async () => {
  await cleanTestUsers();
  restoreRoutes = await setPviRoutes(ALL_API);
  p = await setupProgram("baohiem", ["A", "B"]);
  seller = await makeActor("baohiem_seller", "staff", ["vouchers", "insurance"]);
  noRight = await makeActor("baohiem_none", "staff", ["vouchers"], [p.bank.A]);
  viewer = await makeActor(
    "baohiem_viewer",
    "staff",
    ["vouchers", "insurance", "view_id_number"],
    [p.bank.A],
  );
});
afterAll(async () => {
  await restoreRoutes();
  await cleanTestUsers();
});

describe("nhóm đối tượng bảo hiểm", () => {
  const setGroup = (insuredGroup: "0407" | "0408") =>
    db.update(schools).set({ insuredGroup }).where(eq(schools.id, p.schoolId));
  const group = async (id: string) => (await orderRow(id)).insuredGroup;
  afterAll(() => setGroup("0407"));

  test("đơn nhân viên tạo và đơn học sinh tự nhận lấy nhóm của trường", async () => {
    await setGroup("0408");
    const o = await ordered("student");
    const v = await insertVoucher(o.customerId);
    const values = form("student");
    const r = await claimInsurance({ id: o.customerId }, v.code, values, null, now);
    if (!r.ok) throw new Error(r.message);
    expect([await group(o.id), await group(r.id)]).toEqual(["0408", "0408"]);
  });

  test("trường đổi nhóm: đơn đã tạo giữ nhóm cũ, sửa đơn thì lấy nhóm mới", async () => {
    await setGroup("0407");
    const o = await ordered("student");
    await setGroup("0408");
    expect(await group(o.id)).toBe("0407");
    expect(await updateOrder(viewer, o.id, form("student"), null, now)).toEqual({ ok: true });
    expect(await group(o.id)).toBe("0408");
  });
});

describe("CCCD của học sinh", () => {
  const OTHER = "079210009999";
  const savedNumber = async (id: string) => (await orderRow(id)).idNumber;

  test("chỉ lưu ở đơn, hồ sơ học sinh không có số; nhân viên tạo đơn phải nhập", async () => {
    const c = await issued();
    expect(
      await createOrder(seller, c.voucherId, form("student", { idNumber: undefined }), null, now),
    ).toMatchObject({ ok: false, status: 400, field: "idNumber" });
    const r = await createOrder(seller, c.voucherId, form("student"), null, now);
    if (!r.ok) throw new Error(r.message);
    expect(await savedNumber(r.id)).toBe(ID_NUMBER);
    expect(JSON.stringify(await customerRow(c.customerId))).not.toContain(ID_NUMBER);
  });

  test("mỗi đơn một số: đơn sau của cùng học sinh không đổi số của đơn trước", async () => {
    const o = await ordered("student");
    const v = await insertVoucher(o.customerId);
    const values = form("student", { idNumber: OTHER });
    const r = await claimInsurance({ id: o.customerId }, v.code, values, null, now);
    if (!r.ok) throw new Error(r.message);
    expect([await savedNumber(o.id), await savedNumber(r.id)]).toEqual([ID_NUMBER, OTHER]);
  });

  test("sửa đơn: người có quyền Xem CCCD đổi được số, người không có quyền thì đơn giữ số cũ", async () => {
    const o = await ordered("student");
    const edit = (actor: SessionUser, idNumber?: string) =>
      updateOrder(actor, o.id, form("student", { idNumber }), null, now);
    for (const idNumber of [undefined, OTHER])
      expect(await edit(seller, idNumber)).toEqual({ ok: true });
    expect(await savedNumber(o.id)).toBe(ID_NUMBER);
    expect(await edit(viewer, OTHER)).toEqual({ ok: true });
    expect(await savedNumber(o.id)).toBe(OTHER);
  });

  test("cấp lại đơn huỷ: người không có quyền không phải nhập, đơn mới lấy số của đơn huỷ", async () => {
    const o = await ordered("student");
    expect(await cancelOrder(seller, o.id, "Nhầm", null)).toEqual({ ok: true });
    expect(await getOrder(seller, o.id)).toMatchObject({ idNumber: "", idNumberHidden: true });
    expect(await getOrder(viewer, o.id)).toMatchObject({
      idNumber: ID_NUMBER,
      idNumberHidden: false,
    });
    const values = form("student", { idNumber: undefined });
    const r = await recreateOrder(seller, o.id, values, null, now);
    if (!r.ok) throw new Error(r.message);
    expect(await savedNumber(r.id)).toBe(ID_NUMBER);
  });

  test("chỉ chi tiết đơn trả số, và chỉ cho người có quyền; nhật ký, danh sách, hồ sơ không có số", async () => {
    const o = await ordered("student");
    expect(
      await updateOrder(viewer, o.id, form("student", { idNumber: OTHER }), null, now),
    ).toEqual({ ok: true });
    const sees = async (actor: SessionUser) =>
      JSON.stringify(await getOrder(actor, o.id)).includes(OTHER);
    expect([await sees(seller), await sees(viewer), await sees(p.manager)]).toEqual([
      false,
      true,
      true,
    ]);

    const logs = await db.select().from(auditLog).where(eq(auditLog.targetId, o.id));
    expect(logs.length).toBe(2);
    const others = JSON.stringify([
      logs,
      await listVouchers(p.manager, parseVoucherFilters({ q: o.code }), 1),
      await listOrders(p.manager, parseInsuranceFilters({ q: "Bhds Trần Minh Anh" }), 1),
      await getCustomerDetail(p.manager, o.customerId),
      await studentState(await customerRow(o.customerId), "2026-11", fakeStore().store),
    ]);
    for (const n of [ID_NUMBER, OTHER]) expect(others).not.toContain(n);
  });
});

describe("Tặng bảo hiểm", () => {
  test("ba sản phẩm đều 1 năm; đơn giữ phí và số tiền bảo hiểm của sản phẩm", async () => {
    const rows = [];
    for (const product of ["motorbike", "electric", "student"] as const) {
      const o = await orderRow((await ordered(product)).id);
      rows.push([o.product, o.startDate, o.endDate, o.fee, o.sumInsured]);
    }
    expect(rows).toEqual([
      ["motorbike", "2026-11-26", "2027-11-26", 100_000, 0],
      ["electric", "2026-11-26", "2027-11-26", 100_000, 40_000_000],
      ["student", "2026-11-26", "2027-11-26", 100_000, 50_000_000],
    ]);
  });

  test("tai nạn học sinh giữ ngày sinh, giới tính, họ tên phụ huynh; sửa đơn ghi lại đủ ba ô", async () => {
    const c = await issued();
    const r = await createOrder(
      seller,
      c.voucherId,
      form("student", { dob: "2015-05-15", parentName: "Trần Văn Hùng" }),
      null,
      now,
    );
    if (!r.ok) throw new Error(r.message);
    const fields = async () => {
      const o = await orderRow(r.id);
      return [o.dob, o.gender, o.parentName];
    };
    expect(await fields()).toEqual(["2015-05-15", "female", "Trần Văn Hùng"]);
    const edited = form("student", { dob: "2001-01-02", gender: "male" });
    expect(await updateOrder(seller, r.id, edited, null, now)).toEqual({ ok: true });
    expect(await fields()).toEqual(["2001-01-02", "male", ""]);
  });

  test("tai nạn học sinh giữ tên trường nhập ở đơn, hồ sơ không đổi trường; loại khác lấy trường của hồ sơ", async () => {
    const o = await ordered("student");
    expect((await orderRow(o.id)).schoolName).toBe("THPT Bhds");
    const edited = form("student", { schoolName: "THPT Khác" });
    expect(await updateOrder(seller, o.id, edited, null, now)).toEqual({ ok: true });
    expect((await orderRow(o.id)).schoolName).toBe("THPT Khác");
    expect((await customerRow(o.customerId)).schoolId).toBe(p.schoolId);
    expect((await orderRow((await ordered("motorbike")).id)).schoolName).toBe(p.schoolName);
  });

  test("xe máy và tai nạn học sinh vào hàng chờ PVI; mã đơn DH-2611-NNN không trùng", async () => {
    const a = await ordered("motorbike");
    const b = await ordered("student");
    const [x, y] = [await orderRow(a.id), await orderRow(b.id)];
    expect([x.status, y.status]).toEqual(["queued", "queued"]);
    expect(x.code).toMatch(/^DH-2611-\d{3,}$/);
    expect(x.code).not.toBe(y.code);
    expect([x.fullName, x.className, x.schoolName, x.endDate, x.fee]).toEqual([
      "Bhds Trần Minh Anh",
      "11A3",
      p.schoolName,
      "2027-11-26",
      100_000,
    ]);
    expect([y.address, y.licensePlate, y.dob]).toEqual(["11A3, THPT Bhds", "", "2000-05-15"]);
    const events = await db
      .select()
      .from(insuranceOrderEvents)
      .where(eq(insuranceOrderEvents.orderId, a.id));
    expect(events.map((e) => [e.fromStatus, e.toStatus, e.userId])).toEqual([
      [null, "queued", seller.id],
    ]);
  });

  test("ô đã sửa trong hộp chỉ ghi vào đơn; hồ sơ và lượt kiểm ảnh giữ nguyên", async () => {
    const c = await insertCustomer(p, {
      fullName: "Bhds Sai Tên",
      phone: "0987000000",
      status: "pending_review",
      banks: [{ key: "A", status: "pending" }],
    });
    const v = await insertVoucher(c.id);
    const r = await createOrder(
      seller,
      v.id,
      form("electric", { fullName: "Bhds Đúng Tên" }),
      null,
      now,
    );
    if (!r.ok) throw new Error(r.message);
    const o = await orderRow(r.id);
    expect([o.fullName, o.phone, o.address, o.dob]).toEqual([
      "Bhds Đúng Tên",
      "0987654321",
      "12 Lê Lợi",
      "2009-05-01",
    ]);
    const row = await customerRow(c.id);
    expect([row.fullName, row.phone, row.address, row.dob]).toEqual([
      "Bhds Sai Tên",
      "0987000000",
      "",
      null,
    ]);
    expect(
      await db.select().from(photoChecks).where(eq(photoChecks.customerBankId, c.rows.A)),
    ).toHaveLength(0);
    const [a] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "create_insurance_order"), eq(auditLog.targetId, r.id)));
    expect(a.detail).not.toHaveProperty("profile");
  });

  test("không quyền, ngày quá khứ, đã có đơn đều bị từ chối và không đổi hồ sơ; quyền Quản lý voucher tạo được đơn", async () => {
    const nobody = await makeActor("baohiem_nobody", "staff", ["schools"]);
    const v = await issued("Bhds Giữ Nguyên");
    expect(await createOrder(nobody, v.voucherId, form("motorbike"), null, now)).toMatchObject({
      status: 403,
    });
    expect(
      await createOrder(
        seller,
        v.voucherId,
        form("motorbike", { startDate: "2026-11-24" }),
        null,
        now,
      ),
    ).toMatchObject({ status: 400, field: "startDate" });
    expect(
      await createOrder(
        seller,
        v.voucherId,
        form("motorbike", { startDate: "2078-06-07" }),
        null,
        now,
      ),
    ).toMatchObject({ status: 400, message: "Ngày kết thúc không được sau 06/06/2079." });
    expect((await customerRow(v.customerId)).fullName).toBe("Bhds Giữ Nguyên");
    expect((await createOrder(noRight, v.voucherId, form("student"), null, now)).ok).toBe(true);
    expect(await createOrder(seller, v.voucherId, form("student"), null, now)).toMatchObject({
      status: 409,
    });
  });

  test("hai người cùng bấm Tạo đơn một mã: chỉ một đơn; nhiều mã cùng lúc không trùng mã đơn", async () => {
    const v = await issued();
    const same = await Promise.all([
      createOrder(seller, v.voucherId, form("motorbike"), null, now),
      createOrder(p.manager, v.voucherId, form("motorbike"), null, now),
    ]);
    expect(same.filter((r) => r.ok)).toHaveLength(1);
    const many = await Promise.all(Array.from({ length: 5 }, () => issued()));
    const made = await Promise.all(
      many.map((m) => createOrder(seller, m.voucherId, form("student"), null, now)),
    );
    expect(made.every((r) => r.ok)).toBe(true);
  });

  test("huỷ đơn rồi thì tạo được đơn khác cho cùng mã", async () => {
    const o = await ordered();
    expect(await cancelOrder(seller, o.id, "Phụ huynh đổi loại", null)).toEqual({ ok: true });
    expect((await createOrder(seller, o.voucherId, form("student"), null, now)).ok).toBe(true);
    const row = (await listVouchers(seller, parseVoucherFilters({ q: o.code }), 1)).rows[0];
    expect([row.state, row.order?.product]).toEqual(["ordered", "student"]);
  });
});

describe("Cấp lại đơn đã huỷ", () => {
  test("tạo đơn mới cùng mã voucher, ghi dòng thời gian; hai đơn chỉ sang nhau", async () => {
    const o = await ordered();
    await cancelOrder(seller, o.id, "Sai biển số", null);
    const r = await recreateOrder(
      seller,
      o.id,
      form("motorbike", { licensePlate: "84B1-99999" }),
      null,
      now,
    );
    if (!r.ok) throw new Error(r.message);
    const [old, made] = [await orderRow(o.id), await orderRow(r.id)];
    expect([made.voucherId, made.status, made.licensePlate]).toEqual([
      o.voucherId,
      "queued",
      "84B1-99999",
    ]);
    const before = (await getOrder(seller, o.id))!;
    const after = (await getOrder(seller, r.id))!;
    expect(before.replacedBy?.code).toBe(made.code);
    expect(before.replaces).toBeNull();
    expect(after.replaces?.code).toBe(old.code);
    expect(after.replacedBy).toBeNull();
    expect(after.events.map((e) => [e.toStatus, e.note])).toEqual([
      ["queued", `Cấp lại cho đơn ${old.code}`],
    ]);
    const [a] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "recreate_insurance_order"), eq(auditLog.targetId, r.id)));
    expect((a.detail as { replaces: string }).replaces).toBe(old.code);
  });

  test("đơn chưa huỷ, đổi loại bảo hiểm, mã đã có đơn khác, không quyền Bảo hiểm thì từ chối", async () => {
    const o = await ordered();
    expect(await recreateOrder(seller, o.id, form("motorbike"), null, now)).toMatchObject({
      status: 409,
      message: "Chỉ cấp lại được đơn đã huỷ.",
    });
    await cancelOrder(seller, o.id, "Sai loại", null);
    expect(await recreateOrder(seller, o.id, form("student"), null, now)).toMatchObject({
      status: 409,
      message: "Cấp lại không đổi được loại bảo hiểm.",
    });
    expect(await recreateOrder(noRight, o.id, form("motorbike"), null, now)).toMatchObject({
      status: 403,
    });
    expect((await createOrder(seller, o.voucherId, form("student"), null, now)).ok).toBe(true);
    expect(await recreateOrder(seller, o.id, form("motorbike"), null, now)).toMatchObject({
      status: 409,
    });
  });
});

describe("trùng biển số", () => {
  const moto = (licensePlate: string, patch: Record<string, unknown> = {}) =>
    form("motorbike", { licensePlate, acceptOverlap: false, ...patch });

  test("cùng biển số chồng ngày thì hỏi lại, chấp nhận thì tạo được; nối ngày, biển khác, đơn huỷ thì không hỏi", async () => {
    const number = "84B2-10001";
    const [a, b, c, d, e] = await Promise.all(Array.from({ length: 5 }, () => issued()));
    const first = await createOrder(seller, a.voucherId, moto(number), null, now);
    if (!first.ok) throw new Error(first.message);
    const { code } = await orderRow(first.id);
    const before = await customerRow(b.customerId);
    expect(
      await createOrder(
        seller,
        b.voucherId,
        moto(number.replace("-", "."), { startDate: "2027-11-25", address: "Đổi" }),
        null,
        now,
      ),
    ).toEqual({
      ok: false,
      status: 400,
      field: "acceptOverlap",
      message: `Biển số này đã có đơn ${code} của Bhds Trần Minh Anh, từ 26/11/2026 đến 26/11/2027.`,
    });
    expect(await customerRow(b.customerId)).toEqual(before);
    for (const [target, values] of [
      [b, moto(number, { acceptOverlap: true })],
      [c, moto(number, { startDate: "2027-11-26" })],
      [d, moto(`${number}9`)],
    ] as const)
      expect((await createOrder(seller, target.voucherId, values, null, now)).ok).toBe(true);
    const other = "84B2-10002";
    const gone = await createOrder(seller, e.voucherId, moto(other), null, now);
    if (!gone.ok) throw new Error(gone.message);
    await cancelOrder(seller, gone.id, "x", null);
    expect((await createOrder(seller, e.voucherId, moto(other), null, now)).ok).toBe(true);
  });

  test("sửa đơn: đổi sang biển số trùng thì hỏi lại; đơn không trùng với chính nó, sửa ô khác không hỏi", async () => {
    const [x, y] = ["84B2-20001", "84B2-20002"];
    const [a, b] = await Promise.all([issued(), issued()]);
    await createOrder(seller, a.voucherId, moto(x), null, now);
    const mine = await createOrder(seller, b.voucherId, moto(y), null, now);
    if (!mine.ok) throw new Error(mine.message);
    expect(await updateOrder(seller, mine.id, moto(x), null, now)).toMatchObject({
      status: 400,
      field: "acceptOverlap",
    });
    expect(
      await updateOrder(seller, mine.id, moto(y, { startDate: "2026-11-27" }), null, now),
    ).toEqual({ ok: true });
    expect(await updateOrder(seller, mine.id, moto(x, { acceptOverlap: true }), null, now)).toEqual(
      { ok: true },
    );
    expect(
      await updateOrder(seller, mine.id, moto(x, { address: "20 Trần Phú" }), null, now),
    ).toEqual({ ok: true });
    expect((await orderRow(mine.id)).address).toBe("20 Trần Phú");
  });
});

describe("thao tác trên đơn", () => {
  test("sửa đơn chỉ ghi vào đơn, hồ sơ giữ nguyên; đã gửi PVI, đổi loại, đơn Đang tạo thì từ chối", async () => {
    const o = await ordered();
    const profile = await customerRow(o.customerId);
    const edit = form("motorbike", { licensePlate: "84B1-99999", address: "20 Trần Phú" });
    expect(await updateOrder(seller, o.id, edit, null, now)).toEqual({ ok: true });
    const row = await orderRow(o.id);
    expect([row.licensePlate, row.address]).toEqual(["84B1-99999", "20 Trần Phú"]);
    expect(await customerRow(o.customerId)).toEqual(profile);
    expect(await updateOrder(seller, o.id, form("student"), null, now)).toMatchObject({
      status: 409,
    });
    await set(o.id, { pviSentAt: now });
    expect(await updateOrder(seller, o.id, edit, null, now)).toMatchObject({
      status: 409,
      message: "PVI đã nhận hoặc có thể đã nhận đơn này. Huỷ đơn rồi tạo đơn khác.",
    });
    await set(o.id, { pviSentAt: null, status: "creating" });
    expect(await updateOrder(seller, o.id, edit, null, now)).toMatchObject({ status: 409 });
    expect(await cancelOrder(seller, o.id, "x", null)).toMatchObject({ status: 409 });
  });

  test("đơn cũ giữ được ngày bắt đầu đã qua khi sửa ô khác", async () => {
    const o = await ordered();
    await set(o.id, { startDate: "2026-11-01", endDate: "2027-11-01" });
    expect(
      await updateOrder(seller, o.id, form("motorbike", { startDate: "2026-11-01" }), null, now),
    ).toEqual({ ok: true });
  });

  test("làm tay: chuyển, nhận, hoàn thành có ảnh; ảnh sai định dạng hoặc sai trạng thái thì không giữ ảnh", async () => {
    const o = await ordered();
    const s = fakeStore();
    expect(await finishOrder(seller, o.id, photo, null, s.store)).toMatchObject({ status: 409 });
    expect(s.objects.size).toBe(0);
    expect(await toManual(seller, o.id, null)).toEqual({ ok: true });
    expect(await takeOrder(seller, o.id, null)).toEqual({ ok: true });
    expect((await orderRow(o.id)).handledBy).toBe(seller.id);
    expect(
      await finishOrder(seller, o.id, { ...photo, photo: new Uint8Array(10) }, null, s.store),
    ).toMatchObject({ status: 400, field: "file" });
    expect(await finishOrder(seller, o.id, photo, null, s.store)).toEqual({ ok: true });
    const row = await orderRow(o.id);
    expect([row.status, row.policyNumber, s.objects.has(row.certificateKey!)]).toEqual([
      "done",
      "GCN-01",
      true,
    ]);
    expect(await orderCertificate(seller, o.id)).toMatchObject({ key: row.certificateKey! });
    expect(await orderCertificate(noRight, o.id)).toBeNull();
  });

  test("Gửi lại PVI đặt lại số lượt thử; đơn tai nạn học sinh cũng gửi lại được", async () => {
    const o = await ordered();
    await set(o.id, { status: "manual_queued", pviAttempts: 5, pviSentAt: now });
    expect(await resendOrder(seller, o.id, null)).toEqual({ ok: true });
    const row = await orderRow(o.id);
    expect([row.status, row.pviAttempts, row.pviSentAt !== null]).toEqual(["queued", 0, true]);
    const s = await orderedManual("student");
    expect(await resendOrder(seller, s.id, null)).toEqual({ ok: true });
  });

  test("đơn người khác đang làm tay thì không gửi lại PVI được", async () => {
    const o = await ordered();
    await toManual(seller, o.id, null);
    await takeOrder(seller, o.id, null);
    expect(await resendOrder(p.manager, o.id, null)).toMatchObject({
      status: 409,
      message: "Đơn này do người khác đang làm tay.",
    });
    expect(await resendOrder(seller, o.id, null)).toEqual({ ok: true });
  });

  test("không có quyền Bảo hiểm thì mọi thao tác trả 403, danh sách rỗng, đơn không xem được", async () => {
    const o = await ordered();
    for (const run of [takeOrder, toManual, resendOrder])
      expect(await run(noRight, o.id, null)).toMatchObject({ status: 403 });
    expect(await cancelOrder(noRight, o.id, "x", null)).toMatchObject({ status: 403 });
    expect(await getOrder(noRight, o.id)).toBeNull();
    expect((await listOrders(noRight, parseInsuranceFilters({ q: "bhds" }), 1)).rows).toEqual([]);
  });
});

describe("Trang Bảo hiểm", () => {
  test("tìm theo mã đơn, tên, số giấy; lọc loại, trạng thái, trường, ngày", async () => {
    const o = await ordered("electric");
    await set(o.id, { status: "done", policyGcn: "26/09/ABC", certificateKey: "certificates/x" });
    const { code } = await orderRow(o.id);
    const ids = async (sp: Record<string, string>) =>
      (await listOrders(seller, parseInsuranceFilters({ school: p.schoolId, ...sp }), 1)).rows.map(
        (r) => r.id,
      );
    for (const q of [code.toLowerCase(), "26/09/abc"])
      expect([q, await ids({ q })]).toEqual([q, [o.id]]);
    const lower = await ordered("student");
    await set(lower.id, { status: "done", policyNumber: "gcn-abc-01" });
    expect(await ids({ q: "GCN-ABC-01" })).toEqual([lower.id]);
    expect(await ids({ product: "electric", status: "done" })).toContain(o.id);
    expect(await ids({ product: "motorbike" })).not.toContain(o.id);
    expect(await ids({ status: "queued" })).not.toContain(o.id);
    expect(await ids({ from: "2099-01-01" })).toEqual([]);
    const row = (await listOrders(seller, parseInsuranceFilters({ q: code }), 1)).rows[0];
    expect([row.certificateNo, row.hasCertificate]).toEqual(["26/09/ABC", true]);
  });

  test("chi tiết đơn có mã voucher, người tạo, dòng thời gian mới nhất trước", async () => {
    const o = await ordered();
    await toManual(seller, o.id, null);
    const d = (await getOrder(seller, o.id))!;
    expect([d.voucherCode, d.createdByName]).toEqual([o.code, seller.fullName]);
    expect(d.events.map((e) => e.toStatus)).toEqual(["manual_queued", "queued"]);
  });

  test("Xuất Excel lấy đơn theo bộ lọc của trang, đúng cột đã tick, cần quyền Bảo hiểm và Xuất Excel", async () => {
    const exporter = await makeActor("baohiem_export", "staff", ["insurance", "export_excel"]);
    const o = await ordered();
    await set(o.id, { status: "done", serialNumber: "SERI-XUAT-01" });
    const { code } = await orderRow(o.id);
    const f = parseInsuranceFilters({ q: code });
    const read = async (keys?: string[]) => {
      const r = await exportInsurance(exporter, f, "10.0.0.3", keys);
      if (!r.ok) throw new Error(r.message);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(r.bytes as unknown as ArrayBuffer);
      const ws = wb.worksheets[0];
      const headers = (ws.getRow(3).values as unknown[]).slice(1);
      const cell = (h: string) => ws.getRow(4).getCell(headers.indexOf(h) + 1).value;
      return { r, ws, headers, cell };
    };
    const all = await read();
    expect(all.r.ok && all.r.fileName).toMatch(/^don-bao-hiem-\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(all.headers).toEqual([
      "STT",
      ...EXPORT_COLUMNS.insurance.map((c) => c.label.toUpperCase()),
    ]);
    expect(all.ws.rowCount).toBe(4);
    expect(
      ["MÃ ĐƠN", "BIỂN SỐ XE", "LOẠI BẢO HIỂM", "PHÍ", "HIỆU LỰC TỪ", "TRẠNG THÁI"].map(all.cell),
    ).toEqual([code, "84B1-12345", "Bảo hiểm xe máy 1 năm", 100000, "26/11/2026", "Hoàn thành"]);
    expect(["SỐ GIẤY CHỨNG NHẬN", "HỌ TÊN", "NGƯỜI TẠO", "NGƯỜI XỬ LÝ"].map(all.cell)).toEqual([
      "SERI-XUAT-01",
      "BHDS TRAN MINH ANH",
      seller.fullName,
      "",
    ]);
    const [audit] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.userId, exporter.id), eq(auditLog.action, "export_excel")));
    expect([audit.targetType, (audit.detail as { rows: number }).rows]).toEqual([
      "insurance_orders",
      1,
    ]);

    expect((await read(["fee", "code"])).headers).toEqual(["STT", "MÃ ĐƠN", "PHÍ"]);
    expect(await exportInsurance(exporter, f, null, [])).toMatchObject({
      ok: false,
      status: 400,
      message: "Chọn ít nhất một cột.",
    });
    expect(await exportInsurance(seller, f, null)).toMatchObject({ ok: false, status: 403 });
  });
});

describe("tab Quà tặng của hồ sơ", () => {
  test("có mã voucher thì có bảo hiểm: chưa tặng, đơn đang có, huỷ đơn thì tặng lại được", async () => {
    const c = await issued();
    const before = (await getCustomerDetail(p.manager, c.customerId))!;
    expect(before.vouchers.map((v) => [v.id, v.insurance])).toEqual([[c.voucherId, null]]);
    const r = await createOrder(seller, c.voucherId, form("motorbike"), null, now);
    if (!r.ok) throw new Error(r.message);
    const [ordered] = (await getCustomerDetail(p.manager, c.customerId))!.vouchers;
    expect([ordered.insurance?.id, ordered.insurance?.status, ordered.insurance?.product]).toEqual([
      r.id,
      "queued",
      "motorbike",
    ]);
    await set(r.id, { status: "cancelled" });
    expect((await getCustomerDetail(p.manager, c.customerId))!.vouchers[0].insurance).toBeNull();
  });

  test("2 mã: mỗi mã một thẻ theo giờ cấp, ghi ngân hàng cấp mã, đơn và tin Zalo của chính mã đó", async () => {
    const c = await insertCustomer(p, {
      fullName: "Bhds Tab Hai Mã",
      status: "reviewed",
      banks: [
        { key: "A", status: "passed" },
        { key: "B", status: "passed" },
      ],
    });
    const first = await insertVoucher(c.id, c.rows.B);
    const [second] = await db
      .insert(vouchers)
      .values({
        customerId: c.id,
        customerBankId: c.rows.A,
        code: `ZZTEST-${c.id.slice(0, 8)}-2`,
        issuedAt: new Date("2026-11-21T03:00:00Z"),
      })
      .returning();
    await db.insert(zaloMessages).values({
      customerId: c.id,
      voucherId: second.id,
      kind: "voucher",
      toPhone: "0912000111",
      status: "failed",
      attempts: 3,
      error: "SĐT không có tài khoản Zalo",
    });
    const r = await createOrder(seller, first.id, form("student"), null, now);
    if (!r.ok) throw new Error(r.message);
    const d = (await getCustomerDetail(p.manager, c.id))!;
    const [bankA] = await db.select({ name: banks.name }).from(banks).where(eq(banks.id, p.bank.A));
    const [bankB] = await db.select({ name: banks.name }).from(banks).where(eq(banks.id, p.bank.B));
    expect(
      d.vouchers.map((v) => [
        v.code,
        v.bankName,
        v.insurance?.id ?? null,
        v.zaloSends[0]?.status ?? null,
      ]),
    ).toEqual([
      [first.code, bankB.name, r.id, null],
      [second.code, bankA.name, null, "failed"],
    ]);
    expect(d.canEdit).toBe(false);
  });
});

describe("web học sinh và xoá hồ sơ", () => {
  const voucherOf = async (customerId: string) =>
    (await studentState(await customerRow(customerId), "2026-11", fakeStore().store)).vouchers[0];

  test("có đơn thì chờ; Hoàn thành mới hiện ảnh và số; huỷ đơn thì mã về Chưa có bảo hiểm", async () => {
    const o = await ordered();
    expect(await voucherOf(o.customerId)).toMatchObject({ state: "ordered", certificate: null });
    await set(o.id, {
      status: "done",
      serialNumber: "SERI-1",
      certificateKey: "certificates/2026-11-25/a.webp",
    });
    expect(await voucherOf(o.customerId)).toMatchObject({
      state: "insured",
      certificate: {
        product: "Bảo hiểm xe máy 1 năm",
        number: "SERI-1",
        url: "https://s3.test/certificates/2026-11-25/a.webp?get",
      },
    });
    await cancelOrder(seller, o.id, "Sai thông tin", null);
    expect(await voucherOf(o.customerId)).toMatchObject({ state: "issued", certificate: null });
  });

  test("hồ sơ còn đơn chưa huỷ thì không xoá được; huỷ rồi thì xoá cả đơn và ảnh giấy", async () => {
    const o = await ordered();
    const s = fakeStore();
    expect(await deleteCustomer(p.manager, o.customerId, null, s.store)).toMatchObject({
      ok: false,
      status: 409,
    });
    await set(o.id, { certificateKey: "certificates/2026-11-25/b.webp" });
    await cancelOrder(seller, o.id, "Xoá hồ sơ", null);
    const { code } = await orderRow(o.id);
    expect(await deleteCustomer(p.manager, o.customerId, null, s.store)).toEqual({ ok: true });
    expect(await orderRow(o.id)).toBeUndefined();
    const next = await ordered("student");
    expect((await orderRow(next.id)).code > code).toBe(true);
    expect(s.removed).toContain("certificates/2026-11-25/b.webp");
    const [a] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "delete_customer"), eq(auditLog.targetId, o.customerId)));
    expect((a.detail as { orders: unknown[] }).orders).toMatchObject([{ status: "cancelled" }]);
    expect(
      await db
        .select()
        .from(insuranceOrderEvents)
        .where(eq(insuranceOrderEvents.orderId, o.id))
        .orderBy(desc(insuranceOrderEvents.id)),
    ).toEqual([]);
  });
});

describe("Đặt trạng thái đơn bằng tay", () => {
  let fixer: SessionUser;
  beforeAll(async () => {
    fixer = await makeActor("baohiem_fixer", "staff", ["insurance", "insurance_status"]);
  });
  const move = (id: string, from: string, to: string, actor = fixer) =>
    setOrderStatus(actor, id, { from: from as never, to: to as never }, null);

  test("đơn Chờ làm tay về Chờ tạo; dòng thời gian và nhật ký ghi lượt đặt tay", async () => {
    const o = await ordered();
    await set(o.id, { status: "manual_queued", pviSentAt: now });
    expect(await move(o.id, "manual_queued", "queued")).toEqual({ ok: true });
    expect((await orderRow(o.id)).status).toBe("queued");
    const [e] = await db
      .select()
      .from(insuranceOrderEvents)
      .where(eq(insuranceOrderEvents.orderId, o.id))
      .orderBy(desc(insuranceOrderEvents.id))
      .limit(1);
    expect([e.fromStatus, e.toStatus, e.userId, e.note]).toEqual([
      "manual_queued",
      "queued",
      fixer.id,
      "Đặt trạng thái bằng tay",
    ]);
    const [a] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "set_insurance_status"), eq(auditLog.targetId, o.id)));
    expect(a.detail).toMatchObject({ before: "manual_queued", after: "queued" });
  });

  test("chỉ người có quyền Sửa trạng thái đơn bảo hiểm đặt được", async () => {
    const o = await orderedManual();
    expect(await move(o.id, "manual_queued", "manual_progress", seller)).toMatchObject({
      status: 403,
    });
    expect(await move(o.id, "manual_queued", "manual_progress", p.manager)).toEqual({ ok: true });
  });

  test("không đặt sang Huỷ đơn; đơn đã huỷ đặt về trạng thái khác được", async () => {
    const o = await orderedManual();
    expect(await move(o.id, "manual_queued", "cancelled")).toMatchObject({
      status: 409,
      message: "Huỷ đơn phải bấm nút Huỷ đơn để ghi lý do.",
    });
    await cancelOrder(seller, o.id, "Huỷ nhầm", null);
    expect(await move(o.id, "cancelled", "manual_queued")).toEqual({ ok: true });
  });

  test("đơn đã gửi PVI ở Đang tạo, Đợi GCN, Hoàn thành thì khoá; đơn làm tay Hoàn thành vẫn đặt được", async () => {
    const o = await ordered();
    for (const status of ["creating", "awaiting_certificate", "done"] as const) {
      await set(o.id, { status, pviSentAt: now });
      expect([status, await move(o.id, status, "manual_queued")]).toEqual([
        status,
        {
          ok: false,
          status: 409,
          message: "Đơn đã gửi PVI, không đổi bằng tay được. Huỷ rồi cấp lại.",
          field: undefined,
        },
      ]);
    }
    const manual = await ordered("student");
    await set(manual.id, { status: "done" });
    expect(await move(manual.id, "done", "manual_progress")).toEqual({ ok: true });
  });

  test("trang đang xem trạng thái cũ hoặc chọn đúng trạng thái hiện tại thì từ chối", async () => {
    const o = await orderedManual();
    expect(await move(o.id, "manual_progress", "done")).toMatchObject({
      status: 409,
      message: "Đơn này vừa đổi trạng thái. Tải lại trang rồi thử lại.",
    });
    expect(await move(o.id, "manual_queued", "manual_queued")).toMatchObject({
      status: 409,
      message: "Đơn đang ở trạng thái này rồi.",
    });
    expect((await orderRow(o.id)).status).toBe("manual_queued");
  });
});

describe("Học sinh tự lấy bảo hiểm bằng mã voucher nhận qua Zalo", () => {
  const claim = async (customerId: string, code: string, values = form("student")) =>
    claimInsurance(await customerRow(customerId), code, values, null, now);
  const voucherOf = async (customerId: string) =>
    (await studentState(await customerRow(customerId), "2026-11", fakeStore().store)).vouchers[0];

  test("mã đúng thì app tạo đơn ngay; đơn không có người tạo, dòng thời gian ghi Học sinh tạo đơn", async () => {
    const c = await issued();
    const r = await claim(
      c.customerId,
      ` ${c.code.toLowerCase()} `,
      form("motorbike", { licensePlate: "84B1-99001" }),
    );
    if (!r.ok) throw new Error(r.message);
    const o = await orderRow(r.id);
    expect([o.status, o.createdBy, o.voucherId, o.product]).toEqual([
      "queued",
      null,
      c.voucherId,
      "motorbike",
    ]);
    const [e] = await db
      .select()
      .from(insuranceOrderEvents)
      .where(eq(insuranceOrderEvents.orderId, r.id));
    expect([e.toStatus, e.userId, e.note]).toEqual(["queued", null, "Học sinh tạo đơn"]);
    const [a] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "create_insurance_order"), eq(auditLog.targetId, r.id)));
    expect([a.userId, (a.detail as { by: string }).by]).toEqual([null, "student"]);
    const d = (await getOrder(p.manager, r.id))!;
    expect([d.createdBy, d.createdByName]).toEqual([null, null]);
  });

  test("học sinh sửa họ tên, SĐT phụ huynh trong hộp: đơn giữ ô đã sửa, hồ sơ giữ nguyên", async () => {
    const c = await issued();
    const profile = await customerRow(c.customerId);
    const r = await claim(
      c.customerId,
      c.code,
      form("motorbike", {
        fullName: "Bhds Tên Khác",
        phone: "0911000111",
        licensePlate: "84B1-99002",
      }),
    );
    if (!r.ok) throw new Error(r.message);
    const o = await orderRow(r.id);
    expect([o.fullName, o.phone]).toEqual(["Bhds Tên Khác", "0911000111"]);
    expect(await customerRow(c.customerId)).toEqual(profile);
    expect(
      await db.select().from(photoChecks).where(eq(photoChecks.customerBankId, c.rows.A)),
    ).toHaveLength(0);
  });

  test("đơn tai nạn học sinh tự nhận lấy Đơn vị của hồ sơ, không đọc ô gửi lên", async () => {
    const c = await issued();
    await db.update(customers).set({ className: "11A9" }).where(eq(customers.id, c.customerId));
    const r = await claim(c.customerId, c.code, form("student", { className: "lớp khác" }));
    if (!r.ok) throw new Error(r.message);
    expect((await orderRow(r.id)).className).toBe("11A9");
  });

  test("mã sai hoặc mã của hồ sơ khác thì không tạo đơn; hồ sơ chưa có mã thì báo chưa có", async () => {
    const c = await issued();
    const other = await issued();
    const wrong = {
      ok: false as const,
      status: 400 as const,
      message: "Mã voucher không đúng.",
      field: "voucherCode",
    };
    expect(await claim(c.customerId, "ZZTEST-SAI")).toEqual(wrong);
    expect(await claim(c.customerId, other.code)).toEqual(wrong);
    const bare = await insertCustomer(p, { fullName: "Bhds Chưa Có Mã", status: "reviewed" });
    expect(await claim(bare.id, c.code)).toMatchObject({
      status: 409,
      message: "Hồ sơ chưa có mã voucher.",
    });
  });

  test("học sinh có 2 mã: nhập mã nào thì đơn gắn với mã đó", async () => {
    const c = await insertCustomer(p, {
      fullName: "Bhds Hai Mã",
      status: "reviewed",
      banks: [
        { key: "A", status: "passed" },
        { key: "B", status: "passed" },
      ],
    });
    const first = await insertVoucher(c.id, c.rows.A);
    const second = await insertVoucher(c.id, c.rows.B);
    const r = await claim(c.id, second.code, form("student"));
    if (!r.ok) throw new Error(r.message);
    expect((await orderRow(r.id)).voucherId).toBe(second.id);
    const again = await claim(c.id, first.code, form("student"));
    if (!again.ok) throw new Error(again.message);
    expect((await orderRow(again.id)).voucherId).toBe(first.id);
  });

  test("nhân viên đã tạo đơn từ tin Zalo thì học sinh nhận lỗi mã đã có đơn", async () => {
    const o = await ordered("student");
    const { code } = await orderRow(o.id);
    expect(await claim(o.customerId, o.code)).toMatchObject({
      status: 409,
      message: `Mã này đã có đơn ${code}.`,
    });
  });

  test("biển số đã có bảo hiểm còn hiệu lực: học sinh không tạo được, lỗi không nêu đơn của người khác", async () => {
    await ordered("motorbike");
    const c = await issued();
    expect(await claim(c.customerId, c.code, form("motorbike"))).toEqual({
      ok: false,
      status: 400,
      message: "Biển số này đã có bảo hiểm còn hiệu lực.",
      field: "licensePlate",
    });
  });

  test("web học sinh không nhận mã voucher, chỉ nhận số nhận tin Zalo và dòng đang cấp của đơn; tin Đang gửi, Đã gửi hay Lỗi đều như nhau", async () => {
    const c = await issued();
    const state = await studentState(await customerRow(c.customerId), "2026-11", fakeStore().store);
    expect(JSON.stringify(state)).not.toContain(c.code);
    expect(state.vouchers).toEqual([
      {
        bankId: p.bank.A,
        bankName: expect.any(String),
        state: "issued",
        zalo: { phone: "0987654321" },
        issuing: null,
        certificate: null,
      },
    ]);
    const sentAt = new Date("2026-11-25T03:30:00Z");
    const [m] = await db
      .insert(zaloMessages)
      .values({
        customerId: c.customerId,
        voucherId: c.voucherId,
        kind: "voucher",
        toPhone: "0911222333",
        status: "sent",
        sentAt,
      })
      .returning();
    expect((await voucherOf(c.customerId)).zalo).toEqual({ phone: "0911222333" });
    for (const status of ["failed", "queued"] as const) {
      await db.update(zaloMessages).set({ status }).where(eq(zaloMessages.id, m.id));
      expect((await voucherOf(c.customerId)).zalo).toEqual({ phone: "0911222333" });
    }
    const r = await claim(c.customerId, c.code, form("electric"));
    if (!r.ok) throw new Error(r.message);
    expect(await voucherOf(c.customerId)).toMatchObject({
      state: "ordered",
      issuing: "Đang cấp bảo hiểm tai nạn hộ sử dụng điện",
    });
  });

  test("mã có nhiều lần gửi Zalo: web học sinh đọc lần gửi mới nhất, mã chỉ một dòng", async () => {
    const c = await issued("Bhds Gửi Lại");
    const base = { customerId: c.customerId, voucherId: c.voucherId, kind: "voucher" };
    await db.insert(zaloMessages).values({
      ...base,
      toPhone: "0911222333",
      status: "sent",
      sentAt: new Date("2026-11-25T03:30:00Z"),
    });
    await db.insert(zaloMessages).values({ ...base, toPhone: "0911444555", status: "queued" });
    const state = await studentState(await customerRow(c.customerId), "2026-11", fakeStore().store);
    expect(state.vouchers.map((v) => v.zalo)).toEqual([{ phone: "0911444555" }]);
  });

  test("2 mã: mỗi thẻ theo giờ cấp, đọc số nhận tin Zalo và đơn của chính mã đó; chưa có tin thì lấy SĐT phụ huynh", async () => {
    const c = await insertCustomer(p, {
      fullName: "Bhds Hai Thẻ",
      phone: "0987654321",
      dob: "2015-03-04",
      parentPhone: "0912000111",
      status: "reviewed",
      banks: [
        { key: "A", status: "passed" },
        { key: "B", status: "passed" },
      ],
    });
    const first = await insertVoucher(c.id, c.rows.B);
    const [second] = await db
      .insert(vouchers)
      .values({
        customerId: c.id,
        customerBankId: c.rows.A,
        code: `ZZTEST-${c.id.slice(0, 8)}-2`,
        issuedAt: new Date("2026-11-21T03:00:00Z"),
      })
      .returning();
    const sentAt = new Date("2026-11-25T03:30:00Z");
    await db.insert(zaloMessages).values({
      customerId: c.id,
      voucherId: first.id,
      kind: "voucher",
      toPhone: "0933000222",
      status: "sent",
      sentAt,
    });
    const order = await createOrder(seller, second.id, form("student"), null, now);
    if (!order.ok) throw new Error(order.message);
    const state = await studentState(await customerRow(c.id), "2026-11", fakeStore().store);
    expect(state.vouchers.map((v) => [v.bankId, v.state, v.zalo])).toEqual([
      [p.bank.B, "issued", { phone: "0933000222" }],
      [p.bank.A, "ordered", { phone: "0912000111" }],
    ]);
  });
});

describe("công tắc Gửi đơn qua API PVI", () => {
  let admin: SessionUser;
  let fixer: SessionUser;
  const OFF = "API PVI đang tắt cho Tai nạn học sinh";
  beforeAll(async () => {
    admin = await makeActor("baohiem_route_admin", "admin");
    fixer = await makeActor("baohiem_route_fixer", "staff", ["insurance", "insurance_status"]);
  });
  const ofTestSchool = () =>
    db.select({ id: customers.id }).from(customers).where(eq(customers.schoolId, p.schoolId));
  // Mỗi ca bắt đầu với cả 3 loại gửi API và không còn đơn Chờ tạo của các ca trước, để đếm được số đơn bị chuyển.
  beforeEach(async () => {
    await setPviRoutes(ALL_API);
    await db
      .update(insuranceOrders)
      .set({ status: "cancelled" })
      .where(
        and(
          eq(insuranceOrders.status, "queued"),
          inArray(insuranceOrders.customerId, ofTestSchool()),
        ),
      );
  });
  const events = async (id: string) =>
    (
      await db
        .select()
        .from(insuranceOrderEvents)
        .where(eq(insuranceOrderEvents.orderId, id))
        .orderBy(insuranceOrderEvents.id)
    ).map((e) => [e.fromStatus, e.toStatus, e.userId, e.note]);
  const saveStudent = async (route: "api" | "manual") =>
    saveSettings(admin, { ...(await getSettings()), pviRouteStudent: route });

  test("loại tắt API: nhân viên tạo, học sinh tự lấy, cấp lại đều vào Chờ làm tay, ghi lý do, báo Đơn cần làm tay; loại bật vẫn Chờ tạo", async () => {
    await setPviRoutes({ ...ALL_API, student: "manual" });
    const staff = await ordered("student");
    const bike = await ordered("motorbike");
    expect((await orderRow(bike.id)).status).toBe("queued");
    const staffRow = await orderRow(staff.id);
    expect(staffRow.status).toBe("manual_queued");
    expect(await events(staff.id)).toEqual([[null, "manual_queued", seller.id, `Tạo đơn. ${OFF}`]]);

    const c = await issued();
    const claimed = await claimInsurance(
      await customerRow(c.customerId),
      c.code,
      form("student"),
      null,
      now,
    );
    if (!claimed.ok) throw new Error(claimed.message);
    expect(await events(claimed.id)).toEqual([
      [null, "manual_queued", null, `Học sinh tạo đơn. ${OFF}`],
    ]);

    await cancelOrder(seller, staff.id, "Sai tên", null);
    const again = await recreateOrder(seller, staff.id, form("student"), null, now);
    if (!again.ok) throw new Error(again.message);
    expect(await events(again.id)).toEqual([
      [null, "manual_queued", seller.id, `Cấp lại cho đơn ${staffRow.code}. ${OFF}`],
    ]);

    const sent = await db
      .select({ body: notifications.body, url: notifications.url })
      .from(notifications)
      .where(and(eq(notifications.userId, seller.id), eq(notifications.kind, "order_manual")));
    expect(sent).toContainEqual({
      body: `${staffRow.code} - Tạo đơn. ${OFF}`,
      url: `/insurance/${staff.id}`,
    });
    expect(sent.map((n) => n.url)).toContain(`/insurance/${claimed.id}`);
    expect(sent.map((n) => n.url)).not.toContain(`/insurance/${bike.id}`);
  });

  test("Quản trị tắt API: đơn Chờ tạo của loại đó sang Chờ làm tay lúc lưu; loại khác, đơn Đang tạo giữ nguyên; bật lại không đổi đơn làm tay", async () => {
    const fresh = await ordered("student");
    const sentBefore = await ordered("student");
    await set(sentBefore.id, { pviSentAt: now, pviAttempts: 2 });
    const busy = await ordered("student");
    await set(busy.id, { status: "creating" });
    const bike = await ordered("motorbike");
    // Lưu cài đặt chuyển mọi đơn Chờ tạo của loại bị tắt trong cả DB: DB local có đơn thật thì dừng, không chuyển đơn thật.
    const outside = await db
      .select({ code: insuranceOrders.code })
      .from(insuranceOrders)
      .where(
        and(
          eq(insuranceOrders.status, "queued"),
          eq(insuranceOrders.product, "student"),
          notInArray(insuranceOrders.customerId, ofTestSchool()),
        ),
      );
    expect(outside).toEqual([]);

    expect(await saveStudent("manual")).toEqual({ ok: true, moved: { student: 2 } });
    const status = async (o: { id: string }) => (await orderRow(o.id)).status;
    expect([
      await status(fresh),
      await status(sentBefore),
      await status(busy),
      await status(bike),
    ]).toEqual(["manual_queued", "manual_queued", "creating", "queued"]);
    expect((await events(fresh.id)).at(-1)).toEqual([
      "queued",
      "manual_queued",
      admin.id,
      "Tắt API PVI, chuyển sang làm tay",
    ]);
    expect((await events(sentBefore.id)).at(-1)?.[3]).toBe(
      "Tắt API PVI, chuyển sang làm tay. Đơn CÓ THỂ đã có trên PVI từ lượt gửi trước, tra PVI trước khi làm tay.",
    );
    const [audit] = await db
      .select({ detail: auditLog.detail })
      .from(auditLog)
      .where(and(eq(auditLog.userId, admin.id), eq(auditLog.action, "save_settings")))
      .orderBy(auditLog.id)
      .limit(1);
    const codes = [(await orderRow(fresh.id)).code, (await orderRow(sentBefore.id)).code];
    expect(((audit.detail as { movedToManual: string[] }).movedToManual ?? []).toSorted()).toEqual(
      codes.toSorted(),
    );
    const listed = await db
      .select({ body: notifications.body })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, seller.id),
          eq(notifications.kind, "order_manual"),
          eq(notifications.url, "/insurance?status=manual_queued"),
        ),
      );
    const body = listed.find((n) => codes.every((c) => n.body.includes(c)))?.body ?? "";
    expect(body).toStartWith("2 đơn: ");
    // Thông báo gộp nhiều đơn trỏ tới trang danh sách, bước dọn theo link của đơn không xoá được.
    await db.delete(notifications).where(eq(notifications.body, body));

    expect(await saveStudent("manual")).toEqual({ ok: true, moved: {} });
    expect(await saveStudent("api")).toEqual({ ok: true, moved: {} });
    expect(await status(fresh)).toBe("manual_queued");
  });

  test("loại tắt API: Gửi lại PVI và đặt Chờ tạo bằng tay bị từ chối; loại đang bật vẫn làm được", async () => {
    const student = await orderedManual("student");
    const bike = await orderedManual("motorbike");
    await setPviRoutes({ ...ALL_API, student: "manual" });
    for (const r of [
      await resendOrder(seller, student.id, null),
      await setOrderStatus(fixer, student.id, { from: "manual_queued", to: "queued" }, null),
    ])
      expect(r).toMatchObject({ ok: false, status: 409, message: `${OFF}.` });
    expect((await orderRow(student.id)).status).toBe("manual_queued");
    expect(await resendOrder(seller, bike.id, null)).toEqual({ ok: true });
  });
});

describe("Extension tạo đơn HSSV trên PVI 360", () => {
  const ids = async (actor: SessionUser, f: Record<string, string>) =>
    (await listPvi360Orders(actor, parseInsuranceFilters(f), 1)).rows.map((r) => r.id);
  const codeOf = async (id: string) => (await orderRow(id)).code;

  test("ghi Chờ duyệt: đơn Đang làm tay, lưu số đơn PVI, ghi dòng thời gian và nhật ký; Chờ duyệt hoàn thành được", async () => {
    const o = await orderedManual("student");
    const no = "26/21/03/HSGV/C000430";
    expect(await submitOrder(seller, o.id, no, null)).toMatchObject({ status: 409 });
    await takeOrder(seller, o.id, null);
    expect(await submitOrder(noRight, o.id, no, null)).toMatchObject({ status: 403 });
    expect(await submitOrder(seller, o.id, no, null)).toEqual({ ok: true });
    const row = await orderRow(o.id);
    expect([row.status, row.policyNumber, row.handledBy]).toEqual([
      "awaiting_approval",
      no,
      seller.id,
    ]);
    const [event] = await db
      .select()
      .from(insuranceOrderEvents)
      .where(eq(insuranceOrderEvents.orderId, o.id))
      .orderBy(desc(insuranceOrderEvents.createdAt))
      .limit(1);
    expect(event).toMatchObject({
      fromStatus: "manual_progress",
      toStatus: "awaiting_approval",
      userId: seller.id,
      note: `Đã tạo đơn trên PVI 360: ${no}`,
    });
    const [audit] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.targetId, o.id), eq(auditLog.action, "submit_insurance_order")));
    expect(audit.userId).toBe(seller.id);
    expect(await submitOrder(seller, o.id, no, null)).toMatchObject({ status: 409 });

    const s = fakeStore();
    expect(
      await finishOrder(p.manager, o.id, { ...photo, policyNumber: no }, null, s.store),
    ).toEqual({ ok: true });
    expect((await orderRow(o.id)).status).toBe("done");

    const other = await orderedManual("student");
    await takeOrder(seller, other.id, null);
    expect(await submitOrder(p.manager, other.id, "26/21/03/HSGV/C000433", null)).toEqual({
      ok: true,
    });
    expect((await orderRow(other.id)).status).toBe("awaiting_approval");
  });

  test("danh sách chỉ có đơn tai nạn học sinh Chờ làm tay và Đang làm tay, lọc được theo trạng thái", async () => {
    const queued = await orderedManual("student");
    const progress = await orderedManual("student");
    await takeOrder(seller, progress.id, null);
    const bike = await orderedManual("motorbike");
    const waiting = await ordered("student");
    await set(waiting.id, { status: "queued" });
    const [qc, pc] = [await codeOf(queued.id), await codeOf(progress.id)];

    expect(await ids(seller, { q: qc })).toEqual([queued.id]);
    expect(await ids(seller, { q: pc })).toEqual([progress.id]);
    expect(await ids(seller, { q: await codeOf(bike.id) })).toEqual([]);
    expect(await ids(seller, { q: await codeOf(waiting.id) })).toEqual([]);
    expect(await ids(seller, { q: qc, status: "manual_progress" })).toEqual([]);
    expect(await ids(seller, { q: pc, status: "manual_progress" })).toEqual([progress.id]);
    expect(await ids(seller, { q: pc, status: "manual_queued" })).toEqual([]);
    expect(await ids(noRight, { q: qc })).toEqual([]);

    const approval = await orderedManual("student");
    await takeOrder(seller, approval.id, null);
    await submitOrder(seller, approval.id, "26/21/03/HSGV/C000431", null);
    const ac = await codeOf(approval.id);
    expect(await ids(seller, { q: ac })).toEqual([approval.id]);
    expect(await ids(seller, { q: ac, status: "awaiting_approval" })).toEqual([approval.id]);
    expect(await ids(seller, { q: pc, status: "awaiting_approval" })).toEqual([]);
    const [sent] = (await listPvi360Orders(seller, parseInsuranceFilters({ q: ac }), 1)).rows;
    expect(sent).toMatchObject({
      status: "awaiting_approval",
      policyNumber: "26/21/03/HSGV/C000431",
    });

    const [row] = (await listPvi360Orders(seller, parseInsuranceFilters({ q: pc }), 1)).rows;
    expect(row).toMatchObject({
      code: pc,
      status: "manual_progress",
      fullName: "Bhds Trần Minh Anh",
      className: "11A3",
      schoolName: "THPT Bhds",
      startDate: "2026-11-26",
      endDate: "2027-11-26",
      handledBy: seller.id,
      handledByName: seller.fullName,
    });
  });

  test("chi tiết đơn cho extension: đủ ô tạo đơn PVI, CCCD theo quyền Xem CCCD", async () => {
    const o = await orderedManual("student");
    const detail = await pvi360Order(seller, o.id);
    expect(Object.keys(detail ?? {}).sort()).toEqual(
      [
        "address",
        "code",
        "dob",
        "endDate",
        "fee",
        "fullName",
        "gender",
        "handledBy",
        "id",
        "idNumber",
        "idNumberHidden",
        "parentName",
        "phone",
        "product",
        "startDate",
        "status",
        "sumInsured",
      ].sort(),
    );
    expect(detail).toMatchObject({
      id: o.id,
      product: "student",
      status: "manual_queued",
      fullName: "Bhds Trần Minh Anh",
      dob: "2000-05-15",
      gender: "female",
      parentName: "",
      idNumber: "",
      idNumberHidden: true,
      startDate: "2026-11-26",
      endDate: "2027-11-26",
      fee: 100_000,
      sumInsured: 50_000_000,
      handledBy: null,
    });
    expect(await pvi360Order(viewer, o.id)).toMatchObject({
      idNumber: ID_NUMBER,
      idNumberHidden: false,
    });
    expect(await pvi360Order(noRight, o.id)).toBeNull();
  });
});
