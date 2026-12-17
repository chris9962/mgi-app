import { expect, test } from "bun:test";
import { CONSENT_SECTIONS } from "../../src/lib/consent";

const linesOf = (title: string) => CONSENT_SECTIONS.find((s) => s.title === title)?.lines ?? [];

test("điều khoản ghi ảnh app ngân hàng tự xoá sau 60 ngày, dữ liệu còn lại xoá khi có yêu cầu", () => {
  const [photos, others] = linesOf("Thời gian lưu");
  expect(photos).toContain("tự xoá sau 60 ngày kể từ ngày gửi ảnh");
  expect(others).toContain("tới khi học sinh hoặc phụ huynh yêu cầu xoá");
});

test("điều khoản nêu đúng thông tin có trong ảnh và báo số tài khoản là dữ liệu nhạy cảm", () => {
  const lines = linesOf("Dữ liệu thu thập");
  const photo = lines.find((l) => l.startsWith("Ảnh chụp màn hình"));
  for (const part of ["số tài khoản", "họ tên"]) expect(photo).toContain(part);
  for (const part of ["CCCD", "thẻ", "lịch sử giao dịch"]) expect(photo).not.toContain(part);
  expect(lines).toContain("Số tài khoản là dữ liệu cá nhân nhạy cảm.");
});

test("điều khoản ghi tên pháp nhân và địa chỉ của bên kiểm soát dữ liệu", () => {
  const [company, address] = linesOf("Đơn vị thu thập dữ liệu");
  expect(company).toContain("Công ty TNHH Minh Group ST");
  expect(address).toContain("Số 240, ấp Long Thành, Xã Tân Long, Thành phố Cần Thơ");
});

test("điều khoản gọi ô Đơn vị là đơn vị (ấp hoặc lớp), không còn ghi riêng lớp", () => {
  const unit = "đơn vị (ấp hoặc lớp)";
  expect(linesOf("Dữ liệu thu thập")[0]).toContain(unit);
  const lines = CONSENT_SECTIONS.flatMap((s) => s.lines);
  expect(lines.filter((l) => l.includes(unit))).toHaveLength(3);
  expect(lines.filter((l) => l.replaceAll(unit, "").includes("lớp"))).toEqual([]);
});

test("điều khoản nêu dữ liệu PVI nhận ở đơn tai nạn học sinh", () => {
  const line = linesOf("Dữ liệu thu thập").find((l) => l.startsWith("Bảo hiểm tai nạn học sinh"));
  for (const part of ["ngày sinh", "giới tính", "họ tên phụ huynh khi học sinh dưới 18 tuổi"])
    expect(line).toContain(part);
});
