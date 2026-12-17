import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import ExcelJS from "exceljs";
import { and, desc, eq } from "drizzle-orm";
import { cleanTestUsers, FAKE_WEBP, fakeStore, makeActor } from "./helpers";
import { insertCustomer, insertVoucher, setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import {
  auditLog,
  customers,
  insuranceOrderEvents,
  insuranceOrders,
  banks,
  photoChecks,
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
  takeOrder,
  toManual,
  updateOrder,
} from "../../src/server/insuranceOrders";
import { getOrder, listOrders, orderCertificate } from "../../src/server/insuranceList";
import { listVouchers } from "../../src/server/vouchers";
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
afterAll(cleanTestUsers);

describe("CCCD của học sinh", () => {
  const OTHER = "079210009999";
  const savedNumbers = async (o: { id: string; customerId: string }) => [
    (await orderRow(o.id)).idNumber,
    (await customerRow(o.customerId)).idNumber,
  ];
  const create = async (
    c: { customerId: string; voucherId: string },
    actor: SessionUser,
    patch: Record<string, unknown>,
  ) => {
    const r = await createOrder(actor, c.voucherId, form("student", patch), null, now);
    if (!r.ok) throw new Error(r.message);
    return { ...c, id: r.id };
  };

  test("nhập ở đơn thì lưu ở đơn và ở hồ sơ; chưa có số nào thì không tạo được đơn", async () => {
    const c = await issued();
    expect(
      await createOrder(seller, c.voucherId, form("student", { idNumber: undefined }), null, now),
    ).toMatchObject({ ok: false, status: 400, field: "idNumber" });
    const o = await create(c, seller, {});
    expect(await savedNumbers(o)).toEqual([ID_NUMBER, ID_NUMBER]);
  });

  test("học sinh tự nhận bảo hiểm thì số mới ghi đè số ở hồ sơ", async () => {
    const c = await issued();
    await db.update(customers).set({ idNumber: OTHER }).where(eq(customers.id, c.customerId));
    const r = await claimInsurance({ id: c.customerId }, c.code, form("student"), null, now);
    if (!r.ok) throw new Error(r.message);
    expect(await savedNumbers({ ...c, id: r.id })).toEqual([ID_NUMBER, ID_NUMBER]);
  });

  test("người không có quyền Xem CCCD: đơn dùng số đã lưu, số gửi kèm bị bỏ qua", async () => {
    const c = await issued();
    await db.update(customers).set({ idNumber: ID_NUMBER }).where(eq(customers.id, c.customerId));
    const o = await create(c, seller, { idNumber: OTHER });
    expect(await savedNumbers(o)).toEqual([ID_NUMBER, ID_NUMBER]);
    for (const idNumber of [undefined, OTHER])
      expect(await updateOrder(seller, o.id, form("student", { idNumber }), null, now)).toEqual({
        ok: true,
      });
    expect(await savedNumbers(o)).toEqual([ID_NUMBER, ID_NUMBER]);
  });

  test("người có quyền sửa số ở đơn thì hồ sơ theo số mới; sửa ô khác thì hồ sơ giữ nguyên", async () => {
    const o = await ordered("student");
    const edit = (idNumber: string) =>
      updateOrder(viewer, o.id, form("student", { idNumber }), null, now);
    expect(await edit(OTHER)).toEqual({ ok: true });
    expect(await savedNumbers(o)).toEqual([OTHER, OTHER]);
    await db.update(customers).set({ idNumber: ID_NUMBER }).where(eq(customers.id, o.customerId));
    expect(await edit(OTHER)).toEqual({ ok: true });
    expect(await savedNumbers(o)).toEqual([OTHER, ID_NUMBER]);
  });

  test("cấp lại đơn huỷ: người không có quyền không phải nhập, đơn mới lấy số ở hồ sơ", async () => {
    const o = await ordered("student");
    expect(await cancelOrder(seller, o.id, "Nhầm", null)).toEqual({ ok: true });
    await db.update(customers).set({ idNumber: OTHER }).where(eq(customers.id, o.customerId));
    expect((await getOrder(viewer, o.id))?.formIdNumber).toEqual({
      idNumber: OTHER,
      idNumberHidden: false,
    });
    const r = await recreateOrder(
      seller,
      o.id,
      form("student", { idNumber: undefined }),
      null,
      now,
    );
    if (!r.ok) throw new Error(r.message);
    expect(await savedNumbers({ ...o, id: r.id })).toEqual([OTHER, OTHER]);
  });

  test("chỉ người có quyền nhận được số; nhật ký, Excel, danh sách không có số với mọi người", async () => {
    const o = await ordered("student");
    expect(
      await updateOrder(viewer, o.id, form("student", { idNumber: OTHER }), null, now),
    ).toEqual({ ok: true });
    const q = parseVoucherFilters({ q: o.code });
    const views = async (actor: SessionUser) => ({
      order: JSON.stringify(await getOrder(actor, o.id)),
      voucher: JSON.stringify(await listVouchers(actor, q, 1)),
    });
    const [hidden, shown] = [await views(seller), await views(viewer)];
    expect([hidden.order.includes(OTHER), hidden.voucher.includes(OTHER)]).toEqual([false, false]);
    expect([shown.order.includes(OTHER), shown.voucher.includes(OTHER)]).toEqual([true, true]);
    const profile = async (actor: SessionUser) =>
      JSON.stringify(await getCustomerDetail(actor, o.customerId));
    expect((await profile(noRight)).includes(OTHER)).toBe(false);
    expect((await profile(viewer)).includes(OTHER)).toBe(true);
    expect((await profile(p.manager)).includes(OTHER)).toBe(true);

    const list = await listOrders(viewer, parseInsuranceFilters({ q: "Bhds Trần Minh Anh" }), 1);
    expect(JSON.stringify(list)).not.toContain(OTHER);
    const logs = await db.select().from(auditLog).where(eq(auditLog.targetId, o.id));
    expect(logs.length).toBe(2);
    for (const n of [ID_NUMBER, OTHER]) expect(JSON.stringify(logs)).not.toContain(n);
    const student = await customerRow(o.customerId);
    expect(JSON.stringify(await studentState(student, "2026-11", fakeStore().store))).not.toContain(
      OTHER,
    );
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
    expect([y.address, y.licensePlate, y.dob]).toEqual(["", "", "2000-05-15"]);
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
