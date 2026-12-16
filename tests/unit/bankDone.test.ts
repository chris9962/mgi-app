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
  referralCode: "",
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
const state = (banks: StudentBank[], eligible: number, bankTotal = 4): StudentState =>
  ({
    banks,
    bankTotal,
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
  test("1. xong ngân hàng thứ 1, chưa chọn ngân hàng khác: mời góp quỹ khuyến học, quà ghi là tặng kèm", () => {
    const v = bankDoneView(state([bank("mb", "MB Bank", "pending", money(30000))], 3), "mb");
    expect(v).toEqual({
      title: "Hoàn thành MB Bank!",
      thanks: null,
      done: 1,
      total: 4,
      pendingLabel: true,
      earned: [{ icon: "gift", text: "30.000 đồng vào tài khoản MB Bank" }],
      mission: {
        fund: true,
        heading: "Cùng góp quỹ khuyến học",
        text: "Mở thêm 1 ngân hàng, quỹ khuyến học nhận 25.000 đồng.",
        lines: [
          { icon: "insurance", text: "Bảo hiểm PVI 1 năm" },
          { icon: "gift", text: "Tiền tặng của ngân hàng mở thêm" },
        ],
      },
      primary: { action: "add", label: "Mở thêm ngân hàng" },
    });
  });

  test("2. xong MB Bank, TPBank đã chọn chưa gửi: lời mời ghi tên TPBank và đúng số tiền của TPBank", () => {
    const s = state(
      [
        bank("mb", "MB Bank", "pending", money(30000)),
        bank("tp", "TPBank", "selected", null, false, { amount: 50000, coins: false }),
      ],
      0,
    );
    const v = bankDoneView(s, "mb")!;
    expect([v.title, v.done, v.total]).toEqual(["Hoàn thành MB Bank!", 1, 4]);
    expect(v.mission).toEqual({
      fund: true,
      heading: "Cùng góp quỹ khuyến học",
      text: "Hoàn thành thêm TPBank, quỹ khuyến học nhận 25.000 đồng.",
      lines: [
        { icon: "insurance", text: "Bảo hiểm PVI 1 năm" },
        { icon: "gift", text: "50.000 đồng vào tài khoản TPBank" },
      ],
    });
    expect(v.primary).toEqual({ action: "next", label: "Làm tiếp TPBank", bankId: "tp" });
  });

  test("ngân hàng kế dùng mã Công ty chuyển: không ghi tiền của ngân hàng, không ghi khoảng tiền", () => {
    const s = state(
      [bank("mb", "MB Bank", "pending", money(30000)), bank("tp", "TPBank", "selected")],
      0,
    );
    expect(bankDoneView(s, "mb")!.mission?.lines).toEqual([
      { icon: "insurance", text: "Bảo hiểm PVI 1 năm" },
    ]);
  });

  // Quà ghi gộp từ ngân hàng thứ 1, bảo hiểm ghi số mã trên một dòng (chốt 2026-12-11).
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
      { icon: "gift", text: "60.000 đồng vào tài khoản của 2 ngân hàng" },
      { icon: "insurance", text: "1 mã Bảo hiểm PVI 1 năm" },
      { icon: "fund", text: "25.000 đồng góp vào quỹ khuyến học" },
    ]);
    expect(v.thanks).toBe("Cảm ơn bạn đã đồng hành cùng quỹ khuyến học");
    expect(v.mission).toEqual({
      fund: false,
      heading: "Thêm 1 năm bảo hiểm cho gia đình",
      text: "Mở thêm 1 ngân hàng, nhận thêm 1 mã Bảo hiểm PVI 1 năm và tiền tặng của ngân hàng đó.",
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
    expect([v.title, v.pendingLabel]).toEqual(["Hoàn thành VPBank!", true]);
    expect(v.earned).toEqual([
      { icon: "gift", text: "80.000 đồng vào tài khoản của 3 ngân hàng" },
      { icon: "insurance", text: "2 mã Bảo hiểm PVI 1 năm" },
      { icon: "fund", text: "25.000 đồng góp vào quỹ khuyến học" },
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
      total: 4,
      pendingLabel: false,
      earned: [
        { icon: "gift", text: "80.000 đồng vào tài khoản của 3 ngân hàng" },
        { icon: "gift", text: "ShopeePay tặng 80.000 xu và voucher" },
        { icon: "insurance", text: "3 mã Bảo hiểm PVI 1 năm" },
        { icon: "fund", text: "25.000 đồng góp vào quỹ khuyến học" },
      ],
      mission: null,
      primary: { action: "close", label: "Xem quà" },
    });
  });

  test("ví ShopeePay vừa xong: tiền của ngân hàng thứ 1 ghi tên ngân hàng, ví ghi 80.000 xu và voucher", () => {
    const s = state(
      [
        bank("mb", "MB Bank", "passed", money(30000)),
        bank("sp", "ShopeePay", "pending", WALLET, true),
      ],
      2,
    );
    expect(bankDoneView(s, "sp")!.earned).toEqual([
      { icon: "gift", text: "30.000 đồng vào tài khoản MB Bank" },
      { icon: "gift", text: "ShopeePay tặng 80.000 xu và voucher" },
      { icon: "insurance", text: "1 mã Bảo hiểm PVI 1 năm" },
      { icon: "fund", text: "25.000 đồng góp vào quỹ khuyến học" },
    ]);
  });

  test("mã Công ty chuyển quà: không có dòng tiền của ngân hàng", () => {
    const v = bankDoneView(state([bank("mb", "MB Bank", "pending")], 3), "mb")!;
    expect(v.earned).toEqual([]);
  });

  test("ngân hàng Không đạt không tính vào Đã xong; hết ngân hàng mở được mà chưa đủ thì hộp không tổng kết", () => {
    const s = state(
      [
        bank("mb", "MB Bank", "failed", money(30000)),
        bank("tp", "TPBank", "pending", money(30000)),
      ],
      0,
      2,
    );
    const v = bankDoneView(s, "tp")!;
    expect([v.title, v.done, v.total, v.mission, v.primary.label]).toEqual([
      "Hoàn thành TPBank!",
      1,
      2,
      null,
      "Xem quà",
    ]);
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
    expect(mission(one, ["ShopeePay"]).lines[1].text).toBe("ShopeePay tặng 80.000 xu và voucher");
    expect(mission(two, ["ShopeePay"]).text).toBe(
      "Mở thêm ShopeePay, nhận thêm 1 mã Bảo hiểm PVI 1 năm, 80.000 xu và voucher.",
    );
  });
  test("còn nhiều ví: ghi quà tặng của ví", () => {
    expect(mission(one, ["ShopeePay", "MoMo"]).lines[1].text).toBe("Quà tặng của ví mở thêm");
    expect(mission(two, ["ShopeePay", "MoMo"]).text).toBe(
      "Mở thêm 1 ví, nhận thêm 1 mã Bảo hiểm PVI 1 năm và quà tặng của ví đó.",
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
