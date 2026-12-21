import { describe, expect, test } from "bun:test";
import { ClassForm } from "../../src/lib/classForm";

describe("form lớp", () => {
  test("bỏ khoảng trắng thừa ở đầu, cuối và giữa", () => {
    expect(ClassForm.parse({ name: "  10A1   chuyên " }).name).toBe("10A1 chuyên");
  });

  test("tên trống hay chỉ có khoảng trắng thì báo Nhập tên lớp", () => {
    for (const name of ["", "   ", undefined]) {
      const r = ClassForm.safeParse({ name });
      expect(r.success).toBe(false);
      expect(r.error?.issues[0].message).toBe("Nhập tên lớp");
    }
  });

  test("tối đa 30 ký tự, giới hạn tham số class_name của mẫu tin Zalo", () => {
    expect(ClassForm.safeParse({ name: "A".repeat(30) }).success).toBe(true);
    const r = ClassForm.safeParse({ name: "A".repeat(31) });
    expect(r.error?.issues[0].message).toBe("Tối đa 30 ký tự");
  });
});
