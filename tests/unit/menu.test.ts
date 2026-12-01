import { expect, test } from "bun:test";
import { menuFor } from "../../src/components/shell/menu";
import type { SessionUser } from "../../src/lib/types";

const staff: SessionUser = {
  id: "u",
  username: "u",
  fullName: "U",
  role: "staff",
  title: "",
  phone: null,
  permissions: [],
  managedBankIds: ["b1"],
};
const work = (user: SessionUser) =>
  menuFor(user)
    .find((g) => g.key === "work")
    ?.items.map((i) => [i.href, i.label]);

test("nhóm Nghiệp vụ có trang Ngân hàng ngay dưới Hồ sơ học sinh, theo quyền hồ sơ", () => {
  expect(work(staff)).toEqual([
    ["/customers", "Hồ sơ học sinh"],
    ["/customer-banks", "Ngân hàng"],
  ]);
  expect(work({ ...staff, role: "manager", managedBankIds: [] })?.slice(0, 2)).toEqual(work(staff));
  expect(work({ ...staff, managedBankIds: [] })).toBeUndefined();
});

test("trang Bảo hiểm chỉ hiện cho người có quyền Bảo hiểm", () => {
  const hrefs = (user: SessionUser) => menuFor(user).flatMap((g) => g.items.map((i) => i.href));
  expect(hrefs({ ...staff, permissions: ["insurance"] })).toContain("/insurance");
  expect(hrefs({ ...staff, permissions: ["vouchers"] })).not.toContain("/insurance");
  expect(hrefs({ ...staff, role: "manager" })).toContain("/insurance");
});

test("Mã voucher và Bảo hiểm nằm trong nhóm Nghiệp vụ, sau Ngân hàng; Cấu hình dữ liệu chỉ còn trang cấu hình", () => {
  const admin: SessionUser = { ...staff, role: "admin", managedBankIds: [] };
  expect(work(admin)).toEqual([
    ["/customers", "Hồ sơ học sinh"],
    ["/customer-banks", "Ngân hàng"],
    ["/vouchers", "Mã voucher"],
    ["/insurance", "Bảo hiểm"],
  ]);
  expect(
    menuFor(admin)
      .find((g) => g.key === "data")
      ?.items.map((i) => i.href),
  ).toEqual(["/schools", "/banks", "/banks/codes"]);
  expect(work({ ...staff, managedBankIds: [], permissions: ["vouchers"] })).toEqual([
    ["/vouchers", "Mã voucher"],
  ]);
});
