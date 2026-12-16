import { describe, expect, test } from "bun:test";
import { GiftPaidForm, bankGiftLabel, bankGiftOf, giftRibbon } from "../../src/lib/giftForm";

describe("nhãn quà của mã Ngân hàng tự chuyển", () => {
  const bank = { kind: "bank" as const, giftAmount: 30_000, giftCoins: 80_000 };
  const wallet = { ...bank, kind: "wallet" as const };
  test("quà đi theo ngân hàng: ngân hàng lấy số tiền, ví lấy số xu", () => {
    expect(bankGiftOf(bank)).toEqual({ amount: 30_000, coins: false });
    expect(bankGiftOf(wallet)).toEqual({ amount: 80_000, coins: true });
  });
  test("ngân hàng ghi số tiền, ví ghi số xu và voucher", () => {
    expect(bankGiftLabel(bankGiftOf(bank))).toBe("30.000 đồng");
    expect(bankGiftLabel(bankGiftOf(wallet))).toBe("80.000 xu và voucher");
    expect(bankGiftLabel({ amount: 120_000, coins: true })).toBe("120.000 xu và voucher");
  });
  test("dải băng ở bước Chọn ngân hàng ghi ngắn: 30.000đ, 80.000 xu", () => {
    expect(giftRibbon(bankGiftOf(bank))).toBe("30.000đ");
    expect(giftRibbon(bankGiftOf(wallet))).toBe("80.000 xu");
  });
});

describe("form đánh dấu chuyển quà", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  test("nhận claimId hoặc customerBankId, thiếu cả hai hay sai uuid thì lỗi", () => {
    expect(GiftPaidForm.parse({ claimId: id })).toEqual({ claimId: id });
    expect(GiftPaidForm.parse({ customerBankId: id })).toEqual({ customerBankId: id });
    for (const body of [{}, { claimId: "x" }, { customerBankId: 1 }])
      expect(GiftPaidForm.safeParse(body).success).toBe(false);
  });
});
