import type { StudentState } from "./studentState";

// Nhân viên đọc tin Zalo tìm hồ sơ theo tên, lớp, trường; số giấy chứng nhận cho tìm thẳng. Mã voucher không có trên web học sinh.
export function supportLines({
  customer,
  school,
  voucher,
}: Pick<StudentState, "customer" | "school" | "voucher">): string[] {
  const certificate = voucher?.certificate
    ? `Số giấy chứng nhận ${voucher.certificate.number}`
    : null;
  return [
    `${customer.fullName} - ${customer.className}`,
    school.name,
    ...(certificate ? [certificate] : []),
  ];
}

export const supportText = (lines: string[]) => lines.join(" - ");
