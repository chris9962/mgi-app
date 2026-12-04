import { describe, expect, test } from "bun:test";
import { giftSlots } from "../../src/lib/giftSlots";

const A = { id: "a", name: "TPBank" };
const B = { id: "b", name: "LPBank" };
const C = { id: "c", name: "MBV" };
const claim = (bankId: string, n = 1) => ({ bankId, n });
const shape = (slots: ReturnType<typeof giftSlots<{ bankId: string; n: number }>>) =>
  slots.map((s) => [s.bankName, s.claim && `${s.claim.bankId}${s.claim.n}`]);

describe("quà theo thứ tự ngân hàng Đạt", () => {
  test("ngân hàng Đạt đầu không có quà; mỗi ngân hàng Đạt sau một quà", () => {
    expect(giftSlots([], [])).toEqual([]);
    expect(giftSlots([A], [])).toEqual([]);
    expect(shape(giftSlots([A, B, C], []))).toEqual([
      ["LPBank", null],
      ["MBV", null],
    ]);
  });

  test("quà đã khai nằm ở đúng ngân hàng của nó", () => {
    expect(shape(giftSlots([A, B, C], [claim("c")]))).toEqual([
      ["LPBank", null],
      ["MBV", "c1"],
    ]);
  });

  test("dòng khai cũ ở ngân hàng đầu tính là quà của ngân hàng đầu tiên còn trống", () => {
    expect(shape(giftSlots([A, B, C], [claim("a")]))).toEqual([
      ["LPBank", "a1"],
      ["MBV", null],
    ]);
    expect(shape(giftSlots([A, B, C], [claim("a"), claim("b", 2)]))).toEqual([
      ["LPBank", "b2"],
      ["MBV", "a1"],
    ]);
  });

  test("dòng khai của ngân hàng chưa Đạt chờ, không lấy chỗ quà của ngân hàng khác", () => {
    expect(shape(giftSlots([A, B], [claim("c")]))).toEqual([["LPBank", null]]);
  });
});
