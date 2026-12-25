import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import bankList from "../../scripts/data/banks.json";
import { guideSeeds, seedGuideSteps } from "../../scripts/lib/bankGuideSteps";

test("logo của danh sách ngân hàng seed trỏ tới file có thật trong scripts/data/bank-logos", () => {
  const missing = bankList
    .filter((b) => !existsSync(join(import.meta.dir, "../../scripts/data/bank-logos", b.logo)))
    .map((b) => b.code);
  expect(missing).toEqual([]);
});

test("mã ngân hàng trong danh sách seed không trùng", () => {
  expect(new Set(bankList.map((b) => b.code)).size).toBe(bankList.length);
});

describe("hướng dẫn 4 bước seed sẵn", () => {
  // ShopeePay do Quản trị thêm trên production với mã SHOPEEPAY, không nằm trong banks.json.
  const knownCodes = [...bankList.map((b) => b.code), "SHOPEEPAY"];

  test("mỗi ngân hàng một dòng, mã có trong danh sách ngân hàng", () => {
    const codes = guideSeeds.map((g) => g.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.filter((c) => !knownCodes.includes(c))).toEqual([]);
    expect(knownCodes.filter((c) => !codes.includes(c))).toEqual([]);
  });

  test("mọi dòng qua được kiểm tra của trang quản lý: link https đúng lựa chọn, khoá clip hợp lệ", () => {
    for (const g of guideSeeds) expect(() => seedGuideSteps(g, "App")).not.toThrow();
  });

  test("tiêu đề lấy tên app, mô tả trống, bước 2 Không nhập mã; TPBank và MB Bank có clip", () => {
    const tpb = seedGuideSteps(
      guideSeeds.find((g) => g.code === "TPB")!,
      "TPBank Mobile",
    );
    expect(tpb.download.title).toBe("Tải ứng dụng TPBank Mobile");
    expect([tpb.download.description, tpb.code, tpb.clip.title]).toEqual([
      "",
      { title: "Mở app bằng nút Mở link QR", description: "", showCode: false, display: "hidden" },
      "Đăng ký tài khoản trong app",
    ]);
    const withClip = guideSeeds.filter((g) => g.clip).map((g) => g.code);
    expect(withClip.sort()).toEqual(["MB", "TPB"]);
  });

  test("cách hiện mã giới thiệu: VPBank và VPBank NEO bắt buộc sao chép, ShopeePay hiện, ngân hàng khác không hiện", () => {
    const shown = guideSeeds
      .map((g) => [g.code, seedGuideSteps(g, "App").code.display])
      .filter(([, display]) => display !== "hidden");
    expect(shown.sort()).toEqual([
      ["SHOPEEPAY", "shown"],
      ["VPA", "required"],
      ["VPB", "required"],
    ]);
  });

  test("link sai thì seed dừng, không ghi hướng dẫn hỏng", () => {
    expect(() =>
      seedGuideSteps({ code: "X", linkKind: "two", appStoreUrl: "https://a" }, null),
    ).toThrow();
  });
});
