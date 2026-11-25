import { z } from "zod";
import { isBlankGuide, MAX_GUIDE_CHARS } from "./guide";
import { isImageKey } from "./imageKey";
import { blankAsNaN } from "./numberField";
import { CONTROL_CHAR_MESSAGE, noControlChar, wellFormed } from "./controlChars";

// Thông tin tổng quan nhiều dòng: chỉ cấm ký tự điều khiển khác xuống dòng.
const noControlCharExceptNewline = (v: string) =>
  !/[\u0000-\u0009\u000b-\u001f\u007f]/.test(v) && wellFormed(v);

// Ô chữ ngắn tuỳ chọn trong hồ sơ ngân hàng: trống thì null.
const shortText = (label: string) =>
  z
    .string()
    .trim()
    .max(100, `${label} tối đa 100 ký tự`)
    .refine(noControlChar, CONTROL_CHAR_MESSAGE)
    .transform((v) => v || null)
    .optional();

export const BankForm = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,10}$/, "Mã ngân hàng 2 tới 10 ký tự, chữ in hoa không dấu hoặc số"),
  name: z.string().trim().min(1, "Nhập tên ngân hàng").refine(noControlChar, CONTROL_CHAR_MESSAGE),
  // Không gửi thì giữ loại đang có; ngân hàng mới mặc định là Ngân hàng.
  kind: z.enum(["bank", "wallet"], { error: "Chọn loại" }).optional(),
  sortOrder: blankAsNaN(
    z.coerce
      .number({ error: "Độ ưu tiên là số" })
      .int("Độ ưu tiên là số nguyên")
      .min(0, "Độ ưu tiên từ 0 tới 999")
      .max(999, "Độ ưu tiên từ 0 tới 999"),
  ),
  managerIds: z.array(z.uuid()).max(50),
  // Gọi API không kèm logo thì giữ logo đang có; null là bỏ logo.
  logoKey: z
    .string()
    .refine((k) => isImageKey(k, "logos"), "Logo không hợp lệ")
    .nullable()
    .optional(),
  // Không gửi thì giữ giá trị đang có; gửi chuỗi trống là bỏ.
  hotline: z
    .string()
    .trim()
    .max(20, "Tối đa 20 ký tự")
    .regex(/^[0-9 .+()*#-]*$/, "Số tổng đài chỉ gồm số, dấu cách, dấu chấm")
    .transform((v) => v || null)
    .optional(),
  overview: z
    .string()
    .transform((v) => v.replace(/\r\n?/g, "\n").trim())
    .pipe(
      z
        .string()
        .max(2000, "Tối đa 2000 ký tự")
        .refine(noControlCharExceptNewline, CONTROL_CHAR_MESSAGE),
    )
    .transform((v) => v || null)
    .optional(),
  website: z
    .string()
    .trim()
    .max(200, "Tối đa 200 ký tự")
    .regex(/^(https?:\/\/[^\s]+)?$/, "Website bắt đầu bằng https://")
    .transform((v) => v || null)
    .optional(),
  appName: shortText("Tên app"),
  headquarters: shortText("Trụ sở"),
  foundedYear: z
    .string()
    .trim()
    .regex(/^(\d{4})?$/, "Năm thành lập là 4 chữ số")
    .transform((v) => (v ? Number(v) : null))
    .refine((v) => v === null || (v >= 1900 && v <= 2100), "Năm thành lập từ 1900 tới 2100")
    .optional(),
});
export type BankFormValues = z.output<typeof BankForm>;

export const GuideSlot = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Nhập tên ảnh").refine(noControlChar, CONTROL_CHAR_MESSAGE),
  sampleKey: z
    .string()
    .refine((k) => isImageKey(k, "samples"), "Ảnh mẫu không hợp lệ")
    .nullable(),
  checkName: z.boolean(),
  checkCode: z.boolean(),
});

export const GuideForm = z.object({
  // Chữ dán từ Word kèm tab, xuống dòng: trong HTML chỉ là dấu cách, không báo lỗi ký tự điều khiển.
  guide: z
    .string()
    .transform((v) => v.replace(/[\t\r\n]/g, " ").trim())
    .pipe(
      z
        .string()
        .max(MAX_GUIDE_CHARS, "Hướng dẫn tối đa 20.000 ký tự")
        .refine(noControlChar, CONTROL_CHAR_MESSAGE),
    )
    .transform((v) => (isBlankGuide(v) ? "" : v)),
  slots: z.array(GuideSlot).min(1, "Cần ít nhất 1 ảnh cần nộp").max(10, "Tối đa 10 ảnh"),
  // Khung ảnh người sửa thấy lúc mở hộp: máy chủ chỉ lưu khi bộ khung vẫn như vậy.
  seenSlotIds: z.array(z.uuid()).max(10),
});
export type GuideFormValues = z.output<typeof GuideForm>;
