const FORMAT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// Máy chủ và điện thoại có thể đặt múi giờ khác nhau: luôn hiện giờ Việt Nam.
export function formatDateTime(value: Date | string): string {
  const parts = Object.fromEntries(
    FORMAT.formatToParts(new Date(value)).map((p) => [p.type, p.value]),
  );
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

const parts = (value: Date | string) =>
  Object.fromEntries(FORMAT.formatToParts(new Date(value)).map((p) => [p.type, p.value]));

// Bảng danh sách hiện ngày tháng và giờ, bỏ năm cho gọn cột.
export function formatShortDateTime(value: Date | string): string {
  const p = parts(value);
  return `${p.day}/${p.month} ${p.hour}:${p.minute}`;
}

export function formatDate(value: Date | string): string {
  const p = parts(value);
  return `${p.day}/${p.month}/${p.year}`;
}

// Ngày theo giờ Việt Nam dạng YYYY-MM-DD; máy chủ chạy UTC nên toISOString trần lệch ngày từ 0 tới 7 giờ sáng.
export const vietnamDay = (now = new Date()): string =>
  new Date(now.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);

// Cột date của Postgres là YYYY-MM-DD, không đi vòng qua Date để khỏi lệch múi giờ.
export const formatDay = (day: string): string => day.split("-").reverse().join("/");
