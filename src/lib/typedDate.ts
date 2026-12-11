// Chép từ DateField của mgst-app: ô ngày gõ tay giữ đúng 8 chữ số ddmmyyyy, giá trị ra ngoài luôn là yyyy-mm-dd.

export const typedDigits = (text: string) => text.replace(/\D/g, "").slice(0, 8);

// Không thêm dấu / ở cuối: hiện 06/01/ thì bấm xoá một lần chỉ xoá dấu /, người dùng phải bấm hai lần.
export const showDate = (digits: string) =>
  [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join("/");

export const digitsOfIso = (isoDate: string) => {
  const [y, m, d] = isoDate.split("-");
  return y && m && d ? `${d}${m}${y}` : "";
};

// Dựng Date rồi đọc lại từng phần: new Date(2026, 1, 31) không lỗi mà sang 03/03, ô sẽ lưu ngày khác.
export function isoOfDigits(digits: string): string {
  if (digits.length !== 8) return "";
  const day = Number(digits.slice(0, 2));
  const month = Number(digits.slice(2, 4));
  const year = Number(digits.slice(4, 8));
  const at = new Date(year, month - 1, day);
  if (at.getFullYear() !== year || at.getMonth() !== month - 1 || at.getDate() !== day) return "";
  return `${digits.slice(4, 8)}-${digits.slice(2, 4)}-${digits.slice(0, 2)}`;
}

// Lịch mặc định mở ở năm hiện tại: người nhập ngày sinh phải lùi nhiều năm.
export const dobPickerStart = (today: string) => `${Number(today.slice(0, 4)) - 15}-01-01`;
