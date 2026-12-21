import { z } from "zod";
import { CONTROL_CHAR_MESSAGE, noControlChar } from "./controlChars";
import { squeezeSpaces } from "./customerForm";

// Tên lớp thành ô Đơn vị của hồ sơ: cùng cách chuẩn hoá và giới hạn 30 ký tự của mẫu tin Zalo.
export const ClassForm = z.object({
  name: z
    .string({ error: "Nhập tên lớp" })
    .transform(squeezeSpaces)
    .pipe(
      z
        .string()
        .min(1, "Nhập tên lớp")
        .max(30, "Tối đa 30 ký tự")
        .refine(noControlChar, CONTROL_CHAR_MESSAGE),
    ),
});
export type ClassFormValues = z.output<typeof ClassForm>;
