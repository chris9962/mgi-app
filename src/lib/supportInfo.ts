import type { StudentState } from "./studentState";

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
