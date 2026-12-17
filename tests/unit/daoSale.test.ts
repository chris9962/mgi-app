import { describe, expect, test } from "bun:test";
import { CodeForm } from "../../src/lib/codeForm";
import { hasDaoSale } from "../../src/lib/daoSale";

const form = {
  bankId: "6f0c1f4e-58a5-4b0e-9d0a-0c3a7c1f2b11",
  guideId: "6f0c1f4e-58a5-4b0e-9d0a-0c3a7c1f2b12",
  displayName: "VPBank Lê Quý Đôn",
  code: "MINHAP",
  qrKey: "qr/2026-12-17/6f0c1f4e-58a5-4b0e-9d0a-0c3a7c1f2b13.webp",
  openUrl: "https://vpbank.example/mo",
  monthlyQuota: "200",
  priority: "0",
  schoolIds: [],
};

describe("Mã DAO SALE", () => {
  test("chỉ VPBank và VPBank NEO có ô này", () => {
    expect(["VPA", "VPB", "MB", "TPB", "SHOPEEPAY", ""].map(hasDaoSale)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });

  test("không bắt buộc, cắt khoảng trắng hai đầu, trống thì null", () => {
    expect(CodeForm.parse({ ...form, daoSale: " 12345 " }).daoSale).toBe("12345");
    expect(CodeForm.parse({ ...form, daoSale: "  " }).daoSale).toBeNull();
    expect(CodeForm.parse(form).daoSale).toBeNull();
  });
});
