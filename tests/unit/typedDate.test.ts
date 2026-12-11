import { describe, expect, test } from "bun:test";
import {
  digitsOfIso,
  dobPickerStart,
  isoOfDigits,
  showDate,
  typedDigits,
} from "../../src/lib/typedDate";

describe("ô ngày gõ tay (chép DateField của mgst-app)", () => {
  test("chỉ giữ chữ số, tối đa 8", () => {
    expect(typedDigits("06/01/1996")).toBe("06011996");
    expect(typedDigits("0601199612")).toBe("06011996");
    expect(typedDigits("ab")).toBe("");
  });

  test("tự chèn dấu /, không thêm dấu / ở cuối để phím xoá xoá từng chữ số", () => {
    expect(showDate("")).toBe("");
    expect(showDate("0")).toBe("0");
    expect(showDate("06")).toBe("06");
    expect(showDate("060")).toBe("06/0");
    expect(showDate("0601")).toBe("06/01");
    expect(showDate("06011")).toBe("06/01/1");
    expect(showDate("06011996")).toBe("06/01/1996");
  });

  test("đủ 8 chữ số và là ngày có thật thì ra yyyy-mm-dd, còn lại ra chuỗi rỗng", () => {
    expect(isoOfDigits("06011996")).toBe("1996-01-06");
    expect(isoOfDigits("29022008")).toBe("2008-02-29");
    expect(isoOfDigits("0601199")).toBe("");
    expect(isoOfDigits("31022026")).toBe("");
    expect(isoOfDigits("29022009")).toBe("");
    expect(isoOfDigits("00012000")).toBe("");
    expect(isoOfDigits("01132000")).toBe("");
  });

  test("giá trị yyyy-mm-dd đổi lại ra chữ số để hiện trong ô", () => {
    expect(digitsOfIso("1996-01-06")).toBe("06011996");
    expect(digitsOfIso("")).toBe("");
  });

  test("lịch ngày sinh mở ở 01/01 của năm cách 15 năm", () => {
    expect(dobPickerStart("2026-12-11")).toBe("2011-01-01");
  });
});
