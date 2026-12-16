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
export type DoneMission = { heading: string; text: string | null; lines: DoneLine[] };
export type DoneView = {
  title: string;
  thanks: string | null;
  done: number;
  earned: DoneLine[];
  mission: DoneMission | null;
  primary: DonePrimary;
};

const INSURANCE_NAME = "Bảo hiểm PVI 1 năm";
// Khoảng tiền do chủ dự án chốt 2026-12-16, không tính từ tiền tặng của từng ngân hàng.
const NEW_ACCOUNT_GIFT = "Từ 10.000 đến 50.000 đồng vào tài khoản mới";
const INSURANCE_TERM = "Bảo hiểm PVI (thời hạn 01 năm)";

const giftText = (name: string, gift: BankGift) =>
  gift.coins
    ? `${name} tặng ${bankGiftLabel(gift)}`
    : `${bankGiftLabel(gift)} vào tài khoản ${name}`;

const numbered = (lines: DoneLine[]): DoneLine[] =>
  lines.map((l, i) => ({ ...l, text: `${i + 1}. ${l.text}` }));

const twoDigits = (n: number) => String(n).padStart(2, "0");

const firstReward = ({ gift }: StudentBank): DoneLine[] =>
  gift ? [{ icon: "gift", text: `Phần thưởng ${bankGiftLabel(gift)} đang chờ duyệt` }] : [];

// Quà gộp mọi ngân hàng đã xong từ ngân hàng thứ 2, bảo hiểm ghi số mã trên một dòng (phác thảo 2026-12-16).
function earnedLines(done: StudentBank[]): DoneLine[] {
  const paid = done.filter((b) => b.gift && !b.gift.coins);
  const sum = paid.reduce((s, b) => s + (b.gift?.amount ?? 0), 0);
  const codes = done.length - 1;
  const lines: DoneLine[] = [];
  if (paid.length)
    lines.push({
      icon: "gift",
      text: `${money(sum)} vào ${twoDigits(paid.length)} tài khoản mới`,
    });
  for (const b of done)
    if (b.gift?.coins) lines.push({ icon: "gift", text: `${bankGiftLabel(b.gift)} ${b.name}` });
  lines.push(
    {
      icon: "insurance",
      text: codes > 1 ? `${twoDigits(codes)} mã ${INSURANCE_TERM}` : INSURANCE_TERM,
    },
    { icon: "fund", text: `${money(STUDY_FUND)} được đóng góp vào Quỹ khuyến học` },
  );
  return numbered(lines);
}

const onlyWallets = (list: StudentBankInfo[]) => list.every((b) => b.kind === "wallet");

// Lời mời khi xong ngân hàng thứ 1 (phác thảo 2026-12-16). Ví tặng xu, không chuyển tiền vào tài khoản, nên chỉ còn ví thì ghi quà của ví.
function fundMission(next: StudentBank | undefined, eligible: StudentBankInfo[]): DoneMission {
  const offers = next
    ? next.giftOffer
      ? [{ name: next.name, gift: next.giftOffer }]
      : []
    : eligible.flatMap((b) => (b.gift ? [{ name: b.name, gift: b.gift }] : []));
  const gift = !offers.length
    ? null
    : offers.some((o) => !o.gift.coins)
      ? NEW_ACCOUNT_GIFT
      : offers.length === 1
        ? giftText(offers[0].name, offers[0].gift)
        : "Quà tặng của ví mở thêm";
  const lines: DoneLine[] = [
    { icon: "fund", text: `Đóng góp ${money(STUDY_FUND)} vào Quỹ khuyến học` },
    { icon: "insurance", text: INSURANCE_TERM },
    ...(gift ? [{ icon: "gift" as const, text: gift }] : []),
  ];
  return {
    heading: "Mời bạn mở thêm một tài khoản ngân hàng để đồng hành cùng Chương trình khuyến học.",
    text: null,
    lines: numbered(lines),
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
        ? ["Mở thêm 1 ví", " và quà tặng của ví"]
        : ["Mở thêm 1 ngân hàng", gifted.length ? " và tiền tặng của ngân hàng" : ""];
  return {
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
  const first = n < 2;
  const last = !first && !mission && n === total;
  return {
    title: last ? `Hoàn thành cả ${total} ngân hàng!` : `Hoàn thành ${bank.name}!`,
    thanks: n >= 2 ? FUND_THANKS : null,
    done: n,
    earned: first ? firstReward(bank) : earnedLines(done),
    mission,
    primary,
  };
}
