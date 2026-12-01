import type { StudentState } from "./studentState";

// Nhân viên đọc tin Zalo tìm hồ sơ theo tên, lớp, trường; mã trên thẻ bảo hiểm cho tìm thẳng.
export function supportLines({
  customer,
  school,
  voucher,
}: Pick<StudentState, "customer" | "school" | "voucher">): string[] {
  const code = voucher?.certificate
    ? `Số giấy chứng nhận ${voucher.certificate.number}`
    : voucher
      ? `Mã voucher ${voucher.code}`
      : null;
  return [`${customer.fullName} - ${customer.className}`, school.name, ...(code ? [code] : [])];
}

export const supportText = (lines: string[]) => lines.join(" - ");
