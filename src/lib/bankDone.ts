import { bankGiftLabel } from "./giftForm";
import type { StudentBank, StudentState } from "./studentState";

// Mỗi hồ sơ góp quỹ khuyến học một lần, ở ngân hàng thứ 2 (chốt 2026-12-11). Web chỉ hiện dòng này, database không lưu.
export const STUDY_FUND = 25_000;
// Mã giới thiệu tặng từ 10.000 tới 50.000 đồng: ngân hàng chưa chọn, hay mã Công ty chuyển, ghi cả khoảng (chốt 2026-12-11).
export const MIN_BANK_GIFT = 10_000;
export const MAX_BANK_GIFT = 50_000;

const counted = (b: StudentBank) => b.status === "pending" || b.status === "passed";
const money = (amount: number) => bankGiftLabel(amount);

// Ngân hàng vừa đủ ảnh giữa hai lần tải hồ sơ. Đổi ảnh của ngân hàng đã gửi không đổi trạng thái nên không tính.
export function justDone(prev: StudentState, next: StudentState): string | null {
  const before = new Map(prev.banks.map((b) => [b.id, b.status]));
  return next.banks.find((b) => counted(b) && before.get(b.id) === "selected")?.id ?? null;
}

export type DoneLine = { icon: "gift" | "insurance" | "fund"; text: string };
export type DonePrimary =
  | { action: "next"; label: string; bankId: string }
  | { action: "add"; label: string }
  | { action: "close"; label: string };
export type DoneView = {
  title: string;
  done: number;
  total: number;
  // Quà của ngân hàng đã gửi chưa chắc: ngân hàng có thể Không đạt. Hộp tổng kết thì không ghi nhãn này.
  pendingLabel: boolean;
  earned: DoneLine[];
  mission: { heading: string; lines: DoneLine[] } | null;
  primary: DonePrimary;
};

const INSURANCE: DoneLine = { icon: "insurance", text: "Bảo hiểm PVI 1 năm" };
const FUND: DoneLine = { icon: "fund", text: `${money(STUDY_FUND)} góp vào quỹ khuyến học` };

const giftText = (name: string, amount: number | null) =>
  amount === null
    ? `${name} tặng ${bankGiftLabel(null)}`
    : `${money(amount)} vào tài khoản ${name}`;

function giftLine(bank: StudentBank): DoneLine[] {
  return bank.gift ? [{ icon: "gift", text: giftText(bank.name, bank.gift.amount) }] : [];
}

// Quà gộp mọi ngân hàng đã xong, bảo hiểm ghi số mã trên một dòng (chốt 2026-12-11).
function earnedLines(done: StudentBank[]): DoneLine[] {
  const paid = done.filter((b) => b.gift && b.gift.amount !== null);
  const sum = paid.reduce((s, b) => s + (b.gift?.amount ?? 0), 0);
  const n = done.length;
  return [
    ...(paid.length === 1
      ? giftLine(paid[0])
      : paid.length
        ? [
            {
              icon: "gift" as const,
              text: `${money(sum)} vào tài khoản của ${paid.length} ngân hàng`,
            },
          ]
        : []),
    ...done.filter((b) => b.gift?.amount === null).flatMap(giftLine),
    ...(n >= 2 ? [{ icon: "insurance" as const, text: `${n - 1} mã Bảo hiểm PVI 1 năm` }] : []),
    ...(n >= 2 ? [FUND] : []),
  ];
}

// Nội dung hộp chúc mừng theo bảng "Câu chữ theo trường hợp" của plan 2026-12-11. Ngân hàng thứ n đếm ngân hàng Chờ kiểm tra và Đạt.
export function bankDoneView(state: StudentState, bankId: string): DoneView | null {
  const bank = state.banks.find((b) => b.id === bankId);
  if (!bank) return null;
  const done = state.banks.filter(counted);
  const n = done.length;
  const total = Math.max(state.bankTotal, n);
  const next = state.banks.find(
    (b) => b.status === "selected" && b.added === bank.added && b.id !== bank.id,
  );
  const canAdd = state.school.active && state.eligibleBanks.length > 0;
  const range = `Quà từ ${MIN_BANK_GIFT.toLocaleString("vi-VN")} đến ${money(MAX_BANK_GIFT)} vào tài khoản`;
  // Ví tặng xu, không chuyển tiền vào tài khoản: khung Mở thêm ghi theo loại của ngân hàng còn mở được (chốt 2026-12-11).
  const wallets = state.eligibleBanks.filter((b) => b.kind === "wallet");
  const addGift =
    wallets.length === state.eligibleBanks.length
      ? wallets.length === 1
        ? giftText(wallets[0].name, null)
        : `${bankGiftLabel(null)} vào ví`
      : wallets.length
        ? `${range}, hoặc ${bankGiftLabel(null)} vào ví`
        : range;
  const nextLines = (b: StudentBank | null): DoneLine[] => [
    INSURANCE,
    {
      icon: "gift",
      text: !b
        ? addGift
        : b.giftOffer
          ? giftText(b.name, b.giftOffer.amount)
          : `${range} ${b.name}`,
    },
    ...(n + 1 === 2 ? [FUND] : []),
  ];
  const mission = next
    ? { heading: `Làm tiếp ${next.name} để nhận thêm:`, lines: nextLines(next) }
    : canAdd
      ? { heading: "Mở thêm 1 ngân hàng, nhận thêm:", lines: nextLines(null) }
      : null;
  const primary: DonePrimary = next
    ? { action: "next", label: `Làm tiếp ${next.name}`, bankId: next.id }
    : canAdd
      ? { action: "add", label: "Mở thêm ngân hàng" }
      : { action: "close", label: "Xem quà" };
  const last = !mission && n === total;
  return {
    title: last ? `Hoàn thành cả ${total} ngân hàng!` : `Hoàn thành ${bank.name}!`,
    done: n,
    total,
    pendingLabel: !last,
    earned: earnedLines(done),
    mission,
    primary,
  };
}
