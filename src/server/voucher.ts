import { createHmac } from "node:crypto";
import { removeDiacritics } from "@/lib/text";

// Bỏ 0, O, 1, I, L: phụ huynh đọc mã từ tin Zalo rồi nhắn lại.
export const VOUCHER_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export type VoucherInput = {
  customerId: string;
  provinceCode: string;
  wardCode: string;
  schoolName: string;
  fullName: string;
  className: string;
};

const letters = (s: string) =>
  removeDiacritics(s)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

const words = (name: string) => name.split(/\s+/).filter(Boolean);

// Họ tên học sinh luôn lấy chữ cái đầu mỗi từ: học sinh hay gõ tên viết hoa toàn bộ.
export const nameInitials = (name: string): string =>
  words(name)
    .map((w) => letters(w).slice(0, 1))
    .join("");

const SCHOOL_TYPE = "THPT";

// Chỉ lấy tên riêng sau chữ THPT: cách gõ tên trường không làm mã dài thêm, mẫu tin Zalo nhận mã tối đa 30 ký tự.
export const abbreviate = (name: string): string => {
  const upper = removeDiacritics(name).toUpperCase();
  const at = upper.indexOf(SCHOOL_TYPE);
  const properName = at < 0 ? "" : nameInitials(upper.slice(at + SCHOOL_TYPE.length));
  return properName || nameInitials(upper);
};

export const classPart = (className: string): string => letters(className);

// Ký tự kiểm là HMAC của dữ liệu không in trên mã (id, tỉnh, xã, tên trường đầy đủ) và 3 phần chữ: người ngoài không tự tạo được mã hợp lệ.
// attempt > 0 khi mã đã có người dùng: thêm số lượt vào thông điệp để ra ký tự kiểm khác, vẫn tính lại được.
export function voucherCode(input: VoucherInput, secret: string, attempt = 0): string {
  if (!secret) throw new Error("Thiếu VOUCHER_SECRET, không sinh được mã voucher.");
  const parts = [
    abbreviate(input.schoolName),
    nameInitials(input.fullName),
    classPart(input.className),
  ];
  const message = [
    input.customerId,
    input.provinceCode,
    input.wardCode,
    input.schoolName,
    ...parts,
    ...(attempt ? [`#${attempt}`] : []),
  ].join("\n");
  let n = createHmac("sha256", secret).update(message).digest().readBigUInt64BE(0);
  let check = "";
  for (let i = 0; i < 4; i++) {
    check += VOUCHER_ALPHABET[Number(n % BigInt(VOUCHER_ALPHABET.length))];
    n /= BigInt(VOUCHER_ALPHABET.length);
  }
  return [...parts, check].join("-");
}

// Hạn dùng in trên tin Zalo, tính từ ngày cấp mã.
export const VOUCHER_VALID_DAYS = 30;

export const voucherExpiry = (issuedAt: Date): Date =>
  new Date(issuedAt.getTime() + VOUCHER_VALID_DAYS * 24 * 3600 * 1000);

// Đọc mỗi lần gọi: thiếu khoá thì nghiệp vụ từ chối cấp voucher thay vì sinh mã bằng khoá rỗng.
export const voucherSecret = (): string | null => process.env.VOUCHER_SECRET || null;
