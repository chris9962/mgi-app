import { bankGiftLabel, type BankGift } from "./giftForm";
import type { StudentBank, StudentBankInfo, StudentState } from "./studentState";

// Mỗi hồ sơ góp quỹ khuyến học một lần, ở ngân hàng thứ 2 (chốt 2026-12-11). Web chỉ hiện dòng này, database không lưu.
export const STUDY_FUND = 25_000;
// Câu của chủ dự án, chốt 2026-12-16: hiện từ ngân hàng thứ 2, lúc hồ sơ đã góp quỹ.
const FUND_THANKS = "Cảm ơn bạn đã đồng hành cùng quỹ khuyến học";

const counted = (b: StudentBank) => b.status === "pending" || b.status === "passed";
const money = (amount: number) => bankGiftLabel({ amount, coins: false });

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
// fund: lời mời nói về quỹ khuyến học trước, quà ở lines ghi là tặng kèm (chốt 2026-12-16).
export type DoneMission = { fund: boolean; heading: string; text: string; lines: DoneLine[] };
export type DoneView = {
  title: string;
  thanks: string | null;
  done: number;
  total: number;
  // Quà của ngân hàng đã gửi chưa chắc: ngân hàng có thể Không đạt. Hộp tổng kết thì không ghi nhãn này.
  pendingLabel: boolean;
  earned: DoneLine[];
  mission: DoneMission | null;
  primary: DonePrimary;
};

const INSURANCE_NAME = "Bảo hiểm PVI 1 năm";
const INSURANCE: DoneLine = { icon: "insurance", text: INSURANCE_NAME };
const FUND: DoneLine = { icon: "fund", text: `${money(STUDY_FUND)} góp vào quỹ khuyến học` };

const giftText = (name: string, gift: BankGift) =>
  gift.coins
    ? `${name} tặng ${bankGiftLabel(gift)}`
    : `${bankGiftLabel(gift)} vào tài khoản ${name}`;

function giftLine(bank: StudentBank): DoneLine[] {
  return bank.gift ? [{ icon: "gift", text: giftText(bank.name, bank.gift) }] : [];
}

// Quà gộp mọi ngân hàng đã xong, bảo hiểm ghi số mã trên một dòng (chốt 2026-12-11).
function earnedLines(done: StudentBank[]): DoneLine[] {
  const paid = done.filter((b) => b.gift && !b.gift.coins);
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
    ...done.filter((b) => b.gift?.coins).flatMap(giftLine),
    ...(n >= 2 ? [{ icon: "insurance" as const, text: `${n - 1} mã ${INSURANCE_NAME}` }] : []),
    ...(n >= 2 ? [FUND] : []),
  ];
}

const onlyWallets = (list: StudentBankInfo[]) => list.every((b) => b.kind === "wallet");

// Lời mời khi xong ngân hàng thứ 1: ngân hàng thứ 2 góp quỹ khuyến học.
function fundMission(next: StudentBank | undefined, eligible: StudentBankInfo[]): DoneMission {
  const gifted = eligible.filter((b) => b.gift);
  const addGift = !gifted.length
    ? null
    : !onlyWallets(gifted)
      ? "Tiền tặng của ngân hàng mở thêm"
      : gifted.length === 1
        ? giftText(gifted[0].name, gifted[0].gift!)
        : "Quà tặng của ví mở thêm";
  const gift = next ? next.giftOffer && giftText(next.name, next.giftOffer) : addGift;
  return {
    fund: true,
    heading: "Cùng góp quỹ khuyến học",
    text: `${next ? `Hoàn thành thêm ${next.name}` : "Mở thêm 1 ngân hàng"}, quỹ khuyến học nhận ${money(STUDY_FUND)}.`,
    lines: [INSURANCE, ...(gift ? [{ icon: "gift" as const, text: gift }] : [])],
  };
}

// Từ ngân hàng thứ 3 không nhắc quỹ: mỗi hồ sơ chỉ góp một lần.
function familyMission(next: StudentBank | undefined, eligible: StudentBankInfo[]): DoneMission {
  const gifted = eligible.filter((b) => b.gift);
  const exact = (name: string, gift: BankGift) =>
    gift.coins ? `, ${bankGiftLabel(gift)}` : ` và ${giftText(name, gift)}`;
  const wallets = gifted.length > 0 && onlyWallets(eligible);
  const only = wallets && gifted.length === 1 ? gifted[0] : null;
  const [action, gift] = next
    ? [`Hoàn thành thêm ${next.name}`, next.giftOffer ? exact(next.name, next.giftOffer) : ""]
    : only
      ? [`Mở thêm ${only.name}`, exact(only.name, only.gift!)]
      : wallets
        ? ["Mở thêm 1 ví", " và quà tặng của ví đó"]
        : ["Mở thêm 1 ngân hàng", gifted.length ? " và tiền tặng của ngân hàng đó" : ""];
  return {
    fund: false,
    heading: "Thêm 1 năm bảo hiểm cho gia đình",
    text: `${action}, nhận thêm 1 mã ${INSURANCE_NAME}${gift}.`,
    lines: [],
  };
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
  const mission =
    next || canAdd ? (n >= 2 ? familyMission : fundMission)(next, state.eligibleBanks) : null;
  const primary: DonePrimary = next
    ? { action: "next", label: `Làm tiếp ${next.name}`, bankId: next.id }
    : canAdd
      ? { action: "add", label: "Mở thêm ngân hàng" }
      : { action: "close", label: "Xem quà" };
  const last = !mission && n === total;
  return {
    title: last ? `Hoàn thành cả ${total} ngân hàng!` : `Hoàn thành ${bank.name}!`,
    thanks: n >= 2 ? FUND_THANKS : null,
    done: n,
    total,
    pendingLabel: !last,
    earned: earnedLines(done),
    mission,
    primary,
  };
}
