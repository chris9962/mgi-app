import { z } from "zod";
import { CONTROL_CHAR_MESSAGE, noControlChar } from "./controlChars";
import { customerInfo, isUnder18 } from "./customerForm";
import { vietnamDay } from "./dates";
import { requiredLine } from "./formText";
import { DEFAULT_VEHICLE_TYPE, GENDERS, ORDER_STATUSES } from "./insurance";
import { isDay } from "./urlParams";

const optionalLine = (max: number) =>
  z
    .string({ error: "Dữ liệu không hợp lệ." })
    .transform((v) => v.trim().replace(/\s+/g, " "))
    .pipe(z.string().max(max, `Tối đa ${max} ký tự`).refine(noControlChar, CONTROL_CHAR_MESSAGE))
    .default("");

// Chặn mã ảo như ######, 000000, KO, như mgst-app (chốt 2026-12-22). Không kiểm độ dài: nhiều đơn chỉ ghi dãy số cuối của số thật.
const vehicleNumber = (label: string) =>
  z
    .string({ error: "Dữ liệu không hợp lệ." })
    .transform((v) => v.trim().replace(/\s+/g, " "))
    .pipe(
      z
        .string()
        .max(50, "Tối đa 50 ký tự")
        .regex(/^[A-Za-z0-9 ./*-]*$/, {
          message: `${label} chỉ được có chữ không dấu, số và dấu - . / *`,
          abort: true,
        })
        .refine((v) => {
          const code = v.replace(/[ ./*-]/g, "");
          return v === "" || (/\d/.test(code) && !/^(\d)\1*$/.test(code));
        }, `${label} không hợp lệ`),
    )
    .default("");

const day = (message: string) => z.string({ error: message }).refine(isDay, message);

const address = requiredLine("Nhập địa chỉ", 200);

const startDate = day("Chọn ngày bắt đầu");

const dob = day("Nhập ngày sinh").refine((v) => v < vietnamDay(), "Ngày sinh phải trước ngày nhập");

const ID_NUMBER = "Nhập CCCD của học sinh";
const idNumber = z
  .string({ error: ID_NUMBER })
  .transform((v) => v.replace(/\s+/g, ""))
  .pipe(
    // Không tách thành min + abort: abort làm zod bỏ qua bước kiểm họ tên phụ huynh.
    z.string().regex(/^[0-9]{12}$/, {
      error: (issue) => (issue.input ? "CCCD phải đủ 12 số" : ID_NUMBER),
    }),
  );

const parentName = requiredLine("Nhập họ tên phụ huynh", 100);

// Người chưa thành niên đứng tên mua thì hợp đồng vô hiệu: dưới 18 tuổi ghi phụ huynh, đủ 18 tuổi ghi học sinh.
const studentOrder = z
  .object({
    product: z.literal("student"),
    startDate,
    fullName: customerInfo.fullName,
    className: customerInfo.className,
    schoolName: requiredLine("Nhập tên trường", 200),
    // Đủ chỗ cho Đơn vị 30 ký tự và tên trường 200 ký tự. Bỏ trống thì máy chủ ghi địa chỉ mặc định.
    address: optionalLine(240),
    dob,
    gender: z.enum(GENDERS, { error: "Chọn giới tính" }),
    // Hộp Sửa đơn, Cấp lại ẩn ô này khi người nhập không có quyền xem CCCD; máy chủ dùng số của đơn.
    idNumber: idNumber.optional(),
    parentName: z.string({ error: "Nhập họ tên phụ huynh" }).default(""),
  })
  .superRefine(
    (v, ctx) => {
      if (!isUnder18(v.dob, vietnamDay())) return;
      const message = parentName.safeParse(v.parentName).error?.issues[0].message;
      if (message) ctx.addIssue({ code: "custom", path: ["parentName"], message });
    },
    // Báo cùng lượt với lỗi ô khác, như ô SĐT phụ huynh của hồ sơ.
    { when: (payload) => dob.safeParse((payload.value as { dob?: unknown })?.dob).success },
  )
  .transform((v) => ({
    ...v,
    parentName: isUnder18(v.dob, vietnamDay()) ? parentName.parse(v.parentName) : "",
  }));

const PLATE = "Nhập biển số xe";

export const InsuranceOrderForm = z.discriminatedUnion(
  "product",
  [
    z.object({
      product: z.literal("motorbike"),
      startDate,
      fullName: customerInfo.fullName,
      phone: customerInfo.phone,
      address,
      // Biển số nằm trong chữ ký: dấu nháy lẫn vào làm PVI trả -105 (đơn mgst-app 2026-10-03). Dấu cách thì bỏ, mgst-app không gửi dấu cách.
      // Hai dấu - liền nhau là chú thích của SQL, gây lỗi SQL ở PVI (mgst-app chặn từ 2026-12-25).
      licensePlate: z
        .string({ error: PLATE })
        .transform((v) => v.replace(/\s+/g, "").toUpperCase())
        .pipe(
          z
            .string()
            .min(1, { message: PLATE, abort: true })
            .max(20, "Tối đa 20 ký tự")
            .regex(/^[0-9A-ZĐ.-]+$/, "Biển số chỉ gồm chữ, số, dấu chấm, dấu gạch ngang")
            .refine((v) => !v.includes("--"), "Biển số xe không được có hai dấu - liền nhau"),
        ),
      vehicleType: z.literal(DEFAULT_VEHICLE_TYPE, { error: "Chọn loại xe" }),
      chassisNumber: vehicleNumber("Số khung"),
      engineNumber: vehicleNumber("Số máy"),
      acceptOverlap: z.boolean({ error: "Dữ liệu không hợp lệ." }).default(false),
    }),
    z.object({
      product: z.literal("electric"),
      startDate,
      fullName: customerInfo.fullName,
      phone: customerInfo.phone,
      address,
      dob,
      householdSize: z.coerce
        .number({ error: "Nhập số thành viên" })
        .int("Nhập số thành viên")
        .min(1, "Nhập số thành viên")
        .max(50, "Tối đa 50 thành viên"),
    }),
    studentOrder,
  ],
  { error: "Chọn loại bảo hiểm" },
);
export type InsuranceOrderValues = z.output<typeof InsuranceOrderForm>;

export const CancelOrderForm = z.object(
  { reason: requiredLine("Nhập lý do huỷ", 500) },
  { error: "Nhập lý do huỷ" },
);

export const ClaimInsuranceForm = z.object(
  { voucherCode: requiredLine("Nhập mã voucher", 50) },
  { error: "Nhập mã voucher" },
);

export const SetOrderStatusForm = z.object({
  from: z.enum(ORDER_STATUSES),
  to: z.enum(ORDER_STATUSES),
});

export const FinishOrderForm = z.object({
  policyNumber: requiredLine("Nhập số giấy chứng nhận", 100),
});

export const SubmitOrderForm = z.object({
  policyNumber: requiredLine("Nhập số đơn PVI", 100),
});
