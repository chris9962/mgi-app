import { describe, expect, test } from "bun:test";
import { supportLines, supportText } from "../../src/lib/supportInfo";

const base = {
  customer: { id: "c1", fullName: "Võ Ngọc Hân", className: "11A1", status: "reviewed" as const },
  school: { id: "s1", name: "THPT Lê Quý Đôn", active: true },
};
const voucher = {
  state: "issued" as const,
  zalo: { status: "sent" as const, phone: "0907039622", sentAt: null },
  issuing: null,
  certificate: null,
};

describe("thông tin hồ sơ trong hộp Hỗ trợ qua Zalo", () => {
  test("hồ sơ có hoặc chưa có mã voucher: họ tên - lớp và trường, không có mã voucher", () => {
    const lines = ["Võ Ngọc Hân - 11A1", "THPT Lê Quý Đôn"];
    expect(supportLines({ ...base, voucher: null })).toEqual(lines);
    expect(supportLines({ ...base, voucher })).toEqual(lines);
  });

  test("hồ sơ đã có giấy chứng nhận: ghi Số giấy chứng nhận như thẻ bảo hiểm", () => {
    const certificate = { product: "Bảo hiểm", number: "GCN-001", url: "", downloadUrl: "" };
    expect(supportLines({ ...base, voucher: { ...voucher, certificate } }).at(-1)).toBe(
      "Số giấy chứng nhận GCN-001",
    );
  });

  test("câu sao chép nối các dòng trên một hàng", () => {
    expect(supportText(supportLines({ ...base, voucher }))).toBe(
      "Võ Ngọc Hân - 11A1 - THPT Lê Quý Đôn",
    );
  });
});
