import { describe, expect, test } from "bun:test";
import { FAIL_REASONS, ReviewForm } from "../../src/lib/reviewForm";

const issues = (body: Record<string, unknown>) =>
  (ReviewForm.safeParse(body).error?.issues ?? []).map((i) => [i.path.join("."), i.message]);

describe("lý do không đạt", () => {
  test("Không đạt mà không có lý do, lý do rỗng hay chỉ có dấu cách thì báo ở ô lý do", () => {
    for (const reason of [undefined, "", "   ", "\n"])
      expect([reason, issues({ result: "failed", expected: "pending", reason })]).toEqual([
        reason,
        [["reason", "Nhập lý do không đạt."]],
      ]);
  });

  test("lý do tối đa 500 ký tự sau khi bỏ dấu cách hai đầu; giữ xuống dòng", () => {
    const ok = ReviewForm.safeParse({
      result: "failed",
      expected: "pending",
      reason: `  ${"a".repeat(500)}  `,
    });
    expect(ok.data?.reason).toBe("a".repeat(500));
    expect(issues({ result: "failed", expected: "pending", reason: "a".repeat(501) })).toEqual([
      ["reason", "Lý do tối đa 500 ký tự"],
    ]);
    expect(
      ReviewForm.safeParse({ result: "failed", expected: "pending", reason: "Ảnh mờ\nThiếu ảnh" })
        .data?.reason,
    ).toBe("Ảnh mờ\nThiếu ảnh");
    expect(issues({ result: "failed", expected: "pending", reason: "Ảnh\tmờ" })).toEqual([
      ["reason", "Có ký tự không hợp lệ"],
    ]);
  });

  test("Đạt không cần lý do", () => {
    expect(issues({ result: "passed", expected: "pending" })).toEqual([]);
    expect(issues({ result: "passed", expected: "failed", reason: "" })).toEqual([]);
  });

  test("gợi ý nào cũng là lý do hợp lệ; ghép đủ các gợi ý vẫn dưới 500 ký tự", () => {
    for (const reason of FAIL_REASONS)
      expect([reason, issues({ result: "failed", expected: "pending", reason })]).toEqual([
        reason,
        [],
      ]);
    expect(FAIL_REASONS.join("; ").length).toBeLessThan(500);
  });
});
