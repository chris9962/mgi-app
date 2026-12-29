import { z } from "zod";
import { CONTROL_CHAR_MESSAGE, noControlChar } from "./controlChars";

// 4 câu nhắc quỹ ở hộp Hoàn thành của web học sinh đi theo trường (chốt 2026-12-29). Số tiền góp nằm ngay trong câu.
export type BankDoneText = { invite: string; giftLine: string; thanks: string; rewardLine: string };

const NAME_MAX = 60;
const SENTENCE_MAX = 300;
// Ô một dòng: noControlChar chặn cả dấu xuống dòng.
const sentence = (empty: string) =>
  z
    .string()
    .trim()
    .min(1, empty)
    .max(SENTENCE_MAX, `Câu tối đa ${SENTENCE_MAX} ký tự`)
    .refine(noControlChar, CONTROL_CHAR_MESSAGE);

export const BankDoneTextForm = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nhập tên bộ câu")
    .max(NAME_MAX, `Tên bộ câu tối đa ${NAME_MAX} ký tự`)
    .refine(noControlChar, CONTROL_CHAR_MESSAGE),
  invite: sentence("Nhập câu mời"),
  giftLine: sentence("Nhập dòng quà"),
  thanks: sentence("Nhập câu cảm ơn"),
  rewardLine: sentence("Nhập dòng phần thưởng"),
});
export type BankDoneTextValues = z.output<typeof BankDoneTextForm>;

export const STUDY_FUND_TEXT_ID = "bff4653d-c97b-47a5-9687-373426eb4dc8";
export const UNION_FUND_TEXT_ID = "977c6c4d-ec20-4913-9154-34272ae5b309";

// 4 câu chạy trước 2026-12-29, giữ đúng từng chữ. Trường chưa chọn bộ câu hiện 4 câu này.
export const DEFAULT_BANK_DONE_TEXT: BankDoneText = {
  invite: "Mời bạn mở thêm một tài khoản ngân hàng để đồng hành cùng Chương trình khuyến học.",
  giftLine: "Đóng góp 25.000 đồng vào Quỹ khuyến học",
  thanks: "Cảm ơn bạn đã đồng hành cùng quỹ khuyến học",
  rewardLine: "25.000 đồng được đóng góp vào Quỹ khuyến học",
};

// Hai bộ câu deploy tạo sẵn (plan 2026-12-29). Id cố định: script chạy mỗi lượt deploy không tạo thêm bộ khi Quản trị đã sửa tên hay câu.
export const SEED_BANK_DONE_TEXTS = [
  { id: STUDY_FUND_TEXT_ID, name: "Quỹ khuyến học", ...DEFAULT_BANK_DONE_TEXT },
  {
    id: UNION_FUND_TEXT_ID,
    name: "Quỹ công tác Đoàn",
    invite: "Mời bạn mở thêm một tài khoản ngân hàng để đồng hành cùng Quỹ công tác Đoàn.",
    giftLine: "25.000 đồng được đóng góp vào Quỹ công tác Đoàn",
    thanks: "Cảm ơn bạn đã đồng hành cùng Quỹ công tác Đoàn",
    rewardLine: "25.000 đồng được đóng góp vào Quỹ công tác Đoàn",
  },
];
