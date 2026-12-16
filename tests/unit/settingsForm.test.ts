import { describe, expect, test } from "bun:test";
import {
  DEFAULT_CONFIRM_MESSAGE,
  DEFAULT_THANKS_TEXT,
  renderConfirmMessage,
  SettingsForm,
} from "../../src/lib/settingsForm";

const parse = (patch: Record<string, unknown>) => SettingsForm.safeParse({ zaloUrl: "", ...patch });
const messages = (patch: Record<string, unknown>) =>
  parse(patch).error?.issues.map((i) => i.message);

describe("mẫu tin nhắn xác nhận mua", () => {
  test("điền mã vào mẫu", () => {
    expect(renderConfirmMessage(DEFAULT_CONFIRM_MESSAGE, "PVI-KX-0420-TEST")).toBe(
      "Tôi xác nhận mua bảo hiểm PVI. Mã voucher: PVI-KX-0420-TEST",
    );
  });

  test("không gửi thì dùng mẫu mặc định; mẫu phải có {MA_VOUCHER}", () => {
    expect(parse({}).data?.confirmMessage).toBe(DEFAULT_CONFIRM_MESSAGE);
    expect(messages({ confirmMessage: "Tôi xác nhận mua" })).toEqual([
      "Mẫu tin nhắn phải có {MA_VOUCHER}",
    ]);
    expect(messages({ confirmMessage: "  " })).toEqual(["Nhập mẫu tin nhắn"]);
  });

  test("từ chối biến lạ, dấu ngoặc lẻ, xuống dòng, ký tự điều khiển", () => {
    expect(messages({ confirmMessage: "{MAVOUCHER}" })).toEqual([
      "Mẫu tin nhắn có biến không có thật: {MAVOUCHER}",
    ]);
    expect(messages({ confirmMessage: "{MA_VOUCHER} {" })).toEqual([
      "Mẫu tin nhắn có dấu ngoặc { } lẻ",
    ]);
    expect(messages({ confirmMessage: "Một\nhai {MA_VOUCHER}" })).toEqual([
      "Mẫu tin nhắn viết trên một dòng",
    ]);
    for (const bad of ["Ma\t{MA_VOUCHER}", "Ma \u0001{MA_VOUCHER}", "Ma \ud83c{MA_VOUCHER}"])
      expect([bad, messages({ confirmMessage: bad })]).toEqual([bad, ["Có ký tự không hợp lệ"]]);
  });
});

describe("cài đặt khác", () => {
  test("mã mẫu tin ZBS chỉ gồm chữ số, được để trống", () => {
    expect(parse({ zaloTemplateId: " 204817 " }).data?.zaloTemplateId).toBe("204817");
    expect(parse({ zaloTemplateId: "" }).success).toBe(true);
    expect(parse({ zaloTemplateId: "ABC" }).success).toBe(false);
  });

  test("hạn dùng voucher: mặc định 1 năm, số nguyên từ 1 tới 99, đơn vị năm hoặc tháng", () => {
    expect(parse({}).data).toMatchObject({ voucherValidFor: "1", voucherValidUnit: "year" });
    expect(parse({ voucherValidFor: " 6 ", voucherValidUnit: "month" }).data).toMatchObject({
      voucherValidFor: "6",
      voucherValidUnit: "month",
    });
    for (const bad of ["0", "100", "1.5", "-1", "", "a"])
      expect([bad, messages({ voucherValidFor: bad })]).toEqual([
        bad,
        ["Hạn dùng là số từ 1 tới 99"],
      ]);
    expect(messages({ voucherValidUnit: "day" })).toEqual(["Chọn năm hoặc tháng"]);
  });

  test("link Zalo OA phải là http(s), không dấu cách, tối đa 500 ký tự", () => {
    expect(parse({ zaloOaUrl: "zalo.me/oa" }).success).toBe(false);
    expect(parse({ zaloOaUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(parse({ zaloOaUrl: "https://zalo.me/ oa" }).success).toBe(false);
    expect(parse({ zaloOaUrl: `https://zalo.me/${"a".repeat(500)}` }).success).toBe(false);
    expect(parse({ zaloOaUrl: " https://zalo.me/1234 " }).data?.zaloOaUrl).toBe(
      "https://zalo.me/1234",
    );
  });

  test("lời cảm ơn để trống thì dùng câu mặc định, tối đa 300 ký tự", () => {
    expect(parse({ thanksText: "  " }).data?.thanksText).toBe(DEFAULT_THANKS_TEXT);
    expect(DEFAULT_THANKS_TEXT).toBe("Cám ơn bạn đã đồng hành cùng Chương trình Chuyển đổi số");
    expect(parse({ thanksText: "x".repeat(301) }).success).toBe(false);
  });
});
