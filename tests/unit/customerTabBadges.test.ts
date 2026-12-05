import { expect, test } from "bun:test";
import { customerTabBadges } from "../../src/components/customers/customerTabBadges";

const claim = (paidAt: Date | null) => ({ paidAt });
const detail = (patch: Partial<Parameters<typeof customerTabBadges>[0]> = {}) => ({
  banks: [],
  gifts: { slots: [] },
  insurance: null,
  zalo: null,
  ...patch,
});

test("hồ sơ chưa có gì: các tab ghi (0), không có chấm", () => {
  expect(customerTabBadges(detail())).toEqual({
    banks: { count: 0, waiting: null },
    gifts: { count: 0, waiting: null },
    zalo: { count: 0, waiting: null },
  });
});

test("Ngân hàng: đếm mọi ngân hàng, chấm khi còn ngân hàng Chờ kiểm tra", () => {
  const banks = (...s: ("selected" | "pending" | "passed" | "failed")[]) =>
    s.map((status) => ({ status }));
  expect(customerTabBadges(detail({ banks: banks("passed", "failed", "selected") })).banks).toEqual(
    { count: 3, waiting: null },
  );
  expect(customerTabBadges(detail({ banks: banks("passed", "pending") })).banks).toEqual({
    count: 2,
    waiting: "Có ngân hàng Chờ kiểm tra",
  });
});

test("Quà tặng: đếm quà tiền đủ điều kiện cộng đơn bảo hiểm, chấm khi còn quà Chờ chuyển", () => {
  const slots = [{ claim: claim(new Date()) }, { claim: null }];
  expect(customerTabBadges(detail({ gifts: { slots } })).gifts).toEqual({
    count: 2,
    waiting: null,
  });
  expect(
    customerTabBadges(
      detail({ gifts: { slots: [...slots, { claim: claim(null) }] }, insurance: { id: "o" } }),
    ).gifts,
  ).toEqual({ count: 4, waiting: "Có quà Chờ chuyển" });
});

test("Tin nhắn Zalo: chấm khi tin Đang gửi hoặc Lỗi, tin Đã gửi thì không", () => {
  const zalo = (status: "queued" | "sent" | "failed") =>
    customerTabBadges(detail({ zalo: { status } })).zalo;
  expect(zalo("sent")).toEqual({ count: 1, waiting: null });
  expect(zalo("queued")).toEqual({ count: 1, waiting: "Tin Đang gửi" });
  expect(zalo("failed")).toEqual({ count: 1, waiting: "Tin Lỗi" });
});
