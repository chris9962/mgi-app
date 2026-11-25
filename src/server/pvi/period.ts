export type PviPeriod = { startDate: string; startTime: string; endDate: string; endTime: string };

const pad = (n: number) => String(n).padStart(2, "0");
const asDate = (at: Date) =>
  `${pad(at.getUTCDate())}/${pad(at.getUTCMonth() + 1)}/${at.getUTCFullYear()}`;
const asTime = (at: Date) => `${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}`;

// Số học trên lịch, dựng bằng UTC để múi giờ của máy chủ không xen vào.
function calendarAt(day: string, minutes: number): Date {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) throw new Error(`Ngày phải theo dạng YYYY-MM-DD, nhận "${day}"`);
  return new Date(Date.UTC(y, m - 1, d, 0, minutes));
}

// DB chỉ lưu ngày, PVI đòi cả giờ: giờ bắt đầu là giờ chạy cộng N phút, mốc kết thúc là cùng giờ của ngày kết thúc lùi một phút.
export function pviPeriod(o: {
  startDate: string;
  endDate: string;
  minutesAhead: number;
  now: Date;
}): PviPeriod {
  const vn = new Date(o.now.getTime() + 7 * 3600 * 1000);
  // % 1440: gọi lúc 23:50 thì chỉ giờ đổi, ngày hiệu lực giữ nguyên.
  const minutes = (vn.getUTCHours() * 60 + vn.getUTCMinutes() + o.minutesAhead) % 1440;
  const start = calendarAt(o.startDate, minutes);
  const end = calendarAt(o.endDate, minutes - 1);
  if (end <= start)
    throw new Error(`Ngày kết thúc phải sau ngày bắt đầu: ${o.startDate}, ${o.endDate}`);
  return {
    startDate: asDate(start),
    startTime: asTime(start),
    endDate: asDate(end),
    endTime: asTime(end),
  };
}
