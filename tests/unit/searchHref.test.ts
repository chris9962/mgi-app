import { describe, expect, test } from "bun:test";
import { searchHref } from "../../src/lib/searchHref";

describe("link tự tìm của ô tìm trang danh sách", () => {
  test("giữ bộ lọc đang chọn, thêm từ khoá đã cắt khoảng trắng hai đầu", () => {
    expect(searchHref("/customers", { passed: "1", bank: "a,b" }, "  nguyen van  ")).toBe(
      "/customers?passed=1&bank=a%2Cb&q=nguyen+van",
    );
  });

  test("ô trống hay chỉ có khoảng trắng thì bỏ q khỏi link", () => {
    expect(searchHref("/zalo", { status: "failed" }, "   ")).toBe("/zalo?status=failed");
    expect(searchHref("/schools", {}, "")).toBe("/schools");
  });
});
