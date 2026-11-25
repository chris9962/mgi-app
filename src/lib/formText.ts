import { z } from "zod";
import { CONTROL_CHAR_MESSAGE, noControlChar } from "./controlChars";

// Ô một dòng bắt buộc: gộp khoảng trắng liền nhau, chặn ký tự điều khiển.
export const requiredLine = (message: string, max: number) =>
  z
    .string({ error: message })
    .transform((v) => v.trim().replace(/\s+/g, " "))
    .pipe(
      z
        .string()
        .min(1, message)
        .max(max, `Tối đa ${max} ký tự`)
        .refine(noControlChar, CONTROL_CHAR_MESSAGE),
    );
