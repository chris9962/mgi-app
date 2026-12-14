import { expect, test } from "bun:test";
import { customerTabBadges } from "../../src/components/customers/customerTabBadges";

const claim = (paidAt: Date | null) => ({ paidAt });
const detail = (patch: Partial<Parameters<typeof customerTabBadges>[0]> = {}) => ({
  banks: [],
  gifts: { slots: [], banks: [] },
  vouchers: [],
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

test("Quà tặng: đếm quà của mã Công ty chuyển, quà của mã Ngân hàng tự chuyển và đơn bảo hiểm của mọi mã; chấm khi còn quà chưa chuyển", () => {
  const slots = [{ claim: claim(new Date()) }, { claim: null }];
  const paid = [{ paidAt: new Date() }];
  const vouchers = [
    { insurance: { id: "o1" }, zaloSends: [] },
    { insurance: null, zaloSends: [] },
    { insurance: { id: "o2" }, zaloSends: [] },
  ];
  expect(customerTabBadges(detail({ gifts: { slots, banks: paid }, vouchers })).gifts).toEqual({
    count: 5,
    waiting: null,
  });
  expect(
    customerTabBadges(detail({ gifts: { slots: [...slots, { claim: claim(null) }], banks: [] } }))
      .gifts,
  ).toEqual({ count: 3, waiting: "Có quà Chờ chuyển" });
  expect(
    customerTabBadges(detail({ gifts: { slots: [], banks: [...paid, { paidAt: null }] } })).gifts,
  ).toEqual({ count: 2, waiting: "Có quà Chờ chuyển" });
});

test("Tin nhắn Zalo: đếm mã có tin; chấm theo lần gửi mới nhất của mã khi Lỗi hoặc Đang gửi, Lỗi báo trước", () => {
  type Status = "queued" | "sent" | "failed";
  const zalo = (...sends: Status[][]) =>
    customerTabBadges(
      detail({
        vouchers: sends.map((s) => ({
          insurance: null,
          zaloSends: s.map((status) => ({ status })),
        })),
      }),
    ).zalo;
  expect(zalo(["sent"], [])).toEqual({ count: 1, waiting: null });
  expect(zalo(["sent"], ["queued"])).toEqual({ count: 2, waiting: "Tin Đang gửi" });
  expect(zalo(["queued"], ["failed"])).toEqual({ count: 2, waiting: "Tin Lỗi" });
  expect(zalo(["sent", "failed", "failed"])).toEqual({ count: 1, waiting: null });
  expect(zalo(["queued", "failed"], ["sent", "failed"])).toEqual({
    count: 2,
    waiting: "Tin Đang gửi",
  });
});
