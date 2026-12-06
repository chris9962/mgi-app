import { describe, expect, test } from "bun:test";
import { EXPORT_COLUMNS, EXPORT_SCREENS, pickedKeys } from "../../src/lib/exportColumns";

describe("cột chọn được ở hộp Xuất Excel", () => {
  test("mỗi trang có cột, khoá không trùng, cột nào cũng có nhóm", () => {
    for (const screen of EXPORT_SCREENS) {
      const keys = EXPORT_COLUMNS[screen].map((c) => c.key);
      expect(keys.length).toBeGreaterThan(0);
      expect(new Set(keys).size).toBe(keys.length);
      expect(EXPORT_COLUMNS[screen].every((c) => c.group && c.label)).toBe(true);
    }
  });

  test("không gửi cols thì lấy mọi cột", () => {
    expect(pickedKeys("schools", null)).toBeNull();
  });

  test("bỏ khoá lạ, xếp theo thứ tự khai, không theo thứ tự gửi", () => {
    expect(pickedKeys("schools", "customerCount,zz,name")).toEqual(["name", "customerCount"]);
  });

  test("gửi cols rỗng thì không còn cột nào", () => {
    expect(pickedKeys("schools", "")).toEqual([]);
    expect(pickedKeys("schools", "zz")).toEqual([]);
  });
});
