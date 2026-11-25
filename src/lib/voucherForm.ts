import { z } from "zod";
import { CONTROL_CHAR_MESSAGE, wellFormed } from "./controlChars";
import { requiredLine } from "./formText";
import { isDay } from "./urlParams";

const MESSAGE_AT = "Nhập giờ nhận tin";

// Ô datetime-local không mang múi giờ: luôn hiểu là giờ Việt Nam, không theo múi giờ của máy nhân viên.
const vietnamTime = z
  .string({ error: MESSAGE_AT })
  .refine((v) => /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(v) && isDay(v.slice(0, 10)), {
    message: MESSAGE_AT,
    abort: true,
  })
  .transform((v) => new Date(`${v}:00+07:00`));

export const ConfirmPurchaseForm = z.object(
  {
    messageAt: vietnamTime,
    messageSender: requiredLine("Nhập tên Zalo người nhắn", 100),
    messageText: z
      .string({ error: "Nhập nội dung tin" })
      .transform((v) => v.replace(/\r\n?/g, "\n").trim())
      .pipe(
        z
          .string()
          .min(1, "Nhập nội dung tin")
          .max(2000, "Tối đa 2000 ký tự")
          .refine(
            (v) => !/[\u0000-\u0009\u000b-\u001f\u007f]/.test(v) && wellFormed(v),
            CONTROL_CHAR_MESSAGE,
          ),
      ),
  },
  { error: "Dữ liệu không hợp lệ." },
);
export type ConfirmPurchaseValues = z.output<typeof ConfirmPurchaseForm>;
