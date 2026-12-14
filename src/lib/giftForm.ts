import { z } from "zod";
import { CONTROL_CHAR_MESSAGE, noControlChar } from "./controlChars";

// Quà 20.000 đồng cho mỗi ngân hàng từ ngân hàng Đạt thứ hai (feedback 2026-11-16, 2026-12-01, 2026-12-04). Học sinh khai tài khoản nhận; nhân viên chuyển và đánh dấu trên trang quản lý.
export const GIFT_AMOUNT = 20_000;

export const giftAmountLabel = (count = 1) =>
  `${(GIFT_AMOUNT * count).toLocaleString("vi-VN")} đồng`;

// Mã Ngân hàng tự chuyển: số tiền của mã; ví không có số tiền, quà cố định 80.000 xu và voucher (chốt 2026-12-10, số xu chốt 2026-12-14).
export const bankGiftLabel = (amount: number | null) =>
  amount === null ? "80.000 xu và voucher" : `${amount.toLocaleString("vi-VN")} đồng`;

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
