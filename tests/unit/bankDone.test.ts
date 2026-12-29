import { describe, expect, test } from "bun:test";
import { bankDoneView, justDone } from "../../src/lib/bankDone";
import type { StudentBank, StudentState } from "../../src/lib/studentState";

type Status = StudentBank["status"];
const bank = (
  id: string,
  name: string,
  status: Status,
  gift: StudentBank["gift"] = null,
  added = false,
  giftOffer: StudentBank["giftOffer"] = null,
): StudentBank => ({
  id,
  bankId: `b-${id}`,
  name,
  appName: null,
  logoUrl: null,
  slot: 1,
  status,
  failReason: "",
  added,
  videoWatched: false,
  linkOpened: false,
  referralCodeCopied: false,
  daoSaleCopied: false,
  bankCode: "",
  referralCode: "",
  daoSale: "",
  qrUrl: null,
  openUrl: null,
  steps: null,
  slots: [],
  gift,
  giftOffer,
  kind: gift?.coins || giftOffer?.coins ? "wallet" : "bank",
});
const money = (amount: number) => ({ amount, coins: false, paid: false });
const WALLET = { amount: 80_000, coins: true, paid: false };
const INVITE = "Mời bạn mở thêm một tài khoản ngân hàng để đồng hành cùng Chương trình khuyến học.";
const TWO_GIFTS = [
  { icon: "fund" as const, text: "1. Đóng góp 25.000 đồng vào Quỹ khuyến học" },
  { icon: "insurance" as const, text: "2. Bảo hiểm PVI (thời hạn 01 năm)" },
];
const BANK_RANGE = {
  icon: "gift" as const,
  text: "3. Từ 10.000 đến 50.000 đồng vào tài khoản mới",
};
// 4 câu chạy trước khi có bộ câu theo trường (chốt 2026-12-11, 2026-12-16).
const STUDY_FUND = {
  invite: INVITE,
  giftLine: "Đóng góp 25.000 đồng vào Quỹ khuyến học",
  thanks: "Cảm ơn bạn đã đồng hành cùng quỹ khuyến học",
  rewardLine: "25.000 đồng được đóng góp vào Quỹ khuyến học",
};
const state = (
  banks: StudentBank[],
  eligible: number,
  bankTotal = 4,
  bankDoneText: StudentState["bankDoneText"] = STUDY_FUND,
): StudentState =>
  ({
    banks,
    bankTotal,
    bankDoneText,
    eligibleBanks: Array.from({ length: eligible }, (_, i) => ({
      id: `e${i}`,
      name: `Bank ${i}`,
      kind: "bank",
      gift: { amount: 30_000, coins: false },
    })),
    school: { id: "s", name: "THPT", active: true },
  }) as unknown as StudentState;

// Trường có 4 ngân hàng: MB Bank, TPBank tặng 30.000 đồng, VPBank 20.000 đồng, ví ShopeePay (phác thảo 2026-12-11).
describe("hộp chúc mừng theo bảng Câu chữ theo trường hợp", () => {
  // Phác thảo 2026-12-16: hộp của ngân hàng thứ 1 ghi phần thưởng, rồi lời mời có 3 quà đánh số.
  test("1. xong ngân hàng thứ 1, chưa chọn ngân hàng khác: phần thưởng đang chờ duyệt, lời mời đồng hành", () => {
    const v = bankDoneView(state([bank("mb", "MB Bank", "pending", money(30000))], 3), "mb");
    expect(v).toEqual({
      title: "Hoàn thành MB Bank!",
      thanks: null,
      done: 1,
      earned: [{ icon: "gift", text: "Phần thưởng 30.000 đồng đang chờ duyệt" }],
      mission: {
        heading: INVITE,
        text: null,
        lines: [...TWO_GIFTS, BANK_RANGE],
      },
      primary: { action: "add", label: "Mở thêm ngân hàng" },
    });
  });

  test("2. xong MB Bank, TPBank đã chọn chưa gửi: lời mời giữ nguyên, nút ghi Làm tiếp TPBank", () => {
    const s = state(
      [
        bank("mb", "MB Bank", "pending", money(30000)),
        bank("tp", "TPBank", "selected", null, false, { amount: 50000, coins: false }),
      ],
      0,
    );
    const v = bankDoneView(s, "mb")!;
    expect([v.title, v.done]).toEqual(["Hoàn thành MB Bank!", 1]);
    expect(v.mission).toEqual({
      heading: INVITE,
      text: null,
      lines: [...TWO_GIFTS, BANK_RANGE],
    });
    expect(v.primary).toEqual({ action: "next", label: "Làm tiếp TPBank", bankId: "tp" });
  });

  test("ngân hàng kế dùng mã Công ty chuyển: không ghi tiền của ngân hàng, không ghi khoảng tiền", () => {
    const s = state(
      [bank("mb", "MB Bank", "pending", money(30000)), bank("tp", "TPBank", "selected")],
      0,
    );
    expect(bankDoneView(s, "mb")!.mission?.lines).toEqual(TWO_GIFTS);
  });

  // Quà ghi gộp từ ngân hàng thứ 1, đánh số, bảo hiểm ghi số mã trên một dòng (phác thảo 2026-12-16).
  test("3. xong ngân hàng thứ 2: quà gộp cả ngân hàng thứ 1, có Bảo hiểm và quỹ khuyến học; có câu cảm ơn, lời mời ngân hàng thứ 3 không nhắc quỹ", () => {
    const s = state(
      [
        bank("mb", "MB Bank", "passed", money(30000)),
        bank("tp", "TPBank", "pending", money(30000)),
      ],
      2,
    );
    const v = bankDoneView(s, "tp")!;
    expect(v.earned).toEqual([
      { icon: "gift", text: "1. 60.000 đồng vào 02 tài khoản mới" },
      { icon: "insurance", text: "2. Bảo hiểm PVI (thời hạn 01 năm)" },
      { icon: "fund", text: "3. 25.000 đồng được đóng góp vào Quỹ khuyến học" },
    ]);
    expect(v.thanks).toBe("Cảm ơn bạn đã đồng hành cùng quỹ khuyến học");
    expect(v.mission).toEqual({
      heading: "Thêm 1 năm bảo hiểm cho gia đình",
      text: "Mở thêm 1 ngân hàng, nhận thêm 1 mã Bảo hiểm PVI 1 năm và tiền tặng của ngân hàng.",
      lines: [],
    });
    expect(v.done).toBe(2);
  });

  test("xong ngân hàng thứ 3, trường còn ngân hàng: 2 mã Bảo hiểm trên một dòng, quỹ khuyến học vẫn ghi", () => {
    const s = state(
      [
        bank("mb", "MB Bank", "passed", money(30000)),
        bank("tp", "TPBank", "pending", money(30000)),
        bank("vp", "VPBank", "pending", money(20000), true),
      ],
      1,
    );
    const v = bankDoneView(s, "vp")!;
    expect(v.title).toBe("Hoàn thành VPBank!");
    expect(v.earned).toEqual([
      { icon: "gift", text: "1. 80.000 đồng vào 03 tài khoản mới" },
      { icon: "insurance", text: "2. 02 mã Bảo hiểm PVI (thời hạn 01 năm)" },
      { icon: "fund", text: "3. 25.000 đồng được đóng góp vào Quỹ khuyến học" },
    ]);
  });

  test("4. xong ngân hàng cuối của trường: tổng tiền, quà ví, số mã bảo hiểm, quỹ; chỉ nút Xem quà", () => {
    const s = state(
      [
        bank("mb", "MB Bank", "passed", money(30000)),
        bank("tp", "TPBank", "pending", money(30000)),
        bank("sp", "ShopeePay", "pending", WALLET, true),
        bank("vp", "VPBank", "pending", money(20000), true),
      ],
      0,
    );
    expect(bankDoneView(s, "vp")).toEqual({
      title: "Hoàn thành cả 4 ngân hàng!",
      thanks: "Cảm ơn bạn đã đồng hành cùng quỹ khuyến học",
      done: 4,
      earned: [
        { icon: "gift", text: "1. 80.000 đồng vào 03 tài khoản mới" },
        { icon: "gift", text: "2. 80.000 xu và voucher ShopeePay" },
        { icon: "insurance", text: "3. 03 mã Bảo hiểm PVI (thời hạn 01 năm)" },
        { icon: "fund", text: "4. 25.000 đồng được đóng góp vào Quỹ khuyến học" },
      ],
      mission: null,
      primary: { action: "close", label: "Xem quà" },
    });
  });

  test("ví ShopeePay vừa xong: tiền của ngân hàng thứ 1 và xu của ví nằm ở hai dòng", () => {
    const s = state(
      [
        bank("mb", "MB Bank", "passed", money(30000)),
        bank("sp", "ShopeePay", "pending", WALLET, true),
      ],
      2,
    );
    expect(bankDoneView(s, "sp")!.earned).toEqual([
      { icon: "gift", text: "1. 30.000 đồng vào 01 tài khoản mới" },
      { icon: "gift", text: "2. 80.000 xu và voucher ShopeePay" },
      { icon: "insurance", text: "3. Bảo hiểm PVI (thời hạn 01 năm)" },
      { icon: "fund", text: "4. 25.000 đồng được đóng góp vào Quỹ khuyến học" },
    ]);
  });

  test("mã Công ty chuyển quà: không có dòng tiền của ngân hàng", () => {
    const v = bankDoneView(state([bank("mb", "MB Bank", "pending")], 3), "mb")!;
    expect(v.earned).toEqual([]);
  });

  test("ví ShopeePay là ngân hàng thứ 1: phần thưởng ghi xu và voucher", () => {
    const v = bankDoneView(state([bank("sp", "ShopeePay", "pending", WALLET)], 3), "sp")!;
    expect(v.earned).toEqual([
      { icon: "gift", text: "Phần thưởng 80.000 xu và voucher đang chờ duyệt" },
    ]);
  });

  test("trường chỉ có 1 ngân hàng: title ghi tên ngân hàng, không có lời mời, nút Xem quà", () => {
    const v = bankDoneView(state([bank("mb", "MB Bank", "pending", money(30000))], 0, 1), "mb")!;
    expect([v.title, v.earned[0].text, v.mission, v.primary.label]).toEqual([
      "Hoàn thành MB Bank!",
      "Phần thưởng 30.000 đồng đang chờ duyệt",
      null,
      "Xem quà",
    ]);
  });

  test("ngân hàng Không đạt không tính vào số đã xong; hết ngân hàng mở được mà chưa đủ thì hộp không tổng kết", () => {
    const s = state(
      [
        bank("mb", "MB Bank", "failed", money(30000)),
        bank("tp", "TPBank", "pending", money(30000)),
      ],
      0,
      2,
    );
    const v = bankDoneView(s, "tp")!;
    expect([v.title, v.done, v.mission, v.primary.label]).toEqual([
      "Hoàn thành TPBank!",
      1,
      null,
      "Xem quà",
    ]);
  });
});

// Chốt 2026-12-29: 4 câu nhắc quỹ đi theo bộ câu của trường, số tiền nằm trong câu.
describe("câu nhắc quỹ lấy từ bộ câu của trường", () => {
  const UNION = {
    invite: "Mời bạn mở thêm một tài khoản ngân hàng để đồng hành cùng Quỹ công tác Đoàn.",
    giftLine: "25.000 đồng được đóng góp vào Quỹ công tác Đoàn",
    thanks: "Cảm ơn bạn đã đồng hành cùng Quỹ công tác Đoàn",
    rewardLine: "25.000 đồng được đóng góp vào Quỹ công tác Đoàn",
  };

  test("xong ngân hàng thứ 1: lời mời là Câu mời, quà số 1 là Dòng quà", () => {
    const s = state([bank("mb", "MB Bank", "pending", money(30000))], 3, 4, UNION);
    const v = bankDoneView(s, "mb")!;
    expect(v.thanks).toBeNull();
    expect(v.mission).toEqual({
      heading: UNION.invite,
      text: null,
      lines: [
        { icon: "fund", text: "1. 25.000 đồng được đóng góp vào Quỹ công tác Đoàn" },
        { icon: "insurance", text: "2. Bảo hiểm PVI (thời hạn 01 năm)" },
        BANK_RANGE,
      ],
    });
  });

  test("xong ngân hàng thứ 2: ô cảm ơn là Câu cảm ơn, dòng cuối của phần thưởng là Dòng phần thưởng", () => {
    const s = state(
      [
        bank("mb", "MB Bank", "passed", money(30000)),
        bank("tp", "TPBank", "pending", money(30000)),
      ],
      2,
      4,
      UNION,
    );
    const v = bankDoneView(s, "tp")!;
    expect(v.thanks).toBe("Cảm ơn bạn đã đồng hành cùng Quỹ công tác Đoàn");
    expect(v.earned.at(-1)).toEqual({
      icon: "fund",
      text: "3. 25.000 đồng được đóng góp vào Quỹ công tác Đoàn",
    });
    expect(JSON.stringify(v)).not.toContain("khuyến học");
  });
});

describe("lời mời ngân hàng thứ 3 trở đi khi ngân hàng kế đã chọn", () => {
  const two = [
    bank("mb", "MB Bank", "passed", money(30000)),
    bank("tp", "TPBank", "pending", money(20000)),
  ];
  const textOf = (next: StudentBank) => bankDoneView(state([...two, next], 0), "tp")!.mission?.text;
  test("ngân hàng: ghi số tiền và tên", () =>
    expect(
      textOf(bank("vp", "VPBank", "selected", null, false, { amount: 40000, coins: false })),
    ).toBe(
      "Hoàn thành thêm VPBank, nhận thêm 1 mã Bảo hiểm PVI 1 năm và 40.000 đồng vào tài khoản VPBank.",
    ));
  test("ví: ghi số xu và voucher", () =>
    expect(
      textOf(bank("sp", "ShopeePay", "selected", null, false, { amount: 80000, coins: true })),
    ).toBe("Hoàn thành thêm ShopeePay, nhận thêm 1 mã Bảo hiểm PVI 1 năm, 80.000 xu và voucher."));
  test("mã Công ty chuyển: chỉ ghi bảo hiểm", () =>
    expect(textOf(bank("vp", "VPBank", "selected"))).toBe(
      "Hoàn thành thêm VPBank, nhận thêm 1 mã Bảo hiểm PVI 1 năm.",
    ));
});

// Ví tặng xu, không chuyển tiền vào tài khoản (chốt 2026-12-11).
describe("lời mời Mở thêm khi trường chỉ còn ví", () => {
  const COINS = { amount: 80_000, coins: true };
  const mission = (done: StudentBank[], names: string[]) => {
    const s = state(done, 0, 4);
    s.eligibleBanks = names.map((name, i) => ({
      id: `e${i}`,
      name,
      kind: "wallet",
      gift: COINS,
    })) as StudentState["eligibleBanks"];
    return bankDoneView(s, done[done.length - 1].id)!.mission!;
  };
  const one = [bank("mb", "MB Bank", "pending", money(30000))];
  const two = [...one, bank("tp", "TPBank", "pending", money(20000))];
  test("còn một ví: ghi đúng quà của ví đó", () => {
    expect(mission(one, ["ShopeePay"]).lines[2].text).toBe(
      "3. ShopeePay tặng 80.000 xu và voucher",
    );
    expect(mission(two, ["ShopeePay"]).text).toBe(
      "Mở thêm ShopeePay, nhận thêm 1 mã Bảo hiểm PVI 1 năm, 80.000 xu và voucher.",
    );
  });
  test("còn nhiều ví: ghi quà tặng của ví", () => {
    expect(mission(one, ["ShopeePay", "MoMo"]).lines[2].text).toBe("3. Quà tặng của ví mở thêm");
    expect(mission(two, ["ShopeePay", "MoMo"]).text).toBe(
      "Mở thêm 1 ví, nhận thêm 1 mã Bảo hiểm PVI 1 năm và quà tặng của ví.",
    );
  });
});

describe("ngân hàng vừa đủ ảnh giữa hai lần tải hồ sơ", () => {
  const before = state([bank("mb", "MB Bank", "selected"), bank("tp", "TPBank", "pending")], 0);
  test("đang làm chuyển Chờ kiểm tra: mở hộp", () => {
    const after = state([bank("mb", "MB Bank", "pending"), bank("tp", "TPBank", "pending")], 0);
    expect(justDone(before, after)).toBe("mb");
  });
  test("đổi ảnh của ngân hàng đã gửi, hay ngân hàng Không đạt: không mở hộp", () => {
    expect(justDone(before, before)).toBeNull();
    const failed = state([bank("mb", "MB Bank", "selected"), bank("tp", "TPBank", "failed")], 0);
    expect(justDone(before, failed)).toBeNull();
  });
});
