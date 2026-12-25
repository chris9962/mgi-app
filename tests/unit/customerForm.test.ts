import { afterAll, beforeAll, describe, expect, setSystemTime, test } from "bun:test";
import type { ZodType } from "zod";
import {
  BankChoiceForm,
  CustomerEditForm,
  CustomerForm,
  CustomerSelfEditForm,
  GuideProgressForm,
  PhotoTargetForm,
  isUnder18,
  needsParentPhone,
  voucherPhone,
} from "../../src/lib/customerForm";

const UUID = "3f2b9c1e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
const VALID = {
  schoolId: UUID,
  fullName: "Trần Minh Anh",
  className: "11A3",
  phone: "0987654321",
  dob: "2000-01-01",
  consent: true,
};
// Câu báo lỗi tiếng Việt luôn có ít nhất một chữ có dấu; câu mặc định của zod ("Invalid input...") thì không.
const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

const messages = (schema: ZodType, input: unknown) =>
  schema.safeParse(input).error?.issues.map((i) => i.message) ?? [];

describe("câu báo lỗi của form học sinh", () => {
  const cases: [string, ZodType, unknown][] = [
    ["body rỗng", CustomerForm, null],
    ["thiếu trường", CustomerForm, {}],
    ["id trường sai", CustomerForm, { ...VALID, schoolId: "abc" }],
    ["họ tên là số", CustomerForm, { ...VALID, fullName: 123 }],
    ["SĐT phụ huynh là số", CustomerForm, { ...VALID, phone: 987654321 }],
    ["đơn vị quá dài", CustomerForm, { ...VALID, className: "A".repeat(31) }],
    ["thiếu đồng ý", CustomerForm, { ...VALID, consent: undefined }],
    ["đồng ý là false", CustomerForm, { ...VALID, consent: false }],
    ["chọn ngân hàng: body rỗng", BankChoiceForm, null],
    ["chọn ngân hàng: id sai", BankChoiceForm, { bankIds: ["x"] }],
    ["chọn ngân hàng: 51 ngân hàng", BankChoiceForm, { bankIds: Array(51).fill(UUID) }],
    ["nộp ảnh: thiếu hết", PhotoTargetForm, {}],
    ["nộp ảnh: khung sai", PhotoTargetForm, { customerBankId: UUID, slotId: "y" }],
    ["nộp ảnh: không phải chuỗi", PhotoTargetForm, { customerBankId: null, slotId: 5 }],
    ["bước hướng dẫn: thiếu hết", GuideProgressForm, {}],
    ["bước hướng dẫn: id sai", GuideProgressForm, { customerBankId: "x", step: "video" }],
    ["bước hướng dẫn: bước lạ", GuideProgressForm, { customerBankId: UUID, step: "photos" }],
  ];
  for (const [name, schema, input] of cases) {
    test(`${name}: mọi câu báo lỗi là tiếng Việt`, () => {
      const list = messages(schema, input);
      expect(list.length).toBeGreaterThan(0);
      for (const m of list) expect(m).toMatch(VIETNAMESE);
    });
  }
});

describe("ghi bước hướng dẫn đã làm", () => {
  test("nhận đúng bốn bước: xem hết video, bấm Mở link QR, sao chép Mã giới thiệu, sao chép Mã DAO SALE", () => {
    for (const step of ["video", "link", "referralCode", "daoSale"] as const)
      expect(GuideProgressForm.parse({ customerBankId: UUID, step })).toEqual({
        customerBankId: UUID,
        step,
      });
  });
});

describe("ô Đơn vị: Ấp | lớp", () => {
  test("bỏ trống hoặc chỉ có khoảng trắng: 3 form đều qua, lưu chuỗi rỗng", () => {
    for (const className of ["", "   "]) {
      expect(CustomerForm.parse({ ...VALID, className }).className).toBe("");
      expect(CustomerEditForm.parse({ ...VALID, className }).className).toBe("");
      expect(CustomerSelfEditForm.parse({ ...VALID, className }).className).toBe("");
    }
  });

  test("giữ đúng chữ đã gõ, chỉ gộp dấu cách thừa, tối đa 30 ký tự", () => {
    const unit = (className: string) => CustomerForm.parse({ ...VALID, className }).className;
    expect(unit("  Ấp  Phú Hoà ")).toBe("Ấp Phú Hoà");
    expect(unit("11a3")).toBe("11a3");
    expect(unit("1".repeat(30))).toBe("1".repeat(30));
    expect(messages(CustomerForm, { ...VALID, className: "1".repeat(31) })).toEqual([
      "Tối đa 30 ký tự",
    ]);
  });
});

describe("ký tự điều khiển", () => {
  test("NUL và ký tự điều khiển trong họ tên, lớp bị từ chối", () => {
    for (const bad of [
      { fullName: "Trần\u0000Anh" },
      { className: "11A\u0000" },
      { fullName: "An\u007f" },
    ]) {
      const r = CustomerForm.safeParse({ ...VALID, ...bad });
      expect(r.success).toBe(false);
      expect(r.error!.issues[0].message).toMatch(VIETNAMESE);
    }
  });

  test("tab và xuống dòng trong họ tên thành dấu cách", () => {
    expect(CustomerForm.parse({ ...VALID, fullName: "Trần\tMinh\nAnh" }).fullName).toBe(
      "Trần Minh Anh",
    );
  });
});

describe("tuổi tính tới ngày khai", () => {
  test("chưa tới sinh nhật lần thứ 18 là dưới 18 tuổi, đúng ngày sinh nhật là đủ 18 tuổi", () => {
    expect(isUnder18("2008-12-11", "2026-12-10")).toBe(true);
    expect(isUnder18("2008-12-10", "2026-12-10")).toBe(false);
    expect(isUnder18("2000-01-01", "2026-12-10")).toBe(false);
    expect(isUnder18("2010-06-01", "2026-12-10")).toBe(true);
  });
  test("sinh 29/02: năm không nhuận đủ 18 tuổi từ 01/03", () => {
    expect(isUnder18("2008-02-29", "2026-02-28")).toBe(true);
    expect(isUnder18("2008-02-29", "2026-03-01")).toBe(false);
  });
});

describe("ngày sinh và SĐT phụ huynh theo tuổi", () => {
  // Giờ Việt Nam 2026-12-10 10:00.
  beforeAll(() => setSystemTime(new Date("2026-12-10T03:00:00Z")));
  afterAll(() => setSystemTime());

  const forms: [string, ZodType][] = [
    ["form khai", CustomerForm],
    ["form học sinh tự sửa", CustomerSelfEditForm],
    ["form nhân viên sửa", CustomerEditForm],
  ];
  const issues = (schema: ZodType, input: unknown) =>
    schema.safeParse(input).error?.issues.map((i) => [String(i.path[0]), i.message]) ?? [];

  for (const [name, schema] of forms) {
    test(`${name}: dưới 18 tuổi thiếu SĐT phụ huynh thì báo lỗi ở ô SĐT phụ huynh`, () => {
      expect(issues(schema, { ...VALID, dob: "2008-12-11" })).toEqual([
        ["parentPhone", "SĐT phải có 10 số, bắt đầu bằng 0."],
      ]);
      expect(issues(schema, { ...VALID, dob: "2008-12-11", parentPhone: "0912" })).toEqual([
        ["parentPhone", "SĐT phải có 10 số, bắt đầu bằng 0."],
      ]);
    });
    test(`${name}: dưới 18 tuổi lưu SĐT phụ huynh đã bỏ dấu cách, dấu chấm`, () => {
      const r = schema.safeParse({ ...VALID, dob: "2008-12-11", parentPhone: "0912 345.678" });
      expect((r.data as { parentPhone: string | null }).parentPhone).toBe("0912345678");
    });
    test(`${name}: đủ 18 tuổi thì không lưu SĐT phụ huynh dù form gửi lên`, () => {
      const r = schema.safeParse({ ...VALID, dob: "2008-12-10", parentPhone: "0912345678" });
      expect((r.data as { parentPhone: string | null }).parentPhone).toBeNull();
      const blank = schema.safeParse({ ...VALID, dob: "2008-12-10", parentPhone: "" });
      expect((blank.data as { parentPhone: string | null }).parentPhone).toBeNull();
    });
    test(`${name}: ngày sinh bắt buộc, đúng dạng, trước ngày khai`, () => {
      expect(issues(schema, { ...VALID, dob: undefined })).toEqual([["dob", "Nhập ngày sinh"]]);
      expect(issues(schema, { ...VALID, dob: "" })).toEqual([["dob", "Nhập ngày sinh"]]);
      expect(issues(schema, { ...VALID, dob: "2008-02-30" })).toEqual([["dob", "Nhập ngày sinh"]]);
      expect(issues(schema, { ...VALID, dob: "2026-12-10" })).toEqual([
        ["dob", "Ngày sinh phải trước ngày nhập"],
      ]);
    });
  }

  test("form hiện ô SĐT phụ huynh khi ngày sinh hợp lệ và dưới 18 tuổi tới ngày hiện tại", () => {
    expect(needsParentPhone("2008-12-11")).toBe(true);
    expect(needsParentPhone("2008-12-10")).toBe(false);
    expect(needsParentPhone("")).toBe(false);
    expect(needsParentPhone("2008-02-30")).toBe(false);
  });

  test("thiếu SĐT phụ huynh báo cùng lượt với lỗi ô khác", () => {
    expect(issues(CustomerForm, { ...VALID, fullName: " ", dob: "2008-12-11" })).toEqual([
      ["fullName", "Nhập họ và tên"],
      ["parentPhone", "SĐT phải có 10 số, bắt đầu bằng 0."],
    ]);
  });
});

describe("SĐT nhận tin mã voucher", () => {
  test("tuổi tính lúc gửi: dưới 18 tuổi gửi SĐT phụ huynh, đủ 18 tuổi gửi SĐT của học sinh", () => {
    const c = { phone: "0987654321", parentPhone: "0912345678", dob: "2008-12-11" };
    expect(voucherPhone(c, "2026-12-10")).toBe("0912345678");
    expect(voucherPhone(c, "2026-12-11")).toBe("0987654321");
    expect(voucherPhone({ ...c, parentPhone: null }, "2026-12-10")).toBe("0987654321");
  });
});
