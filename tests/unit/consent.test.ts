import { expect, test } from "bun:test";
import { CONSENT_SECTIONS, PROOF_PHOTO_DAYS } from "../../src/lib/consent";

const linesOf = (title: string) => CONSENT_SECTIONS.find((s) => s.title === title)?.lines ?? [];

test("điều khoản ghi ảnh app ngân hàng tự xoá sau 60 ngày, dữ liệu cơ bản xoá khi có yêu cầu", () => {
  expect(PROOF_PHOTO_DAYS).toBe(60);
  const [basic, photos, ...rest] = linesOf("Thời gian lưu");
  expect(basic).toContain("Dữ liệu cá nhân cơ bản");
  expect(basic).toContain("tới khi học sinh hoặc phụ huynh yêu cầu xoá");
  expect(photos).toContain("tự xoá sau 60 ngày kể từ ngày gửi ảnh");
  expect(rest).toEqual([]);
});

test("điều khoản nêu rõ thông tin có trong ảnh và báo đó là dữ liệu nhạy cảm", () => {
  const photo = linesOf("Dữ liệu thu thập").find((l) => l.startsWith("Ảnh chụp màn hình"));
  for (const part of ["số tài khoản", "số CCCD", "thông tin thẻ", "lịch sử giao dịch", "nhạy cảm"])
    expect(photo).toContain(part);
});
