import { describe, expect, test } from "bun:test";
import { supportLines, supportText } from "../../src/lib/supportInfo";

const base = {
  customer: { id: "c1", fullName: "Võ Ngọc Hân", className: "11A1", status: "reviewed" as const },
  school: { id: "s1", name: "THPT Lê Quý Đôn", active: true },
};
const voucher = {
  code: "THPTLQD-VNH-11A1-M635",
  state: "issued" as const,
  message: "",
  certificate: null,
};

describe("thông tin hồ sơ trong hộp Hỗ trợ qua Zalo", () => {
  test("hồ sơ chưa có mã voucher: họ tên - lớp và trường", () => {
    expect(supportLines({ ...base, voucher: null })).toEqual([
      "Võ Ngọc Hân - 11A1",
      "THPT Lê Quý Đôn",
    ]);
  });

  test("hồ sơ có mã voucher: thêm dòng Mã voucher", () => {
    expect(supportLines({ ...base, voucher })).toEqual([
      "Võ Ngọc Hân - 11A1",
      "THPT Lê Quý Đôn",
      "Mã voucher THPTLQD-VNH-11A1-M635",
    ]);
  });

  test("hồ sơ đã có giấy chứng nhận: ghi Số giấy chứng nhận như thẻ bảo hiểm", () => {
    const certificate = { product: "Bảo hiểm", number: "GCN-001", url: "", downloadUrl: "" };
    expect(supportLines({ ...base, voucher: { ...voucher, certificate } }).at(-1)).toBe(
      "Số giấy chứng nhận GCN-001",
    );
  });

  test("câu sao chép nối các dòng trên một hàng", () => {
    expect(supportText(supportLines({ ...base, voucher }))).toBe(
      "Võ Ngọc Hân - 11A1 - THPT Lê Quý Đôn - Mã voucher THPTLQD-VNH-11A1-M635",
    );
  });
});
