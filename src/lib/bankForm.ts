import { z } from "zod";
import { isBlankGuide } from "./guide";
import { CODE_DISPLAYS } from "./guideSteps";
import { isGuideClipKey, isImageKey } from "./imageKey";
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

// Người nhập hay gõ 30.000 theo cách đọc số; z.coerce.number đọc "30.000" thành 30.
const withoutThousandDots = (v: unknown) => (typeof v === "string" ? v.replace(/[\s.]/g, "") : v);

// Không giới hạn số tiền (chốt 2026-12-16); trần là số lớn nhất của cột integer.
const giftNumber = (label: string) =>
  z
    .preprocess(
      withoutThousandDots,
      blankAsNaN(
        z.coerce
          .number({ error: `${label} là số` })
          .int(`${label} là số nguyên`)
          .min(1, `${label} lớn hơn 0`)
          .max(2_147_483_647, `${label} quá lớn`),
      ),
    )
    .optional();

export const BankForm = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,10}$/, "Mã ngân hàng 2 tới 10 ký tự, chữ in hoa không dấu hoặc số"),
  name: z.string().trim().min(1, "Nhập tên ngân hàng").refine(noControlChar, CONTROL_CHAR_MESSAGE),
  shortName: z.string().trim().min(1, "Nhập tên gọn").refine(noControlChar, CONTROL_CHAR_MESSAGE),
  // Không gửi thì giữ loại đang có; ngân hàng mới mặc định là Ngân hàng.
  kind: z.enum(["bank", "wallet"], { error: "Chọn loại" }).optional(),
  // Không gửi thì giữ số đang lưu.
  giftAmount: giftNumber("Số tiền quà"),
  giftCoins: giftNumber("Số xu tặng"),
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

// Chữ dán từ Word kèm tab, xuống dòng: trong HTML chỉ là dấu cách, không báo lỗi ký tự điều khiển.
const richText = (max: number, message: string) =>
  z
    .string()
    .transform((v) => v.replace(/[\t\r\n]/g, " ").trim())
    .pipe(z.string().max(max, message).refine(noControlChar, CONTROL_CHAR_MESSAGE))
    .transform((v) => (isBlankGuide(v) ? "" : v));

const link = z.string().trim().max(500, "Tối đa 500 ký tự");
const HTTPS = /^https:\/\/[^\s]+$/;

const stepTitle = z
  .string()
  .trim()
  .min(1, "Nhập tiêu đề bước")
  .max(200, "Tiêu đề tối đa 200 ký tự")
  .refine(noControlChar, CONTROL_CHAR_MESSAGE);
const stepDescription = richText(5000, "Mô tả tối đa 5.000 ký tự");

const clipFields = {
  clipKey: z.string().refine(isGuideClipKey, "Clip không hợp lệ").nullable(),
  // Tên file gốc chỉ để người sửa nhận ra clip: ký tự điều khiển trong tên file thì bỏ, không báo lỗi.
  clipName: z
    .string()
    .transform((v) => v.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 200))
    .nullable(),
};

// Các bước của ví. Bước 1 luôn có nút Tải app: Một link thì phải có link tải app, Hai link thì phải đủ link App Store và Google Play (chốt 2026-12-08).
export const GuideSteps = z.object({
  download: z
    .object({
      title: stepTitle,
      description: stepDescription,
      linkKind: z.enum(["one", "two"], { error: "Chọn Một link hoặc Hai link" }),
      url: link,
      appStoreUrl: link,
      googlePlayUrl: link,
    })
    // Chỉ kiểm ô đang dùng: ô của lựa chọn kia đang ẩn, báo lỗi ở đó thì người sửa không thấy.
    .superRefine((d, ctx) => {
      const used =
        d.linkKind === "one"
          ? ([["url", "Nhập link tải app"]] as const)
          : ([
              ["appStoreUrl", "Nhập link App Store"],
              ["googlePlayUrl", "Nhập link Google Play"],
            ] as const);
      for (const [key, empty] of used) {
        const message = !d[key] ? empty : HTTPS.test(d[key]) ? null : "Link bắt đầu bằng https://";
        if (message) ctx.addIssue({ code: "custom", path: [key], message });
      }
    })
    .transform((d) =>
      d.linkKind === "one" ? { ...d, appStoreUrl: "", googlePlayUrl: "" } : { ...d, url: "" },
    ),
  code: z.object({
    title: stepTitle,
    description: stepDescription,
    showCode: z.boolean(),
    display: z.enum(CODE_DISPLAYS).optional(),
  }),
  clip: z.object({ title: stepTitle, description: stepDescription, ...clipFields }),
});
export type GuideStepsValues = z.output<typeof GuideSteps>;

export const GuideItem = z.object({
  id: z.uuid().optional(),
  name: z
    .string()
    .trim()
    .min(1, "Nhập tên hướng dẫn")
    .max(100, "Tên hướng dẫn tối đa 100 ký tự")
    .refine(noControlChar, CONTROL_CHAR_MESSAGE),
  // Form chỉ gửi video và cách hiện mã giới thiệu (chốt 2026-12-16, 2026-12-25). Không gửi thì giữ bản đang lưu.
  steps: GuideSteps.optional(),
  video: z.object(clipFields).optional(),
  codeDisplay: z.enum(CODE_DISPLAYS, { error: "Chọn cách hiện mã giới thiệu" }).optional(),
  slots: z.array(GuideSlot).min(1, "Cần ít nhất 1 ảnh cần nộp").max(10, "Tối đa 10 ảnh"),
  // Khung ảnh người sửa thấy lúc mở hộp: máy chủ chỉ lưu khi bộ khung vẫn như vậy.
  seenSlotIds: z.array(z.uuid()).max(10),
});
export type GuideItemValues = z.output<typeof GuideItem>;

// Ô Hướng dẫn của hộp mã chỉ ghi tên: hai hướng dẫn trùng tên thì người tạo mã không phân biệt được.
export const GuideForm = z.object({
  guides: z
    .array(GuideItem)
    .min(1, "Cần ít nhất 1 hướng dẫn")
    .max(10, "Tối đa 10 hướng dẫn")
    .superRefine((list, ctx) => {
      const seen = new Set<string>();
      for (const [i, g] of list.entries()) {
        const key = g.name.toLocaleLowerCase("vi");
        if (seen.has(key))
          ctx.addIssue({ code: "custom", path: [i, "name"], message: "Tên hướng dẫn bị trùng" });
        seen.add(key);
      }
    }),
  // Hướng dẫn người sửa thấy lúc mở hộp: máy chủ chỉ lưu khi bộ hướng dẫn vẫn như vậy.
  seenGuideIds: z.array(z.uuid()).max(10),
});
export type GuideFormValues = z.output<typeof GuideForm>;
