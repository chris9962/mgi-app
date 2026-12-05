import { describe, expect, test } from "bun:test";
import {
  certificateMessage,
  kindsFor,
  orderMessage,
  workerMessage,
  workerProblem,
  zaloMessage,
} from "../../src/lib/notifications";
import type { SessionUser } from "../../src/lib/types";

const user = (patch: Partial<SessionUser>): SessionUser => ({
  id: "u",
  username: "u",
  fullName: "U",
  role: "staff",
  title: "",
  phone: null,
  permissions: [],
  managedBankIds: [],
  ...patch,
});

describe("loại thông báo theo quyền", () => {
  test("Quản trị nhận mọi loại; Quản lý không nhận loại của Quản trị", () => {
    expect(kindsFor(user({ role: "admin" }))).toEqual([
      "order_manual",
      "pvi_call_failed",
      "certificate_overdue",
      "worker_down",
      "zalo_failed",
    ]);
    expect(kindsFor(user({ role: "manager" }))).toEqual(["order_manual", "zalo_failed"]);
  });

  test("Nhân viên: quyền Bảo hiểm nhận Đơn cần làm tay; được giao ngân hàng nhận Tin Zalo lỗi", () => {
    expect(kindsFor(user({ permissions: ["insurance"] }))).toEqual(["order_manual"]);
    expect(kindsFor(user({ managedBankIds: ["b"] }))).toEqual(["zalo_failed"]);
    expect(kindsFor(user({ permissions: ["vouchers"] }))).toEqual([]);
  });
});

describe("nội dung thông báo", () => {
  const order = (n: number) => ({ id: `id${n}`, code: `DH-${n}`, note: `ghi chú ${n}` });

  test("một đơn: mã và ghi chú, mở chi tiết đơn", () => {
    expect(orderMessage("order_manual", [order(1)], "/insurance?status=manual_queued")).toEqual({
      title: "Đơn cần làm tay",
      body: "DH-1 - ghi chú 1",
      url: "/insurance/id1",
    });
  });

  test("nhiều đơn trong một vòng: gộp một thông báo, liệt kê 5 mã, mở danh sách", () => {
    const orders = [1, 2, 3, 4, 5, 6, 7].map(order);
    expect(orderMessage("pvi_call_failed", orders, "/insurance")).toEqual({
      title: "Gọi PVI không được",
      body: "7 đơn: DH-1, DH-2, DH-3, DH-4, DH-5 và 2 đơn nữa",
      url: "/insurance",
    });
  });

  test("đơn chờ giấy chứng nhận: mỗi mốc một câu, mở Bảo hiểm lọc Đợi GCN", () => {
    expect(
      certificateMessage([
        { mark: 15, codes: ["DH-1", "DH-2"] },
        { mark: 10, codes: ["DH-3"] },
      ]),
    ).toEqual({
      title: "Đơn chờ giấy chứng nhận quá lâu",
      body: "2 đơn chờ giấy chứng nhận quá 15 phút: DH-1, DH-2. 1 đơn chờ giấy chứng nhận quá 10 phút: DH-3",
      url: "/insurance?status=awaiting_certificate",
    });
  });

  test("worker: các dòng nối bằng dấu chấm, mở Vận hành hệ thống", () => {
    expect(
      workerMessage(["Worker PVI không chạy từ 09:40", "Worker Zalo vừa khởi động lại 2 lần"]),
    ).toEqual({
      title: "Worker không chạy",
      body: "Worker PVI không chạy từ 09:40. Worker Zalo vừa khởi động lại 2 lần",
      url: "/ops",
    });
  });

  test("tin Zalo: một tin ghi tên và lỗi, nhiều tin ghi số tin và tên", () => {
    expect(zaloMessage([{ fullName: "NGUYEN VAN AN", error: "SĐT không có Zalo" }])).toEqual({
      title: "Tin Zalo cho phụ huynh lỗi",
      body: "NGUYEN VAN AN - Tin Zalo lỗi: SĐT không có Zalo",
      url: "/zalo?status=failed",
    });
    expect(
      zaloMessage([
        { fullName: "A", error: "x" },
        { fullName: "B", error: "y" },
      ]).body,
    ).toBe("2 tin Zalo lỗi: A, B");
  });
});

describe("tình trạng worker", () => {
  const now = new Date("2026-12-05T03:00:00Z");
  const running = { id: "c1", status: "running", restarts: 0, finishedAt: "0001-01-01T00:00:00Z" };

  test("đang chạy, không khởi động lại: không báo", () => {
    expect(workerProblem("mgi-bank-pvi", running, 0, now)).toBeNull();
  });

  test("dừng trong ngày ghi giờ, dừng ngày khác ghi cả ngày, giờ Việt Nam", () => {
    const stopped = { ...running, status: "exited", finishedAt: "2026-12-05T02:40:00.5Z" };
    expect(workerProblem("mgi-bank-pvi", stopped, 0, now)).toBe("Worker PVI không chạy từ 09:40");
    expect(
      workerProblem("mgi-bank-zalo", { ...stopped, finishedAt: "2026-12-03T16:00:00Z" }, 0, now),
    ).toBe("Worker Zalo không chạy từ 03/12/2026 23:00");
  });

  test("không có container, khởi động lại liên tục, vừa khởi động lại", () => {
    expect(workerProblem("mgi-bank-pvi", null, 0, now)).toBe("Worker PVI không có container");
    expect(workerProblem("mgi-bank-pvi", { ...running, status: "restarting" }, 0, now)).toBe(
      "Worker PVI đang khởi động lại liên tục",
    );
    expect(workerProblem("mgi-bank-zalo", running, 3, now)).toBe(
      "Worker Zalo vừa khởi động lại 3 lần",
    );
  });
});
