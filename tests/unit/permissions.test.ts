import { describe, expect, test } from "bun:test";
import { can, customerScope, idNumberFor, ACTIONS } from "../../src/lib/permissions";
import type { SessionUser } from "../../src/lib/types";

const base: SessionUser = {
  id: "u",
  username: "u",
  fullName: "U",
  role: "staff",
  title: "",
  phone: null,
  permissions: [],
  managedBankIds: [],
};
const admin = { ...base, role: "admin" as const };
const manager = { ...base, role: "manager" as const };
const staff = { ...base, permissions: ["schools" as const], managedBankIds: ["b1", "b2"] };

describe("can", () => {
  test("Quản trị có mọi quyền", () => {
    for (const a of ACTIONS) expect(can(admin, a)).toBe(true);
  });

  test("Quản lý có mọi quyền trừ màn Hệ thống", () => {
    for (const a of ACTIONS) expect(can(manager, a)).toBe(a !== "system");
  });

  test("Nhân viên chỉ có quyền được cấp, không có Phân quyền và Hệ thống", () => {
    expect(can(staff, "schools")).toBe(true);
    expect(can(staff, "manage_banks")).toBe(false);
    expect(can(staff, "export_excel")).toBe(false);
    expect(can(staff, "users")).toBe(false);
    expect(can(staff, "system")).toBe(false);
    expect(can(staff, "delete_customers")).toBe(false);
  });

  test("Xem CCCD cấp riêng: quyền Bảo hiểm và Quản lý voucher không kèm theo", () => {
    const seller = { ...base, permissions: ["insurance" as const, "vouchers" as const] };
    const viewer = { ...base, permissions: ["view_id_number" as const] };
    expect(idNumberFor(seller, "079210001234")).toEqual({ idNumber: "", idNumberHidden: true });
    expect(idNumberFor(seller, null)).toEqual({ idNumber: "", idNumberHidden: false });
    for (const user of [viewer, manager, admin])
      expect(idNumberFor(user, "079210001234")).toEqual({
        idNumber: "079210001234",
        idNumberHidden: false,
      });
  });

  test("Sửa trạng thái đơn bảo hiểm cấp riêng, không đi kèm quyền Bảo hiểm", () => {
    const seller = { ...base, permissions: ["insurance" as const] };
    const fixer = { ...base, permissions: ["insurance" as const, "insurance_status" as const] };
    expect([can(seller, "insurance_status"), can(fixer, "insurance_status")]).toEqual([
      false,
      true,
    ]);
  });

  test("Nhân viên được giao ngân hàng thì vào được hồ sơ, chưa giao thì không", () => {
    expect(can(staff, "customers")).toBe(true);
    expect(can(base, "customers")).toBe(false);
  });
});

describe("customerScope", () => {
  test("Quản trị và Quản lý thấy toàn công ty", () => {
    expect(customerScope(admin)).toEqual({ all: true });
    expect(customerScope(manager)).toEqual({ all: true });
  });

  test("Nhân viên thấy hồ sơ có ngân hàng được giao", () => {
    expect(customerScope(staff)).toEqual({ all: false, bankIds: ["b1", "b2"] });
    expect(customerScope(base)).toEqual({ all: false, bankIds: [] });
  });
});

describe("quyền theo ngân hàng", () => {
  test("Quản lý ngân hàng sửa được mọi ngân hàng", async () => {
    const { canManageBank, canManageAnyBank } = await import("../../src/lib/permissions");
    const holder = { ...base, permissions: ["manage_banks" as const] };
    expect(canManageBank(holder, "bx")).toBe(true);
    expect(canManageAnyBank(holder)).toBe(true);
    expect(canManageBank(manager, "bx")).toBe(true);
  });

  test("Nhân viên được giao chỉ sửa ngân hàng của mình", async () => {
    const { canManageBank, canManageAnyBank } = await import("../../src/lib/permissions");
    expect(canManageBank(staff, "b1")).toBe(true);
    expect(canManageBank(staff, "b9")).toBe(false);
    expect(canManageAnyBank(staff)).toBe(true);
    expect(canManageAnyBank(base)).toBe(false);
  });
});

describe("hậu kiểm theo ngân hàng", () => {
  test("Quản trị, Quản lý hậu kiểm mọi ngân hàng; Nhân viên chỉ ngân hàng được giao, quyền Quản lý ngân hàng không mở hồ sơ", async () => {
    const { reviewsBank } = await import("../../src/lib/permissions");
    expect(reviewsBank(admin, "bx")).toBe(true);
    expect(reviewsBank(manager, "bx")).toBe(true);
    expect(reviewsBank(staff, "b1")).toBe(true);
    expect(reviewsBank(staff, "b9")).toBe(false);
    expect(reviewsBank({ ...base, permissions: ["manage_banks" as const] }, "bx")).toBe(false);
  });
});
