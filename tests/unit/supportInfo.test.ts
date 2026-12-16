import { describe, expect, test } from "bun:test";
import { insuranceSupportText, supportLines, supportText } from "../../src/lib/supportInfo";

const base = {
  customer: { id: "c1", fullName: "Võ Ngọc Hân", className: "11A1", status: "reviewed" as const },
  school: { id: "s1", name: "THPT Lê Quý Đôn", active: true },
};
const voucher = {
  bankId: "b1",
  bankName: "VPBank",
  state: "issued" as const,
  zalo: { phone: "0907039622" },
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

// 5 mục và thứ tự theo tin trả lời tự động của Zalo OA Minh Group ST, đọc 2026-12-15.
describe("tin chép sẵn khi chưa nhận được voucher, bảo hiểm", () => {
  const state = { ...base, phone: "0907039622", parentPhone: "0905123456" };

  test("dưới 18 tuổi: đủ 5 mục, số của phụ huynh, ghi ngân hàng cấp mã", () => {
    expect(insuranceSupportText(state, voucher)).toBe(
      [
        "- Họ và tên học sinh: Võ Ngọc Hân",
        "- Đơn vị: 11A1",
        "- Trường đang học: THPT Lê Quý Đôn",
        "- Số điện thoại phụ huynh: 0905123456",
        "- Nội dung cần hỗ trợ: Chưa nhận được voucher - VPBank",
      ].join("\n"),
    );
  });

  test("đơn đang được cấp: nội dung cần hỗ trợ đổi sang bảo hiểm", () => {
    expect(insuranceSupportText(state, { ...voucher, state: "ordered" }).split("\n")[4]).toBe(
      "- Nội dung cần hỗ trợ: Chưa nhận được bảo hiểm - VPBank",
    );
  });

  test("đủ 18 tuổi không có số phụ huynh: ghi số của học sinh", () => {
    const text = insuranceSupportText({ ...state, parentPhone: null }, voucher);
    expect(text).toContain("- Số điện thoại học sinh: 0907039622");
    expect(text).not.toContain("phụ huynh");
  });

  test("hồ sơ không có lớp giữ dòng Đơn vị trống, mã không còn gắn ngân hàng thì không ghi ngân hàng", () => {
    const text = insuranceSupportText(
      { ...state, customer: { ...base.customer, className: "" } },
      { ...voucher, bankName: null },
    ).split("\n");
    expect(text[1]).toBe("- Đơn vị:");
    expect(text[4]).toBe("- Nội dung cần hỗ trợ: Chưa nhận được voucher");
  });
});
