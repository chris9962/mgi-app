import { createHmac } from "node:crypto";
import type { VoucherValidUnit } from "@/lib/settingsForm";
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

const CHECK_LENGTH = 4;
// Mẫu tin Zalo 674969 nhận mã tối đa 30 ký tự, dài hơn thì Zalo từ chối cả tin.
const CODE_MAX = 30;

// Ký tự kiểm là HMAC của dữ liệu không in trên mã (id, tỉnh, xã, tên trường đầy đủ) và 3 phần chữ: người ngoài không tự tạo được mã hợp lệ.
// attempt > 0 khi mã đã có người dùng: thêm số lượt vào thông điệp để ra ký tự kiểm khác, vẫn tính lại được.
export function voucherCode(input: VoucherInput, secret: string, attempt = 0): string {
  if (!secret) throw new Error("Thiếu VOUCHER_SECRET, không sinh được mã voucher.");
  const school = abbreviate(input.schoolName);
  const name = nameInitials(input.fullName);
  const fixed = `${school}-${name}--`.length + CHECK_LENGTH;
  // Lớp là phần duy nhất dài tới 20 ký tự nên chỉ cắt phần lớp. Lớp trống thì bỏ phần lớp, mã không có hai dấu gạch liền nhau.
  const cls = classPart(input.className).slice(0, Math.max(1, CODE_MAX - fixed));
  const parts = cls ? [school, name, cls] : [school, name];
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
  for (let i = 0; i < CHECK_LENGTH; i++) {
    check += VOUCHER_ALPHABET[Number(n % BigInt(VOUCHER_ALPHABET.length))];
    n /= BigInt(VOUCHER_ALPHABET.length);
  }
  return [...parts, check].join("-");
}

export type VoucherValidity = { count: number; unit: VoucherValidUnit };

const VIETNAM_OFFSET_MS = 7 * 3600 * 1000;

// Cộng theo lịch giờ Việt Nam để năm nhuận không làm lệch ngày; tháng nhận ngắn hơn thì lấy ngày cuối tháng.
export function voucherExpiry(issuedAt: Date, validity: VoucherValidity): Date {
  const local = new Date(issuedAt.getTime() + VIETNAM_OFFSET_MS);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth() + validity.count * (validity.unit === "year" ? 12 : 1);
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  local.setUTCFullYear(year, month, Math.min(local.getUTCDate(), lastDay));
  return new Date(local.getTime() - VIETNAM_OFFSET_MS);
}

// Đọc mỗi lần gọi: thiếu khoá thì nghiệp vụ từ chối cấp voucher thay vì sinh mã bằng khoá rỗng.
export const voucherSecret = (): string | null => process.env.VOUCHER_SECRET || null;
