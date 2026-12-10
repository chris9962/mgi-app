import { z } from "zod";
import { isImageKey } from "./imageKey";
import { blankAsNaN } from "./numberField";
import { CONTROL_CHAR_MESSAGE, noControlChar } from "./controlChars";

const optionalText = z
  .string()
  .trim()
  .refine(noControlChar, CONTROL_CHAR_MESSAGE)
  .transform((v) => (v === "" ? null : v));

export const GIFT_PAYERS = ["company", "bank"] as const;
export type GiftPayer = (typeof GIFT_PAYERS)[number];
export const GIFT_PAYER_LABEL: Record<GiftPayer, string> = {
  company: "Công ty chuyển",
  bank: "Ngân hàng tự chuyển",
};
// Công ty chuyển tạm ẩn từ 2026-12-10: mã mới chỉ chọn được Ngân hàng tự chuyển, GIFT_PAYERS giữ để mở lại.
export const GIFT_PAYER_CHOICES = ["bank"] as const satisfies readonly GiftPayer[];

export const GIFT_AMOUNT_MIN = 10_000;
export const GIFT_AMOUNT_MAX = 50_000;
export const GIFT_AMOUNT_DEFAULT = 30_000;
const GIFT_AMOUNT_RANGE = "Số tiền quà từ 10.000 tới 50.000 đồng";
// Người nhập hay gõ 30.000 theo cách đọc số; z.coerce.number đọc "30.000" thành 30.
const withoutThousandDots = (v: unknown) => (typeof v === "string" ? v.replace(/[\s.]/g, "") : v);

export const CodeForm = z.object({
  bankId: z.uuid("Chọn ngân hàng"),
  guideId: z.uuid("Chọn hướng dẫn"),
  giftPayer: z.enum(GIFT_PAYER_CHOICES, "Chọn người chuyển quà").default("bank"),
  giftAmount: z.preprocess(
    withoutThousandDots,
    blankAsNaN(
      z.coerce
        .number({ error: "Số tiền quà là số" })
        .int(GIFT_AMOUNT_RANGE)
        .min(GIFT_AMOUNT_MIN, GIFT_AMOUNT_RANGE)
        .max(GIFT_AMOUNT_MAX, GIFT_AMOUNT_RANGE),
    ),
  ),
  displayName: z
    .string()
    .trim()
    .min(1, "Nhập tên hiển thị")
    .refine(noControlChar, CONTROL_CHAR_MESSAGE),
  code: optionalText,
  qrKey: z
    .string({ error: "Chưa chọn ảnh QR" })
    .refine((k) => isImageKey(k, "qr"), "Ảnh QR không hợp lệ"),
  openUrl: optionalText.refine(
    (v) => v === null || /^https?:\/\//i.test(v),
    "Link phải bắt đầu bằng http:// hoặc https://",
  ),
  monthlyQuota: blankAsNaN(
    z.coerce
      .number({ error: "Số lượt là số" })
      .int("Số lượt là số nguyên")
      .min(1, "Số lượt mỗi tháng lớn hơn 0")
      .max(100000, "Số lượt tối đa 100.000"),
  ),
  priority: blankAsNaN(
    z.coerce
      .number({ error: "Độ ưu tiên là số" })
      .int("Độ ưu tiên là số nguyên")
      .min(0, "Độ ưu tiên từ 0 tới 999")
      .max(999, "Độ ưu tiên từ 0 tới 999"),
  ),
  schoolIds: z.array(z.uuid()).max(500),
});
export type CodeFormValues = z.output<typeof CodeForm>;
