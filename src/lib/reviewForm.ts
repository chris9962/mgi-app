import { z } from "zod";
import { CONTROL_CHAR_MESSAGE, wellFormed } from "./controlChars";

// Cho xuống dòng như ô Ghi chú.
const multiline = (v: string) => !/[\u0000-\u0009\u000b-\u001f\u007f]/.test(v) && wellFormed(v);

export const FAIL_REASON_MAX = 500;

// Chép danh sách lý do lỗi hay gặp của mgst-app, bỏ lý do về STK vì mgi không thu STK. Học sinh đọc nên viết chữ thường.
export const FAIL_REASONS = [
  "Tên không đúng",
  "Sai mã giới thiệu",
  "Ảnh không đúng ngân hàng",
  "Ảnh không cùng 1 tài khoản",
  "Thiếu ảnh giao dịch",
  "Tài khoản bị khoá",
];

export const ReviewForm = z
  .object({
    result: z.enum(["passed", "failed"], { error: "Chọn Đạt hoặc Không đạt." }),
    // Trạng thái người kiểm thấy lúc mở trang: máy chủ chỉ ghi khi dòng vẫn ở trạng thái đó.
    expected: z.enum(["selected", "pending", "passed", "failed"], {
      error: "Dữ liệu không hợp lệ.",
    }),
    // Ảnh người kiểm thấy lúc mở trang: Đạt chỉ ghi khi ảnh đang dùng vẫn là các ảnh đó.
    photos: z
      .array(z.uuid({ error: "Dữ liệu không hợp lệ." }))
      .max(50)
      .optional(),
    reason: z
      .string({ error: "Dữ liệu không hợp lệ." })
      .trim()
      .max(FAIL_REASON_MAX, `Lý do tối đa ${FAIL_REASON_MAX} ký tự`)
      .refine(multiline, CONTROL_CHAR_MESSAGE)
      .optional(),
  })
  .refine((v) => v.result !== "failed" || !!v.reason, {
    message: "Nhập lý do không đạt.",
    path: ["reason"],
  });

export const NoteForm = z.object({
  note: z
    .string({ error: "Dữ liệu không hợp lệ." })
    .trim()
    .max(1000, "Ghi chú tối đa 1000 ký tự")
    .refine(
      (v) => !/[\u0000-\u0009\u000b-\u001f\u007f]/.test(v) && wellFormed(v),
      CONTROL_CHAR_MESSAGE,
    ),
});
