import type { StudentState, StudentVoucher } from "./studentState";

// Nhân viên đọc tin Zalo tìm hồ sơ theo tên, lớp, trường; số giấy chứng nhận cho tìm thẳng. Mã voucher không có trên web học sinh.
export function supportLines({
  customer,
  school,
  vouchers,
}: Pick<StudentState, "customer" | "school" | "vouchers">): string[] {
  return [
    [customer.fullName, customer.className].filter(Boolean).join(" - "),
    school.name,
    ...vouchers.flatMap((v) =>
      v.certificate ? [`Số giấy chứng nhận ${v.certificate.number}`] : [],
    ),
  ];
}

export const supportText = (lines: string[]) => lines.join(" - ");

// Chưa có đơn thì học sinh đang chờ voucher, có đơn rồi thì đang chờ bảo hiểm.
export const missingItem = ({ state }: Pick<StudentVoucher, "state">) =>
  state === "issued" ? "voucher" : "bảo hiểm";

// Nhãn và thứ tự theo tin trả lời tự động của Zalo OA Minh Group ST: OA hỏi đúng 5 mục này, học sinh dán một lần là đủ.
export const insuranceSupportText = (
  {
    customer,
    school,
    phone,
    parentPhone,
  }: Pick<StudentState, "customer" | "school" | "phone" | "parentPhone">,
  voucher: Pick<StudentVoucher, "state" | "bankName">,
): string =>
  [
    `- Họ và tên học sinh: ${customer.fullName}`,
    `- Lớp: ${customer.className}`.trimEnd(),
    `- Trường đang học: ${school.name}`,
    parentPhone
      ? `- Số điện thoại phụ huynh: ${parentPhone}`
      : `- Số điện thoại học sinh: ${phone}`,
    `- Nội dung cần hỗ trợ: ${[`Chưa nhận được ${missingItem(voucher)}`, voucher.bankName].filter(Boolean).join(" - ")}`,
  ].join("\n");
