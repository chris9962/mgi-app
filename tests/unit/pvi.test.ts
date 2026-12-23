import { describe, expect, test } from "bun:test";
import { createHash, createHmac } from "node:crypto";
import type { PviConfig } from "../../src/server/pvi/config";
import { pviHmac, pviSign } from "../../src/server/pvi/client";
import {
  electricPayload,
  motorbikePayload,
  startDateFor,
  studentPayload,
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
  gender: null,
  parentName: "",
  idNumber: "",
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

  const student = {
    ...order,
    product: "student",
    insuredGroup: "0407",
    gender: "female",
    parentName: "Trần Văn Hùng",
    idNumber: "079210001234",
    fee: 100_000,
    sumInsured: 50_000_000,
  } as PviOrder;

  test("tai nạn học sinh: đủ trường bắt buộc của tài liệu, phụ huynh đứng tên mua", () => {
    const p = studentPayload(config, student, now);
    expect(p).toMatchObject({
      CpId: "CP",
      ma_gdich_doitac: order.id,
      ma_sanpham: "010301",
      ma_dd: "0407",
      ngay_batdau: "26/11/2026",
      thoihan_bh: "26/11/2027",
      StartTime: "10:10",
      EndTime: "10:09",
      khach_hang: "Trần Văn Hùng",
      NguoiMua_BH: "Trần Văn Hùng",
      Email: "gcn@example.com",
      sotien_bh: 50_000_000,
      tong_phi: 100_000,
      so_nguoi_tg: 1,
    });
    expect(p).not.toHaveProperty("HangMuc_BH");
    expect(p.NguoiDinhKem).toEqual([
      expect.objectContaining({
        ho_ten: "Trần Minh Anh",
        gioi_tinh: "Nữ",
        ngay_sinh: "01/05/2009",
        cmt_hc: "079210001234",
        quan_he: "Con",
        ma_ctrinh: "CT01",
        QuyenLoi_DinhKem: [{ ma_dkbh: "030202", mtn: 50_000_000, phi_bh: 100_000 }],
      }),
    ]);
    expect(p.Sign).toBe(
      createHmac("sha256", "KEY").update(`26/11/202626/11/2027${order.id}`, "utf8").digest("hex"),
    );
  });

  test("tai nạn học sinh: đủ 18 tuổi thì học sinh đứng tên mua, ô CCCD người mua vẫn trống", () => {
    const p = studentPayload(config, { ...student, parentName: "" }, now);
    // Ô này in ở trang 1 của giấy, app cho mọi người có quyền Bảo hiểm xem ảnh trang 1.
    expect(p.CMT_HC_NguoiMua_BH).toBe("");
    expect([p.khach_hang, p.NguoiMua_BH, p.NguoiDinhKem[0].quan_he]).toEqual([
      "Trần Minh Anh",
      "Trần Minh Anh",
      "Ban than",
    ]);
  });

  test("tai nạn học sinh: địa chỉ của đơn đi vào cả hai ô; đơn cũ không có địa chỉ thì ghép đơn vị và trường", () => {
    const sent = (patch: Partial<PviOrder>) => {
      const p = studentPayload(
        config,
        { ...student, className: "10A2", schoolName: "THPT A", ...patch },
        now,
      );
      return [p.dia_chi, p.NguoiDinhKem[0].dia_chi];
    };
    expect(sent({ address: "20 Trần Phú" })).toEqual(["20 Trần Phú", "20 Trần Phú"]);
    expect(sent({ address: "" })).toEqual(["10A2, THPT A", "10A2, THPT A"]);
  });

  test("tai nạn học sinh: ma_dd lấy nhóm đối tượng của đơn", () => {
    expect(studentPayload(config, { ...student, insuredGroup: "0408" }, now).ma_dd).toBe("0408");
  });

  test("tai nạn học sinh: thiếu ngày sinh, giới tính hoặc phí thì không gửi", () => {
    const build = (patch: Partial<PviOrder>) => () =>
      studentPayload(config, { ...student, ...patch }, now);
    expect(build({ dob: null })).toThrow("ngày sinh");
    expect(build({ gender: null })).toThrow("giới tính");
    expect(build({ fee: 0 })).toThrow("phí");
  });

  test("chữ ký HMAC_SHA256 khớp ví dụ trong tài liệu PVI, luôn là chữ thường", () => {
    const parts = ["01/01/2027", "31/12/2027", "HSSV202701010001"];
    const expected = "8bd068c655c7a046e29a93a7321d10294084c24465812733413bfaa622654aa5";
    expect(pviHmac({ ...config, key: "aaaaaa" }, parts)).toBe(expected);
    expect(pviHmac({ ...config, key: "aaaaaa", signUppercase: true }, parts)).toBe(expected);
  });

  test("chữ ký viết hoa khi cấu hình bật", () => {
    expect(pviSign({ ...config, signUppercase: true }, ["a"])).toBe(md5("KEYa").toUpperCase());
  });
});
