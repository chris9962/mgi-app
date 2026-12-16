import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { cleanTestUsers, makeActor } from "./helpers";
import { insertCustomer, setupProgram, type Program } from "./fixtures";
import { db } from "../../src/server/db/client";
import {
  auditLog,
  bankPhotoSlots,
  banks,
  customerBanks,
  customers,
  photoChecks,
  proofPhotos,
  vouchers,
} from "../../src/server/db/schema";
import {
  getCustomerDetail,
  photoForView,
  updateCustomerInfo,
} from "../../src/server/customerDetail";
import { CustomerEditForm } from "../../src/lib/customerForm";
import type { SessionUser } from "../../src/lib/types";

let p: Program;
let staffA: SessionUser;
let staffNone: SessionUser;

const key = () => `proofs/2026-11-05/${randomUUID()}.webp`;
const edit = (v: Partial<Record<string, string>> = {}) =>
  CustomerEditForm.parse({
    fullName: "Detail Trần Minh Anh",
    className: "11a3",
    phone: "0987654321",
    dob: "2000-01-01",
    ...v,
  });

async function submitted(fullName = "Detail Trần Minh Anh", phone = "0987654321") {
  const c = await insertCustomer(p, {
    fullName,
    phone,
    status: "pending_review",
    submittedAt: new Date(),
    banks: [
      { key: "A", status: "pending" },
      { key: "B", status: "pending" },
    ],
  });
  const [a] = await db
    .insert(proofPhotos)
    .values({ customerBankId: c.rows.A, slotId: p.slot.A, s3Key: key(), sizeBytes: 1000 })
    .returning({ id: proofPhotos.id });
  const [b] = await db
    .insert(proofPhotos)
    .values({ customerBankId: c.rows.B, slotId: p.slot.B, s3Key: key(), sizeBytes: 1000 })
    .returning({ id: proofPhotos.id });
  return { ...c, photoA: a.id, photoB: b.id };
}

const audits = (photoId: string) =>
  db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.action, "view_photo"), eq(auditLog.targetId, photoId)));

beforeAll(async () => {
  await cleanTestUsers();
  p = await setupProgram("detail", ["A", "B"]);
  staffA = await makeActor("detail_staff_a", "staff", [], [p.bank.A]);
  staffNone = await makeActor("detail_staff_none", "staff", [], []);
});
afterAll(cleanTestUsers);

describe("chi tiết hồ sơ", () => {
  test("ngoài phạm vi thì như không có", async () => {
    const c = await submitted();
    expect(await getCustomerDetail(staffNone, c.id)).toBeNull();
    expect(await getCustomerDetail(staffA, randomUUID())).toBeNull();
  });

  test("ngân hàng người xem quản có ảnh và ghi chú, ngân hàng khác chỉ có tên và trạng thái", async () => {
    const c = await submitted();
    const d = (await getCustomerDetail(staffA, c.id))!;
    expect(d.banks.map((b) => [b.slot, b.managed, b.status, b.photos.map((ph) => ph.id)])).toEqual([
      [1, true, "pending", [c.photoA]],
      [2, false, "pending", []],
    ]);
    const all = (await getCustomerDetail(p.manager, c.id))!;
    expect(all.banks.map((b) => b.photos.map((ph) => ph.id))).toEqual([[c.photoA], [c.photoB]]);
  });

  test("mỗi ngân hàng kèm khoá logo ở bảng banks, chưa có logo thì null", async () => {
    const logo = "logos/2026-12-03/3f2b9c1e-8a4d-4f6b-9c2e-1a2b3c4d5e6f.webp";
    await db.update(banks).set({ logoKey: logo }).where(eq(banks.id, p.bank.A));
    const c = await submitted();
    const d = (await getCustomerDetail(p.manager, c.id))!;
    expect(d.banks.map((b) => [b.slot, b.logoKey])).toEqual([
      [1, logo],
      [2, null],
    ]);
  });

  test("ngân hàng người xem không quản không trả ghi chú nội bộ và kết quả xác thực ảnh", async () => {
    const c = await submitted();
    await db
      .update(customerBanks)
      .set({ note: "Ghi chú của ngân hàng B" })
      .where(eq(customerBanks.id, c.rows.B));
    await db.insert(photoChecks).values({
      customerBankId: c.rows.B,
      status: "done",
      passed: 0,
      total: 1,
      result: [
        {
          slotId: p.slot.B,
          slotName: "Ảnh B",
          expected: "Detail Trần Minh Anh",
          passed: false,
          reason: "Họ tên",
        },
      ],
    });
    const d = (await getCustomerDetail(staffA, c.id))!;
    const other = d.banks.find((b) => b.slot === 2)!;
    expect([other.managed, other.note, other.check, other.slots]).toEqual([false, "", null, []]);
    expect(JSON.stringify(d)).not.toContain("Ghi chú của ngân hàng B");
    const all = (await getCustomerDetail(p.manager, c.id))!;
    expect([all.banks[1].note, all.banks[1].check?.total]).toEqual(["Ghi chú của ngân hàng B", 1]);
  });

  test("hồ sơ trùng cùng tên và SĐT phụ huynh; cùng tên khác SĐT phụ huynh thì không", async () => {
    const first = await submitted("Detail Trùng Tên");
    await submitted("Detail Trùng Tên", "0987000999");
    const second = await submitted("Detail Trùng Tên");
    const d = (await getCustomerDetail(p.manager, second.id))!;
    expect(d.duplicates.map((x) => x.id)).toEqual([first.id]);
  });
});

describe("xem ảnh", () => {
  test("Nhân viên không xem được ảnh ngân hàng khác", async () => {
    const c = await submitted();
    expect(await photoForView(staffA, c.photoB)).toMatchObject({ ok: false, status: 404 });
    expect(await photoForView(staffNone, c.photoA)).toMatchObject({ ok: false, status: 404 });
    expect((await audits(c.photoB)).length).toBe(0);
  });

  test("xem ảnh trả khoá ảnh, không ghi audit (chủ dự án chốt 2026-11-05)", async () => {
    const c = await submitted();
    const r = await photoForView(staffA, c.photoA);
    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.key.startsWith("proofs/")).toBe(true);
    await photoForView(p.manager, c.photoA);
    expect((await audits(c.photoA)).length).toBe(0);
  });
});

describe("sửa thông tin", () => {
  test("người quản một ngân hàng của hồ sơ sửa được, ghi lại name_search và audit", async () => {
    const c = await submitted();
    const r = await updateCustomerInfo(
      staffA,
      c.id,
      edit({
        fullName: "Detail Lê Thị Đào",
        className: "12 b1",
        phone: "0987 000 111",
        dob: "2015-03-04",
        parentPhone: "0912 345 678",
      }),
      null,
    );
    expect(r).toEqual({ ok: true });
    const [row] = await db.select().from(customers).where(eq(customers.id, c.id));
    expect([
      row.fullName,
      row.nameSearch,
      row.className,
      row.phone,
      row.dob,
      row.parentPhone,
    ]).toEqual([
      "Detail Lê Thị Đào",
      "detail le thi dao",
      "12 b1",
      "0987000111",
      "2015-03-04",
      "0912345678",
    ]);
    const [a] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "update_customer"), eq(auditLog.targetId, c.id)));
    expect(a.userId).toBe(staffA.id);
    expect(a.detail).toMatchObject({
      after: { dob: "2015-03-04", phone: "0987000111", parentPhone: "0912345678" },
    });
  });

  test("học sinh đã đủ 18 tuổi: hộp sửa không gửi SĐT phụ huynh, máy chủ giữ số đã khai", async () => {
    const c = await submitted("Detail Đủ Tuổi", "0987000222");
    await db.update(customers).set({ parentPhone: "0912345678" }).where(eq(customers.id, c.id));
    expect(
      await updateCustomerInfo(
        staffA,
        c.id,
        edit({ className: "12a2", phone: "0987000222" }),
        null,
      ),
    ).toEqual({ ok: true });
    const [row] = await db.select().from(customers).where(eq(customers.id, c.id));
    expect([row.className, row.parentPhone]).toEqual(["12a2", "0912345678"]);
  });

  test("sửa họ tên thì xếp lại lượt kiểm ảnh cho ngân hàng có khung kiểm họ tên", async () => {
    const c = await submitted();
    await db.insert(photoChecks).values({ customerBankId: c.rows.A, status: "pending" });
    await db
      .update(bankPhotoSlots)
      .set({ checkName: false, checkCode: true })
      .where(eq(bankPhotoSlots.id, p.slot.B));
    expect(
      await updateCustomerInfo(staffA, c.id, edit({ fullName: "Detail Tên Mới" }), null),
    ).toEqual({ ok: true });
    const rows = await db.select().from(photoChecks).where(eq(photoChecks.status, "pending"));
    expect(rows.filter((r) => r.customerBankId === c.rows.A).length).toBe(1);
    expect(rows.filter((r) => r.customerBankId === c.rows.B).length).toBe(0);
    await db
      .update(bankPhotoSlots)
      .set({ checkName: true, checkCode: false })
      .where(eq(bankPhotoSlots.id, p.slot.B));
  });

  test("hồ sơ đã có voucher thì không sửa được", async () => {
    const c = await submitted();
    await db
      .insert(vouchers)
      .values({ customerId: c.id, code: `ZZTEST-${randomUUID().slice(0, 8)}` });
    expect(
      await updateCustomerInfo(staffA, c.id, edit({ fullName: "Detail Không Được" }), null),
    ).toMatchObject({ ok: false, status: 409 });
    expect((await getCustomerDetail(staffA, c.id))!.canEdit).toBe(false);
    const [row] = await db.select().from(customers).where(eq(customers.id, c.id));
    expect(row.fullName).toBe("Detail Trần Minh Anh");
  });

  test("ngoài phạm vi trả 404", async () => {
    const c = await submitted();
    expect(await updateCustomerInfo(staffNone, c.id, edit(), null)).toMatchObject({
      ok: false,
      status: 404,
    });
  });
});
