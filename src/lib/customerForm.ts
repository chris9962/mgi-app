import { z } from "zod";
import { CONTROL_CHAR_MESSAGE, noControlChar } from "./controlChars";
import { requiredLine } from "./formText";

const PHONE = "SĐT phải có 10 số, bắt đầu bằng 0.";
// Học sinh thấy câu lỗi của máy chủ: mọi câu phải là tiếng Việt, không để câu mặc định tiếng Anh của zod lọt ra.
const BAD = "Dữ liệu không hợp lệ.";

const uuid = () => z.uuid({ error: BAD });

// Học sinh hay gõ SĐT có dấu cách hoặc dấu chấm như cách đọc số.
const phone = z
  .string({ error: PHONE })
  .transform((v) => v.replace(/[\s.]/g, ""))
  .pipe(z.string().regex(/^0[0-9]{9}$/, PHONE));

export const customerInfo = {
  fullName: requiredLine("Nhập họ và tên", 100),
  className: z
    .string({ error: "Nhập lớp" })
    .transform((v) => v.replace(/\s+/g, "").toUpperCase())
    .pipe(
      z
        .string()
        .min(1, "Nhập lớp")
        .max(20, "Tối đa 20 ký tự")
        .refine(noControlChar, CONTROL_CHAR_MESSAGE),
    ),
  parentPhone: phone,
};

export const CustomerForm = z.object(
  {
    schoolId: uuid(),
    ...customerInfo,
    existingBankIds: z.array(uuid(), { error: BAD }).max(50, BAD),
    consent: z.literal(true, { error: "Chưa đồng ý điều khoản xử lý dữ liệu cá nhân." }),
  },
  { error: BAD },
);

// Người quản ngân hàng sửa thông tin khai ở B1; trường và ngân hàng đã có không đổi được.
export const CustomerEditForm = z.object(customerInfo, { error: BAD });
export type CustomerEditValues = z.output<typeof CustomerEditForm>;

// Học sinh tự sửa B1 trước khi gửi kiểm tra: đổi được cả ngân hàng đã có, trường thì không.
export const CustomerSelfEditForm = z.object(
  { ...customerInfo, existingBankIds: z.array(uuid(), { error: BAD }).max(50, BAD) },
  { error: BAD },
);
export type CustomerSelfEditValues = z.output<typeof CustomerSelfEditForm>;
export type CustomerSelfEditInput = z.input<typeof CustomerSelfEditForm>;

export type CustomerFormInput = z.input<typeof CustomerForm>;
export type CustomerFormValues = z.output<typeof CustomerForm>;

export const BankChoiceForm = z.object(
  { bankIds: z.array(uuid(), { error: "Chọn ngân hàng" }).min(1, "Chọn ngân hàng").max(50, BAD) },
  { error: BAD },
);

export const PhotoTargetForm = z.object({ customerBankId: uuid(), slotId: uuid() }, { error: BAD });

// Mã sai dạng vẫn đi tới máy chủ: máy chủ trả "Link đã hết hạn" như mã không có.
export const LoginLinkForm = z.object(
  { code: z.string({ error: BAD }).max(100, BAD) },
  { error: BAD },
);
