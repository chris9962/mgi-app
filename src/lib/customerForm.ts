import { z } from "zod";
import { CONTROL_CHAR_MESSAGE, noControlChar } from "./controlChars";
import { vietnamDay } from "./dates";
import { requiredLine } from "./formText";
import { isDay } from "./urlParams";

const PHONE = "SĐT phải có 10 số, bắt đầu bằng 0.";
// Học sinh thấy câu lỗi của máy chủ: mọi câu phải là tiếng Việt, không để câu mặc định tiếng Anh của zod lọt ra.
const BAD = "Dữ liệu không hợp lệ.";

const uuid = () => z.uuid({ error: BAD });

// Học sinh hay gõ SĐT có dấu cách hoặc dấu chấm như cách đọc số.
const phone = z
  .string({ error: PHONE })
  .transform((v) => v.replace(/[\s.]/g, ""))
  .pipe(z.string().regex(/^0[0-9]{9}$/, PHONE));

export const squeezeSpaces = (v: string) => v.trim().replace(/\s+/g, " ");

export const customerInfo = {
  fullName: requiredLine("Nhập họ và tên", 100),
  // Ô Đơn vị: Ấp | lớp (chốt 2026-12-16): bỏ trống thì lưu chuỗi rỗng; máy chủ ghi tên lớp cùng tên của trường (chốt 2026-12-21). Mẫu tin Zalo 674969 nhận class_name tối đa 30 ký tự.
  className: z
    .string({ error: BAD })
    .transform(squeezeSpaces)
    .pipe(z.string().max(30, "Tối đa 30 ký tự").refine(noControlChar, CONTROL_CHAR_MESSAGE)),
  phone,
};

// Chưa tới sinh nhật lần thứ 18 là dưới 18 tuổi (chốt 2026-12-10). So chuỗi YYYY-MM-DD: sinh 29/02 thì năm không nhuận đủ tuổi từ 01/03.
export const isUnder18 = (dob: string, today: string): boolean =>
  `${Number(dob.slice(0, 4)) + 18}${dob.slice(4)}` > today;

export const needsParentPhone = (dob: string): boolean =>
  isDay(dob) && isUnder18(dob, vietnamDay());

const contact = {
  ...customerInfo,
  dob: z
    .string({ error: "Nhập ngày sinh" })
    .refine(isDay, "Nhập ngày sinh")
    .refine((v) => v < vietnamDay(), "Ngày sinh phải trước ngày nhập"),
  parentPhone: z.string({ error: PHONE }).optional(),
};

type AgeFields = { dob: string; parentPhone?: string };

// Ô SĐT phụ huynh tuỳ ngày sinh nên kiểm ở mức object; when cho lỗi này báo cùng lượt với lỗi ô khác.
const withParentPhoneByAge = <S extends typeof contact>(shape: S) =>
  z
    .object(shape, { error: BAD })
    .superRefine(
      (v, ctx) => {
        const { dob, parentPhone } = v as AgeFields;
        if (isUnder18(dob, vietnamDay()) && !phone.safeParse(parentPhone ?? "").success)
          ctx.addIssue({ code: "custom", path: ["parentPhone"], message: PHONE });
      },
      {
        when: (payload) => contact.dob.safeParse((payload.value as { dob?: unknown })?.dob).success,
      },
    )
    // Đủ 18 tuổi thì không lưu SĐT phụ huynh dù form gửi lên.
    .transform((v) => {
      const { dob, parentPhone } = v as AgeFields;
      return {
        ...v,
        parentPhone: isUnder18(dob, vietnamDay()) ? phone.parse(parentPhone) : null,
      } as Omit<typeof v, "parentPhone"> & { parentPhone: string | null };
    });

// classId: hồ sơ mở từ QR lớp; máy chủ lấy Đơn vị từ tên lớp, không đọc className.
export const CustomerForm = withParentPhoneByAge({
  schoolId: uuid(),
  classId: uuid().optional(),
  ...contact,
  consent: z.literal(true, { error: "Chưa đồng ý điều khoản xử lý dữ liệu cá nhân." }),
});

// Người quản ngân hàng sửa thông tin khai ở B1; trường không đổi được.
export const CustomerEditForm = withParentPhoneByAge(contact);
export type CustomerEditValues = z.output<typeof CustomerEditForm>;

// Học sinh tự sửa B1 trước khi gửi kiểm tra: trường không đổi được.
export const CustomerSelfEditForm = withParentPhoneByAge(contact);
export type CustomerSelfEditValues = z.output<typeof CustomerSelfEditForm>;
export type CustomerSelfEditInput = z.input<typeof CustomerSelfEditForm>;

export type CustomerFormInput = z.input<typeof CustomerForm>;
export type CustomerFormValues = z.output<typeof CustomerForm>;

export const BankChoiceForm = z.object(
  { bankIds: z.array(uuid(), { error: "Chọn ngân hàng" }).min(1, "Chọn ngân hàng").max(50, BAD) },
  { error: BAD },
);

export const PhotoTargetForm = z.object({ customerBankId: uuid(), slotId: uuid() }, { error: BAD });

// video: học sinh xem hết video hướng dẫn. link: học sinh bấm Mở link QR. referralCode, daoSale: học sinh bấm sao chép mã đó.
export const GUIDE_PROGRESS_STEPS = ["video", "link", "referralCode", "daoSale"] as const;
export type GuideProgressStep = (typeof GUIDE_PROGRESS_STEPS)[number];
export const GuideProgressForm = z.object(
  { customerBankId: uuid(), step: z.enum(GUIDE_PROGRESS_STEPS, { error: BAD }) },
  { error: BAD },
);

// Mã sai dạng vẫn đi tới máy chủ: máy chủ trả "Link đã hết hạn" như mã không có.
export const LoginLinkForm = z.object(
  { code: z.string({ error: BAD }).max(100, BAD) },
  { error: BAD },
);

// Chủ dự án chốt 2026-12-11: tuổi tính lúc gửi mã, vì hồ sơ giữ SĐT phụ huynh cả sau sinh nhật 18. Dưới 18 tuổi gửi SĐT phụ huynh, đủ 18 tuổi gửi SĐT của học sinh.
export const voucherPhone = (
  c: { phone: string; parentPhone: string | null; dob: string | null },
  today = vietnamDay(),
): string => (c.parentPhone && c.dob && isUnder18(c.dob, today) ? c.parentPhone : c.phone);
