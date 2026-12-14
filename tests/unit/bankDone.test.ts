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
});
const money = (amount: number) => ({ amount, paid: false });
const WALLET = { amount: null, paid: false };
const state = (banks: StudentBank[], eligible: number, bankTotal = 4): StudentState =>
  ({
    banks,
    bankTotal,
    eligibleBanks: Array.from({ length: eligible }, (_, i) => ({ id: `e${i}`, kind: "bank" })),
    school: { id: "s", name: "THPT", active: true },
  }) as unknown as StudentState;

// Trường có 4 ngân hàng: MB Bank, TPBank tặng 30.000 đồng, VPBank 20.000 đồng, ví ShopeePay (phác thảo 2026-12-11).
describe("hộp chúc mừng theo bảng Câu chữ theo trường hợp", () => {
  test("1. xong ngân hàng thứ 1, chưa chọn ngân hàng khác: khung Mở thêm 1 ngân hàng có quỹ khuyến học", () => {
    const v = bankDoneView(state([bank("mb", "MB Bank", "pending", money(30000))], 3), "mb");
    expect(v).toEqual({
      title: "Hoàn thành MB Bank!",
      done: 1,
      total: 4,
      pendingLabel: true,
      earned: [{ icon: "gift", text: "30.000 đồng vào tài khoản MB Bank" }],
      mission: {
        heading: "Mở thêm 1 ngân hàng, nhận thêm:",
        lines: [
          { icon: "insurance", text: "Bảo hiểm PVI 1 năm" },
          { icon: "gift", text: "Quà từ 10.000 đến 50.000 đồng vào tài khoản" },
          { icon: "fund", text: "25.000 đồng góp vào quỹ khuyến học" },
        ],
      },
      primary: { action: "add", label: "Mở thêm ngân hàng" },
    });
  });

  test("2. xong MB Bank, TPBank đã chọn chưa gửi, mã Công ty chuyển: khung Xong TPBank ghi khoảng quà, nút Làm tiếp TPBank", () => {
    const s = state(
      [bank("mb", "MB Bank", "pending", money(30000)), bank("tp", "TPBank", "selected")],
      0,
    );
    const v = bankDoneView(s, "mb")!;
    expect([v.title, v.done, v.total]).toEqual(["Hoàn thành MB Bank!", 1, 4]);
    expect(v.mission).toEqual({
      heading: "Làm tiếp TPBank để nhận thêm:",
      lines: [
        { icon: "insurance", text: "Bảo hiểm PVI 1 năm" },
        { icon: "gift", text: "Quà từ 10.000 đến 50.000 đồng vào tài khoản TPBank" },
        { icon: "fund", text: "25.000 đồng góp vào quỹ khuyến học" },
      ],
    });
    expect(v.primary).toEqual({ action: "next", label: "Làm tiếp TPBank", bankId: "tp" });
  });

  // Quà ghi gộp từ ngân hàng thứ 1, bảo hiểm ghi số mã trên một dòng (chốt 2026-12-11).
  test("3. xong ngân hàng thứ 2: quà gộp cả ngân hàng thứ 1, có Bảo hiểm và quỹ khuyến học; khung Mở thêm không còn quỹ", () => {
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
    expect(v.mission?.lines.map((l) => l.icon)).toEqual(["insurance", "gift"]);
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

// Ngân hàng kế đã chọn mà mã có quà thì ghi đúng quà sẽ nhận (chốt 2026-12-11).
describe("khung nhiệm vụ ghi đúng quà của mã ngân hàng kế", () => {
  test("TPBank tặng 20.000 đồng: ghi số tiền thay cho khoảng", () => {
    const s = state(
      [
        bank("mb", "MB Bank", "pending", money(30000)),
        bank("tp", "TPBank", "selected", null, false, { amount: 20000 }),
      ],
      0,
    );
    expect(bankDoneView(s, "mb")!.mission?.lines[1]).toEqual({
      icon: "gift",
      text: "20.000 đồng vào tài khoản TPBank",
    });
  });
  test("ví ShopeePay: ghi 80.000 xu và voucher", () => {
    const s = state(
      [
        bank("mb", "MB Bank", "pending", money(30000)),
        bank("sp", "ShopeePay", "selected", null, false, { amount: null }),
      ],
      0,
    );
    expect(bankDoneView(s, "mb")!.mission?.lines[1]).toEqual({
      icon: "gift",
      text: "ShopeePay tặng 80.000 xu và voucher",
    });
  });
});

// Khung Mở thêm ghi quà theo loại của ngân hàng còn mở thêm được: ví không có tiền vào tài khoản (chốt 2026-12-11).
describe("khung Mở thêm 1 ngân hàng ghi quà theo ngân hàng còn mở được", () => {
  const done = [
    bank("mb", "MB Bank", "passed", money(30000)),
    bank("tp", "TPBank", "pending", money(20000)),
  ];
  const addLine = (eligible: { name: string; kind: "bank" | "wallet" }[]) => {
    const s = state(done, 0, 4);
    s.eligibleBanks = eligible.map((e, i) => ({
      id: `e${i}`,
      ...e,
    })) as StudentState["eligibleBanks"];
    return bankDoneView(s, "tp")!.mission?.lines[1];
  };
  test("chỉ còn ví ShopeePay: ghi quà của ví", () => {
    expect(addLine([{ name: "ShopeePay", kind: "wallet" }])).toEqual({
      icon: "gift",
      text: "ShopeePay tặng 80.000 xu và voucher",
    });
  });
  test("chỉ còn nhiều ví: ghi 80.000 xu và voucher vào ví", () => {
    expect(
      addLine([
        { name: "ShopeePay", kind: "wallet" },
        { name: "MoMo", kind: "wallet" },
      ])?.text,
    ).toBe("80.000 xu và voucher vào ví");
  });
  test("còn cả ngân hàng và ví: ghi khoảng tiền hoặc xu vào ví", () => {
    expect(
      addLine([
        { name: "VPBank", kind: "bank" },
        { name: "ShopeePay", kind: "wallet" },
      ])?.text,
    ).toBe("Quà từ 10.000 đến 50.000 đồng vào tài khoản, hoặc 80.000 xu và voucher vào ví");
  });
  test("chỉ còn ngân hàng: ghi khoảng tiền", () => {
    expect(addLine([{ name: "VPBank", kind: "bank" }])?.text).toBe(
      "Quà từ 10.000 đến 50.000 đồng vào tài khoản",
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
