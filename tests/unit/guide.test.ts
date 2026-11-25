import { describe, expect, test } from "bun:test";
import { GuideForm } from "../../src/lib/bankForm";
import { guideHtml } from "../../src/lib/guide";

describe("hướng dẫn đang lưu trong banks.guide", () => {
  test("bản cũ dạng mảng thành danh sách đánh số; chữ giống thẻ HTML vẫn là chữ", () => {
    expect(guideHtml(["Tải app", 'Nhập <b>mã</b> & bấm "Tiếp"'])).toBe(
      '<ol><li>Tải app</li><li>Nhập &lt;b&gt;mã&lt;/b&gt; &amp; bấm "Tiếp"</li></ol>',
    );
  });

  test("mảng rỗng, giá trị lạ thành chuỗi rỗng; phần tử không phải chữ bị bỏ", () => {
    for (const v of [[], null, undefined, {}, 3]) expect([v, guideHtml(v)]).toEqual([v, ""]);
    expect(guideHtml([1, "Tải app", null])).toBe("<ol><li>Tải app</li></ol>");
  });

  test("bản mới là HTML thì giữ nguyên", () => {
    const html = '<p><mark class="marker-yellow">Tải app</mark></p>';
    expect(guideHtml(html)).toBe(html);
  });
});

describe("nội dung hướng dẫn trong form", () => {
  const parse = (guide: unknown) =>
    GuideForm.safeParse({
      guide,
      slots: [{ name: "Ảnh một", sampleKey: null, checkName: false, checkCode: false }],
      seenSlotIds: [],
    });
  const issues = (guide: unknown) =>
    parse(guide).error?.issues.map((i) => [i.path.join("."), i.message]);

  test("giữ thẻ định dạng, bỏ khoảng trắng hai đầu", () => {
    const html = '<ol><li><strong>Tải</strong> <span style="color:#991b1b">app</span></li></ol>';
    expect(parse(` ${html} `).data?.guide).toBe(html);
  });

  test("tab và xuống dòng dán từ Word thành dấu cách", () => {
    expect(parse("<p>•\tTải\r\napp</p>").data?.guide).toBe("<p>• Tải  app</p>");
  });

  test("chỉ có thẻ và khoảng trắng thì lưu chuỗi rỗng", () => {
    for (const v of ["", "<p>&nbsp;</p>", "<p> </p><ol><li> </li></ol>", "<p><br></p>"])
      expect([v, parse(v).data?.guide]).toEqual([v, ""]);
  });

  test("tối đa 20.000 ký tự", () => {
    expect(parse("a".repeat(20_000)).success).toBe(true);
    expect(issues("a".repeat(20_001))).toEqual([["guide", "Hướng dẫn tối đa 20.000 ký tự"]]);
  });

  test("ký tự điều khiển khác tab và xuống dòng báo lỗi ở ô hướng dẫn", () => {
    expect(issues("<p>Tải\u0001app</p>")).toEqual([["guide", "Có ký tự không hợp lệ"]]);
  });

  test("không gửi hay gửi mảng bước kiểu cũ thì từ chối", () => {
    for (const v of [undefined, ["Tải app"]]) expect([v, parse(v).success]).toEqual([v, false]);
  });
});
