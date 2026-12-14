import { describe, expect, test } from "bun:test";
import { GiftPaidForm, bankGiftLabel } from "../../src/lib/giftForm";

describe("nhãn quà của mã Ngân hàng tự chuyển", () => {
  test("ngân hàng ghi số tiền của mã, ví ghi 80.000 xu và voucher", () => {
    expect(bankGiftLabel(30_000)).toBe("30.000 đồng");
    expect(bankGiftLabel(50_000)).toBe("50.000 đồng");
    expect(bankGiftLabel(null)).toBe("80.000 xu và voucher");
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
