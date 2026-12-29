import { describe, expect, test } from "bun:test";
import {
  BankDoneTextForm,
  SEED_BANK_DONE_TEXTS,
  STUDY_FUND_TEXT_ID,
  UNION_FUND_TEXT_ID,
} from "../../src/lib/bankDoneTextForm";
import { CONTROL_CHAR_MESSAGE } from "../../src/lib/controlChars";
import { SchoolForm } from "../../src/lib/schoolForm";

const VALID = {
  name: "Quỹ công tác Đoàn",
  invite: "Mời bạn mở thêm một tài khoản ngân hàng để đồng hành cùng Quỹ công tác Đoàn.",
  giftLine: "25.000 đồng được đóng góp vào Quỹ công tác Đoàn",
  thanks: "Cảm ơn bạn đã đồng hành cùng Quỹ công tác Đoàn",
  rewardLine: "25.000 đồng được đóng góp vào Quỹ công tác Đoàn",
};
const messageOf = (body: Record<string, unknown>) =>
  BankDoneTextForm.safeParse(body).error?.issues.map((i) => [i.path[0], i.message]);

describe("form bộ câu", () => {
  test("đủ 5 ô thì nhận, bỏ dấu cách đầu cuối", () => {
    const r = BankDoneTextForm.parse({ ...VALID, name: "  Quỹ công tác Đoàn  " });
    expect(r).toEqual(VALID);
  });

  test("mỗi ô để trống báo đúng câu của ô đó", () => {
    expect(messageOf({ name: " ", invite: "", giftLine: "", thanks: "", rewardLine: "" })).toEqual([
      ["name", "Nhập tên bộ câu"],
      ["invite", "Nhập câu mời"],
      ["giftLine", "Nhập dòng quà"],
      ["thanks", "Nhập câu cảm ơn"],
      ["rewardLine", "Nhập dòng phần thưởng"],
    ]);
  });

  test("câu xuống dòng bị từ chối: web học sinh hiện mỗi câu trên một dòng chữ", () => {
    expect(messageOf({ ...VALID, invite: "Mời bạn\nmở thêm" })).toEqual([
      ["invite", CONTROL_CHAR_MESSAGE],
    ]);
  });

  test("tên quá 60 ký tự, câu quá 300 ký tự bị từ chối", () => {
    expect(messageOf({ ...VALID, name: "a".repeat(61) })).toEqual([
      ["name", "Tên bộ câu tối đa 60 ký tự"],
    ]);
    expect(messageOf({ ...VALID, thanks: "a".repeat(301) })).toEqual([
      ["thanks", "Câu tối đa 300 ký tự"],
    ]);
    expect(BankDoneTextForm.safeParse({ ...VALID, thanks: "a".repeat(300) }).success).toBe(true);
  });
});

// Bảng "Câu của từng bộ" của plan 2026-12-29: bộ Quỹ khuyến học giữ đúng 4 câu chạy trước đó.
test("2 bộ câu tạo sẵn ghi đúng từng chữ của plan 2026-12-29", () => {
  expect(SEED_BANK_DONE_TEXTS).toEqual([
    {
      id: STUDY_FUND_TEXT_ID,
      name: "Quỹ khuyến học",
      invite: "Mời bạn mở thêm một tài khoản ngân hàng để đồng hành cùng Chương trình khuyến học.",
      giftLine: "Đóng góp 25.000 đồng vào Quỹ khuyến học",
      thanks: "Cảm ơn bạn đã đồng hành cùng quỹ khuyến học",
      rewardLine: "25.000 đồng được đóng góp vào Quỹ khuyến học",
    },
    { id: UNION_FUND_TEXT_ID, ...VALID },
  ]);
  for (const t of SEED_BANK_DONE_TEXTS) expect(BankDoneTextForm.safeParse(t).success).toBe(true);
});

describe("form trường", () => {
  const SCHOOL = {
    name: "THPT A",
    provinceCode: "80",
    wardCode: "25585",
    contactName: "Người liên hệ",
    contactPhone: "0903111222",
    insuredGroup: "0407",
  };
  const messages = (body: Record<string, unknown>) =>
    SchoolForm.safeParse(body).error?.issues.map((i) => [i.path[0], i.message]);

  test("chưa chọn bộ câu thì báo Chọn bộ câu", () => {
    expect(messages(SCHOOL)).toEqual([["bankDoneTextId", "Chọn bộ câu"]]);
    expect(messages({ ...SCHOOL, bankDoneTextId: "" })).toEqual([
      ["bankDoneTextId", "Chọn bộ câu"],
    ]);
    expect(messages({ ...SCHOOL, bankDoneTextId: "khong-phai-id" })).toEqual([
      ["bankDoneTextId", "Chọn bộ câu"],
    ]);
  });

  test("chọn bộ câu thì nhận", () => {
    const r = SchoolForm.parse({ ...SCHOOL, bankDoneTextId: STUDY_FUND_TEXT_ID });
    expect(r.bankDoneTextId).toBe(STUDY_FUND_TEXT_ID);
  });
});
