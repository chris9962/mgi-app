import { describe, expect, test } from "bun:test";
import { menuFor } from "../../src/components/shell/menu";
import { QA, isQaKey, qaFor, qaPosterKey, qaVideoKey, searchQa } from "../../src/lib/qa";
import type { SessionUser } from "../../src/lib/types";

const staff: SessionUser = {
  id: "u",
  username: "u",
  fullName: "U",
  role: "staff",
  title: "",
  phone: null,
  permissions: [],
  managedBankIds: [],
};
const ids = (user: SessionUser) => qaFor(user).map((q) => q.id);
const support = (user: SessionUser) =>
  menuFor(user)
    .find((g) => g.key === "support")
    ?.items.map((i) => [i.href, i.label]);

describe("trang Hỏi đáp", () => {
  test("7 câu theo thứ tự của phác thảo, mỗi câu có bước và clip riêng", () => {
    expect(QA.map((q) => q.question)).toEqual([
      "Làm sao duyệt hồ sơ học sinh?",
      "Làm sao đánh dấu ngân hàng đã chuyển quà?",
      "Làm sao tặng bảo hiểm cho học sinh?",
      "Học sinh nhắn Zalo OA xin vào lại hồ sơ thì làm sao?",
      "Làm sao xuất Excel chỉ một số cột?",
      "Làm sao thêm hướng dẫn mở tài khoản cho ngân hàng?",
      "Làm sao chọn hướng dẫn cho mã giới thiệu và sửa số tiền quà của ngân hàng?",
    ]);
    expect(new Set(QA.map((q) => q.id)).size).toBe(QA.length);
    for (const q of QA) {
      expect(q.steps.length).toBeGreaterThan(0);
      expect(isQaKey(qaVideoKey(q.id))).toBe(true);
      expect(isQaKey(qaPosterKey(q.id))).toBe(true);
      expect(q.poster).toBeGreaterThan(0);
    }
  });

  test("nhân viên chỉ thấy câu về trang mình mở được", () => {
    const banks = { ...staff, managedBankIds: ["b1"] };
    expect(ids(staff)).toEqual([]);
    expect(ids(banks)).toEqual([
      "review-customer",
      "student-login-link",
      "bank-guide",
      "code-guide",
    ]);
    expect(ids({ ...banks, permissions: ["vouchers"] })).toEqual([
      "review-customer",
      "gift-paid",
      "gift-insurance",
      "student-login-link",
      "bank-guide",
      "code-guide",
    ]);
    expect(ids({ ...staff, permissions: ["vouchers"] })).toEqual(["gift-insurance"]);
    expect(ids({ ...staff, permissions: ["export_excel"] })).toEqual(["export-columns"]);
    expect(ids({ ...staff, role: "manager" })).toEqual(QA.map((q) => q.id));
  });

  test("menu có nhóm Hỗ trợ, mục Hỏi đáp chỉ khi nhân viên thấy ít nhất một câu", () => {
    expect(support({ ...staff, managedBankIds: ["b1"] })).toEqual([["/qa", "Hỏi đáp"]]);
    expect(support(staff)).toBeUndefined();
    expect(menuFor({ ...staff, role: "admin" }).at(-1)?.key).toBe("support");
  });

  test("tìm theo câu hỏi và các bước, không phân biệt dấu, hoa thường, thứ tự từ", () => {
    const manager = { ...staff, role: "manager" as const };
    const found = (q: string) => searchQa(manager, q).map((q) => q.id);
    expect(found("")).toEqual(QA.map((q) => q.id));
    expect(found("  ")).toEqual(QA.map((q) => q.id));
    expect(found("bao hiem")).toEqual(["gift-insurance"]);
    expect(found("ZALO")).toEqual(["student-login-link"]);
    expect(found("excel cột")).toEqual(["export-columns"]);
    expect(found("tick")).toEqual(["export-columns"]);
    expect(found("khong dat")).toEqual(["review-customer"]);
    expect(found("excel zalo")).toEqual([]);
    expect(searchQa({ ...staff, permissions: ["export_excel"] }, "zalo")).toEqual([]);
  });

  test("khoá S3 chỉ nhận qa/<id>.mp4 và qa/<id>.webp", () => {
    expect(qaVideoKey("review-customer")).toBe("qa/review-customer.mp4");
    expect(qaPosterKey("review-customer")).toBe("qa/review-customer.webp");
    for (const key of ["qa/../x.mp4", "qa/Review.mp4", "qa/x.webm", "samples/x.mp4", "qa/.webp"])
      expect(isQaKey(key)).toBe(false);
  });
});
