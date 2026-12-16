import { z } from "zod";
import { CONTROL_CHAR_MESSAGE, noControlChar } from "./controlChars";

// Quà 20.000 đồng cho mỗi ngân hàng từ ngân hàng Đạt thứ hai (feedback 2026-11-16, 2026-12-01, 2026-12-04). Học sinh khai tài khoản nhận; nhân viên chuyển và đánh dấu trên trang quản lý.
export const GIFT_AMOUNT = 20_000;

export const giftAmountLabel = (count = 1) =>
  `${(GIFT_AMOUNT * count).toLocaleString("vi-VN")} đồng`;

// Quà ngân hàng tự chuyển đi theo ngân hàng, không theo mã giới thiệu (chốt 2026-12-16): ngân hàng tặng tiền, ví tặng xu kèm voucher trong app của ví.
export type BankGift = { amount: number; coins: boolean };

export const GIFT_AMOUNT_DEFAULT = 30_000;
export const GIFT_COINS_DEFAULT = 80_000;

export const bankGiftOf = (bank: {
  kind: "bank" | "wallet";
  giftAmount: number;
  giftCoins: number;
}): BankGift =>
  bank.kind === "wallet"
    ? { amount: bank.giftCoins, coins: true }
    : { amount: bank.giftAmount, coins: false };

export const bankGiftLabel = ({ amount, coins }: BankGift) =>
  `${amount.toLocaleString("vi-VN")} ${coins ? "xu và voucher" : "đồng"}`;

// Dải băng trên thẻ ngân hàng chỉ đủ chỗ cho số; chữ "và voucher" của ví nằm dưới tên.
export const giftRibbon = ({ amount, coins }: BankGift) =>
  `${amount.toLocaleString("vi-VN")}${coins ? " xu" : "đ"}`;

const BAD = "Dữ liệu không hợp lệ.";

export const GiftForm = z.object(
  {
    bankId: z.uuid({ error: "Chọn ngân hàng nhận" }),
    // Chỉ quà của ví cần: ví không nhận chuyển khoản, quà vào một ngân hàng Đạt khác của học sinh.
    receiveBankId: z.uuid({ error: "Chọn ngân hàng nhận" }).optional(),
    // Số tài khoản hay gõ có dấu cách hoặc dấu chấm như cách đọc số.
    accountNumber: z
      .string({ error: "Nhập số tài khoản" })
      .transform((v) => v.replace(/[\s.]/g, ""))
      .pipe(z.string().regex(/^[0-9]{6,20}$/, "Số tài khoản gồm 6 tới 20 chữ số")),
    accountName: z
      .string({ error: "Nhập tên chủ tài khoản" })
      .transform((v) => v.trim().replace(/\s+/g, " "))
      .pipe(
        z
          .string()
          .min(1, "Nhập tên chủ tài khoản")
          .max(100, "Tối đa 100 ký tự")
          .refine(noControlChar, CONTROL_CHAR_MESSAGE),
      ),
  },
  { error: BAD },
);
export type GiftFormValues = z.output<typeof GiftForm>;

// claimId: dòng khai tài khoản của mã Công ty chuyển. customerBankId: dòng ngân hàng của mã Ngân hàng tự chuyển.
export const GiftPaidForm = z.union(
  [
    z.object({ claimId: z.uuid({ error: BAD }) }, { error: BAD }),
    z.object({ customerBankId: z.uuid({ error: BAD }) }, { error: BAD }),
  ],
  { error: BAD },
);
