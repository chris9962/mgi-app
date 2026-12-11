import { describe, expect, test } from "bun:test";
import { supportLines, supportText } from "../../src/lib/supportInfo";

const base = {
  customer: { id: "c1", fullName: "Võ Ngọc Hân", className: "11A1", status: "reviewed" as const },
  school: { id: "s1", name: "THPT Lê Quý Đôn", active: true },
};
const voucher = {
  bankId: "b1",
  bankName: "VPBank",
  state: "issued" as const,
  zalo: { status: "sent" as const, phone: "0907039622", sentAt: null },
  issuing: null,
  certificate: null,
};
const certificate = (number: string) => ({ product: "Bảo hiểm", number, url: "", downloadUrl: "" });

describe("thông tin hồ sơ trong hộp Hỗ trợ qua Zalo", () => {
  test("hồ sơ có hoặc chưa có mã voucher: họ tên - lớp và trường, không có mã voucher", () => {
    const lines = ["Võ Ngọc Hân - 11A1", "THPT Lê Quý Đôn"];
    expect(supportLines({ ...base, vouchers: [] })).toEqual(lines);
    expect(supportLines({ ...base, vouchers: [voucher] })).toEqual(lines);
  });

  test("hồ sơ không có lớp: dòng đầu chỉ có họ tên, câu sao chép không có dấu gạch thừa", () => {
    const noClass = { ...base, customer: { ...base.customer, className: "" } };
    expect(supportLines({ ...noClass, vouchers: [] })).toEqual(["Võ Ngọc Hân", "THPT Lê Quý Đôn"]);
    expect(supportText(supportLines({ ...noClass, vouchers: [] }))).toBe(
      "Võ Ngọc Hân - THPT Lê Quý Đôn",
    );
  });

  test("mỗi mã đã có giấy chứng nhận ghi một dòng Số giấy chứng nhận như thẻ bảo hiểm", () => {
    const vouchers = [
      { ...voucher, certificate: certificate("GCN-001") },
      voucher,
      { ...voucher, certificate: certificate("GCN-002") },
    ];
    expect(supportLines({ ...base, vouchers }).slice(2)).toEqual([
      "Số giấy chứng nhận GCN-001",
      "Số giấy chứng nhận GCN-002",
    ]);
  });

  test("câu sao chép nối các dòng trên một hàng", () => {
    expect(supportText(supportLines({ ...base, vouchers: [voucher] }))).toBe(
      "Võ Ngọc Hân - 11A1 - THPT Lê Quý Đôn",
    );
  });
});
