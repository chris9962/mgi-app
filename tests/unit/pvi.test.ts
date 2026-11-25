import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import type { PviConfig } from "../../src/server/pvi/config";
import { pviSign } from "../../src/server/pvi/client";
import {
  electricPayload,
  motorbikePayload,
  startDateFor,
  type PviOrder,
} from "../../src/server/pvi/orders";
import { pviPeriod } from "../../src/server/pvi/period";

const config: PviConfig = {
  env: "test",
  cpId: "CP",
  key: "KEY",
  certificateEmail: "gcn@example.com",
  timeoutMs: 1000,
  signUppercase: false,
};
const md5 = (s: string) => createHash("md5").update(s, "utf8").digest("hex");
// 10:00 ngày 2026-11-25 giờ Việt Nam.
const now = new Date("2026-11-25T03:00:00Z");
const order = {
  id: "3f2b9c1e-8a4d-4f6b-9c2e-1a2b3c4d5e6f",
  product: "motorbike",
  startDate: "2026-11-26",
  endDate: "2027-11-26",
  fullName: "Trần Minh Anh",
  phone: "0987654321",
  address: "12 Lê Lợi",
  dob: "2009-05-01",
  licensePlate: "84B1-12345",
  vehicleType: "1002",
  chassisNumber: "",
  engineNumber: "",
  householdSize: 4,
  fee: 100_000,
  sumInsured: 40_000_000,
} as PviOrder;

describe("hiệu lực gửi PVI", () => {
  test("giờ bắt đầu là giờ chạy cộng số phút, kết thúc lùi một phút; qua nửa đêm chỉ giờ đổi", () => {
    expect(
      pviPeriod({ startDate: "2026-11-26", endDate: "2027-11-26", minutesAhead: 20, now }),
    ).toEqual({
      startDate: "26/11/2026",
      startTime: "10:20",
      endDate: "26/11/2027",
      endTime: "10:19",
    });
    expect(
      pviPeriod({
        startDate: "2026-11-26",
        endDate: "2027-11-26",
        minutesAhead: 20,
        now: new Date("2026-11-25T16:50:00Z"),
      }),
    ).toMatchObject({ startDate: "26/11/2026", startTime: "00:10", endTime: "00:09" });
  });

  test("đơn chờ qua đêm bắt đầu từ ngày gửi, ngày tương lai giữ nguyên", () => {
    expect(startDateFor({ startDate: "2026-11-20", endDate: "2027-11-20" }, now)).toBe(
      "2026-11-25",
    );
    expect(startDateFor({ startDate: "2026-11-26", endDate: "2027-11-26" }, now)).toBe(
      "2026-11-26",
    );
    // 23:30 UTC ngày 24 là ngày 25 giờ Việt Nam.
    expect(
      startDateFor(
        { startDate: "2026-11-24", endDate: "2027-11-24" },
        new Date("2026-11-24T23:30:00Z"),
      ),
    ).toBe("2026-11-25");
  });
});

describe("dữ liệu gửi PVI", () => {
  test("xe máy: học sinh đứng tên chủ xe, chữ ký đúng thứ tự, mã giao dịch là mã đơn", () => {
    const p = motorbikePayload(config, order, now);
    expect(p).toMatchObject({
      ma_giaodich: order.id,
      ten_chuxe: "Trần Minh Anh",
      bien_kiemsoat: "84B1-12345",
      loai_xe: "1002",
      ngay_dau: "26/11/2026 10:20",
      ngay_cuoi: "26/11/2027 10:19",
    });
    expect(p.Sign).toBe(md5("KEY84B1-12345gcn@example.com09876543212701002"));
  });

  test("tai nạn điện: học sinh là người tham gia, phí và số tiền bảo hiểm lấy từ đơn", () => {
    const p = electricPayload(config, { ...order, product: "electric" }, now);
    expect(p.list_nguoithamgia).toEqual([
      expect.objectContaining({ ten_khach: "Trần Minh Anh", ngay_sinh: "01/05/2009" }),
    ]);
    expect([p.tong_phi, p.sotien_bh, p.SoNguoi_HoKhau]).toEqual(["100000", 40_000_000, 4]);
    expect(p.Sign).toBe(md5(`KEY26/11/202626/11/2027${order.id}gcn@example.com40000000100000`));
  });

  test("thiếu ô bắt buộc thì báo lỗi trước khi gọi PVI", () => {
    expect(() => motorbikePayload(config, { ...order, licensePlate: " " }, now)).toThrow("biển số");
    expect(() => motorbikePayload(config, { ...order, vehicleType: "9" }, now)).toThrow("loại xe");
    expect(() => electricPayload(config, { ...order, dob: null }, now)).toThrow("ngày sinh");
    expect(() => electricPayload(config, { ...order, householdSize: 0 }, now)).toThrow(
      "số thành viên",
    );
    expect(() => electricPayload(config, { ...order, fee: 0 }, now)).toThrow("phí");
  });

  test("chữ ký viết hoa khi cấu hình bật", () => {
    expect(pviSign({ ...config, signUppercase: true }, ["a"])).toBe(md5("KEYa").toUpperCase());
  });
});
