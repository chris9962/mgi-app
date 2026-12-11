import { describe, expect, test } from "bun:test";
import {
  abbreviate,
  classPart,
  nameInitials,
  voucherCode,
  voucherExpiry,
  VOUCHER_ALPHABET,
  type VoucherInput,
} from "../../src/server/voucher";
import { formatDate } from "../../src/lib/dates";

const base: VoucherInput = {
  customerId: "8f2c0000-0000-4000-8000-000000000001",
  provinceCode: "80",
  wardCode: "25585",
  schoolName: "THPT Nguyễn Du",
  fullName: "Trần Minh Anh",
  className: "11A3",
};
const SECRET = "khoa-test";

describe("viết tắt", () => {
  test("tên trường có THPT: chỉ lấy chữ cái đầu của các từ sau THPT, gõ kiểu nào cũng ra một phần", () => {
    expect(abbreviate("THPT Nguyễn Du")).toBe("ND");
    expect(abbreviate("Trường THPT Nguyễn Du")).toBe("ND");
    expect(abbreviate("TRƯỜNG THPT NGUYỄN DU")).toBe("ND");
    expect(abbreviate("trường thpt nguyễn du")).toBe("ND");
    expect(abbreviate("THCS và THPT Nguyễn Văn Linh")).toBe("NVL");
    expect(abbreviate("THCS-THPT Nguyễn Văn Linh")).toBe("NVL");
    expect(abbreviate("THPT Chuyên Lê Quý Đôn")).toBe("CLQD");
  });

  test("tên trường không có THPT, hoặc không có từ nào sau THPT: chữ cái đầu mỗi từ", () => {
    expect(abbreviate("THCS  Lê Quý Đôn")).toBe("TLQD");
    expect(abbreviate("TRƯỜNG THCS LÊ QUÝ ĐÔN")).toBe("TTLQD");
    expect(abbreviate("Bệnh viện")).toBe("BV");
    expect(abbreviate("Đặng thị Ánh")).toBe("DTA");
    expect(abbreviate("Trường THPT")).toBe("TT");
  });

  test("họ tên học sinh luôn lấy chữ cái đầu mỗi từ, kể cả khi gõ viết hoa toàn bộ", () => {
    expect(nameInitials("Trần Minh Anh")).toBe("TMA");
    expect(nameInitials("TRẦN MINH ANH")).toBe("TMA");
    expect(nameInitials("Lê Thị NGỌC")).toBe("LTN");
    expect(nameInitials("  đỗ   văn  A ")).toBe("DVA");
  });

  test("mã voucher của học sinh gõ tên viết hoa vẫn dùng chữ cái đầu", () => {
    expect(voucherCode({ ...base, fullName: "TRẦN MINH ANH" }, SECRET)).toMatch(
      /^ND-TMA-11A3-[A-Z0-9]{4}$/,
    );
  });

  test("lớp viết hoa, bỏ khoảng trắng, chỉ giữ chữ và số", () => {
    expect(classPart("11a3")).toBe("11A3");
    expect(classPart(" 12 b 1 ")).toBe("12B1");
    expect(classPart("10-A/2")).toBe("10A2");
  });
});

describe("mã voucher", () => {
  test("lớp trống hoặc không có chữ, số: mã bỏ phần lớp, không có hai dấu gạch liền nhau", () => {
    for (const className of ["", "--"])
      expect(voucherCode({ ...base, className }, SECRET)).toMatch(/^ND-TMA-[A-Z0-9]{4}$/);
  });

  test("đúng dạng ví dụ thiết kế, 4 ký tự kiểm trong bảng chữ dễ đọc", () => {
    const code = voucherCode(base, SECRET);
    expect(code).toMatch(/^ND-TMA-11A3-[A-Z0-9]{4}$/);
    expect(VOUCHER_ALPHABET).toBe("23456789ABCDEFGHJKMNPQRSTUVWXYZ");
    for (const ch of code.slice(-4)) expect(VOUCHER_ALPHABET).toContain(ch);
  });

  test("cùng dữ liệu cùng mã; khác id, xã hay khoá thì ký tự kiểm khác", () => {
    const code = voucherCode(base, SECRET);
    expect(voucherCode({ ...base }, SECRET)).toBe(code);
    const others = [
      voucherCode({ ...base, customerId: "8f2c0000-0000-4000-8000-000000000002" }, SECRET),
      voucherCode({ ...base, wardCode: "25586" }, SECRET),
      voucherCode({ ...base, provinceCode: "79" }, SECRET),
      voucherCode(base, "khoa-khac"),
    ];
    for (const o of others) {
      expect(o.slice(0, -4)).toBe(code.slice(0, -4));
      expect(o).not.toBe(code);
    }
  });

  test("ký tự kiểm tính từ tên trường đầy đủ: hai tên trường cùng phần viết tắt ra ký tự kiểm khác", () => {
    const code = voucherCode(base, SECRET);
    const other = voucherCode({ ...base, schoolName: "Trường THPT Nguyễn Du" }, SECRET);
    expect(other.slice(0, -4)).toBe(code.slice(0, -4));
    expect(other).not.toBe(code);
  });

  test("lượt sinh lại khi trùng mã cho ký tự kiểm khác, lượt đầu giữ nguyên mã cũ", () => {
    const first = voucherCode(base, SECRET);
    expect(voucherCode(base, SECRET, 0)).toBe(first);
    const again = [1, 2, 3].map((n) => voucherCode(base, SECRET, n));
    expect(new Set([first, ...again]).size).toBe(4);
    for (const c of again) expect(c.slice(0, -4)).toBe(first.slice(0, -4));
    expect(voucherCode(base, SECRET, 1)).toBe(again[0]);
  });

  test("thiếu khoá thì không sinh mã", () => {
    expect(() => voucherCode(base, "")).toThrow();
  });

  test("bảng chữ không có 0, O, 1, I, L", () => {
    for (const ch of "0O1IL") expect(VOUCHER_ALPHABET).not.toContain(ch);
  });

  test("mã dài hơn 30 ký tự thì cắt bớt phần lớp cho đủ 30 ký tự", () => {
    const code = voucherCode(
      {
        ...base,
        schoolName: "THPT Nguyễn Văn Linh",
        fullName: "Tôn Nữ Hoàng Phương Thảo",
        className: "10CHUYENTIENGANH1",
      },
      SECRET,
    );
    expect(code).toHaveLength(30);
    expect(code).toMatch(/^NVL-TNHPT-10CHUYENTIENGAN-[A-Z0-9]{4}$/);
  });
});

describe("hạn dùng voucher", () => {
  // 00:30 ngày 01/12/2026 giờ Việt Nam: cộng theo ngày giờ Việt Nam, không theo UTC.
  const issued = new Date("2026-11-30T17:30:00Z");
  const expiry = (at: Date, count: number, unit: "year" | "month") =>
    formatDate(voucherExpiry(at, { count, unit }));

  test("cộng theo lịch: 1 năm ra cùng ngày năm sau, 6 tháng ra cùng ngày tháng thứ 6", () => {
    expect(expiry(issued, 1, "year")).toBe("01/12/2027");
    expect(expiry(issued, 2, "year")).toBe("01/12/2028");
    expect(expiry(issued, 6, "month")).toBe("01/06/2027");
    expect(expiry(issued, 13, "month")).toBe("01/01/2028");
  });

  test("tháng nhận không có ngày đó thì lấy ngày cuối tháng", () => {
    expect(expiry(new Date("2027-01-31T03:00:00Z"), 1, "month")).toBe("28/02/2027");
    expect(expiry(new Date("2028-02-29T03:00:00Z"), 1, "year")).toBe("28/02/2029");
  });
});
