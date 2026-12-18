import { z } from "zod";
import { CONTROL_CHAR_MESSAGE, noControlChar } from "./controlChars";
import { INSURANCE_PRODUCTS, PRODUCT_SHORT, type InsuranceProduct } from "./insurance";

export const DEFAULT_THANKS_TEXT = "Cám ơn bạn đã đồng hành cùng Chương trình Chuyển đổi số";
export const DEFAULT_CONFIRM_MESSAGE = "Tôi xác nhận mua bảo hiểm PVI. Mã voucher: {MA_VOUCHER}";

export const renderConfirmMessage = (template: string, code: string) =>
  template.replaceAll("{MA_VOUCHER}", code);

// Web học sinh vẽ QR của link; QR mức M chứa tối đa 2.331 byte, link dài hơn thì không vẽ được QR. 500 ký tự có dấu vẫn dưới mức đó.
export const URL_MAX = 500;

const url = z
  .string()
  .trim()
  .refine((v) => v === "" || /^https?:\/\/\S/i.test(v), {
    message: "Link phải bắt đầu bằng http:// hoặc https://",
    abort: true,
  })
  .refine((v) => !/\s/.test(v), { message: "Link không được có dấu cách", abort: true })
  .refine(noControlChar, { message: CONTROL_CHAR_MESSAGE, abort: true })
  .max(URL_MAX, `Link tối đa ${URL_MAX} ký tự`);

export const VOUCHER_VALID_UNITS = ["year", "month"] as const;
export type VoucherValidUnit = (typeof VOUCHER_VALID_UNITS)[number];
export const VOUCHER_VALID_UNIT_LABEL: Record<VoucherValidUnit, string> = {
  year: "Năm",
  month: "Tháng",
};

// api: worker gửi đơn mới sang PVI. manual: đơn mới vào Chờ làm tay, worker không gửi.
export const PVI_ROUTES = ["api", "manual"] as const;
export type PviRoute = (typeof PVI_ROUTES)[number];
const pviRoute = (fallback: PviRoute) =>
  z.enum(PVI_ROUTES, { error: "Chọn gửi API hoặc làm tay" }).default(fallback);

// Biến gõ sai như {MAVOUCHER} không được thay, học sinh sao chép nguyên chữ {MAVOUCHER}: chặn từ lúc lưu mẫu.
const unknownField = (template: string): string | null => {
  const rest = template.replaceAll("{MA_VOUCHER}", "");
  return /[{}]/.test(rest) ? (/\{[^{}]*\}/.exec(rest)?.[0] ?? "{") : null;
};

export const SettingsForm = z.object({
  // Mã mẫu Zalo cấp sau khi duyệt mẫu; để trống thì worker chưa gửi tin nào.
  zaloTemplateId: z
    .string()
    .trim()
    .regex(/^\d{0,20}$/, "Mã mẫu chỉ gồm chữ số, tối đa 20 số")
    .default(""),
  zaloOaUrl: url.default(""),
  confirmMessage: z
    .string()
    .trim()
    .min(1, { message: "Nhập mẫu tin nhắn", abort: true })
    .max(300, { message: "Mẫu tin nhắn tối đa 300 ký tự", abort: true })
    .refine((v) => !/[\r\n]/.test(v), { message: "Mẫu tin nhắn viết trên một dòng", abort: true })
    .refine(noControlChar, { message: CONTROL_CHAR_MESSAGE, abort: true })
    .superRefine((v, ctx) => {
      const bad = unknownField(v);
      if (bad)
        ctx.addIssue({
          code: "custom",
          message:
            bad.length > 1
              ? `Mẫu tin nhắn có biến không có thật: ${bad}`
              : "Mẫu tin nhắn có dấu ngoặc { } lẻ",
        });
      // Nhân viên tìm mã trong tin nhắn: mẫu thiếu biến mã thì tin gửi tới không tra được.
      else if (!v.includes("{MA_VOUCHER}"))
        ctx.addIssue({ code: "custom", message: "Mẫu tin nhắn phải có {MA_VOUCHER}" });
    })
    .default(DEFAULT_CONFIRM_MESSAGE),
  zaloUrl: url,
  thanksText: z
    .string()
    .trim()
    .max(300, "Lời cảm ơn tối đa 300 ký tự")
    .refine(noControlChar, CONTROL_CHAR_MESSAGE)
    .transform((v) => v || DEFAULT_THANKS_TEXT)
    .default(DEFAULT_THANKS_TEXT),
  voucherValidFor: z
    .string()
    .trim()
    .regex(/^[1-9][0-9]?$/, "Hạn dùng là số từ 1 tới 99")
    .default("1"),
  voucherValidUnit: z.enum(VOUCHER_VALID_UNITS, { error: "Chọn năm hoặc tháng" }).default("year"),
  // Tai nạn học sinh làm tay từ đầu: việc #115, chưa kiểm đơn học sinh ở bản thật của PVI.
  pviRouteMotorbike: pviRoute("api"),
  pviRouteElectric: pviRoute("api"),
  pviRouteStudent: pviRoute("manual"),
});
export type SettingsValues = z.output<typeof SettingsForm>;

export const PVI_ROUTE_FIELD = {
  motorbike: "pviRouteMotorbike",
  electric: "pviRouteElectric",
  student: "pviRouteStudent",
} as const satisfies Record<InsuranceProduct, keyof SettingsValues>;

export function savedMessage(moved: Partial<Record<InsuranceProduct, number>>): string {
  const parts = INSURANCE_PRODUCTS.filter((p) => moved[p]).map(
    (p) => `${moved[p]} đơn ${PRODUCT_SHORT[p]}`,
  );
  return parts.length
    ? `Đã lưu cấu hình. ${parts.join(", ")} đang Chờ tạo chuyển sang Chờ làm tay.`
    : "Đã lưu cấu hình.";
}
