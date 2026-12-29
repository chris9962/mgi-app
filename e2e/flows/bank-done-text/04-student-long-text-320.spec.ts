import { VIDEO_SCHOOL } from "../../../scripts/video-data";
import { UNION_FUND_TEXT_ID } from "../../../src/lib/bankDoneTextForm";
import { doneDialog } from "../../edge-student-support";
import { MB, TPB, adminRequest, look } from "../hoi-dap/support";
import { ADMIN, STUDENT, apiStudent, expect, test, type Student } from "../support";
import { flowVideo } from "../video";
import { UNION, UNION_TEXT, noSideScroll, openStudentDevice, sendPhotos, shot } from "./support";

const KID = { fullName: "Vũ Khánh Linh", className: "10A4", phone: "0935112288" };
// Câu dài của phác thảo 320 px trong plan 2026-12-29.
const LONG = {
  invite:
    "Mời bạn mở thêm một tài khoản ngân hàng để đồng hành cùng Quỹ công tác Đoàn trường THPT Nguyễn Du.",
  giftLine: "25.000 đồng được đóng góp vào Quỹ công tác Đoàn trường THPT Nguyễn Du",
};

test.use({
  viewport: { width: 320, height: 640 },
  isMobile: true,
  hasTouch: true,
  baseURL: STUDENT,
  video: flowVideo(320, 640),
});

let kid: Student;

// Quản trị sửa câu của bộ Quỹ công tác Đoàn: trường đang chọn bộ này nhận câu mới ở lần tải hồ sơ kế tiếp.
test.beforeAll(async ({ playwright }) => {
  const request = await adminRequest(playwright);
  const res = await request.patch(`${ADMIN}/api/admin/bank-done-texts/${UNION_FUND_TEXT_ID}`, {
    headers: { Origin: ADMIN },
    data: { name: UNION, ...UNION_TEXT, ...LONG },
  });
  expect(res.status(), await res.text()).toBe(204);
  kid = await apiStudent({ request }, KID, [MB, TPB], {
    schoolId: VIDEO_SCHOOL.id,
    submit: false,
  });
  await request.dispose();
});

test("Màn 320 px: câu dài của bộ câu xuống hàng trong hộp Hoàn thành", async ({ page }) => {
  await openStudentDevice(page, kid);
  await sendPhotos(page, kid, MB);
  const done = doneDialog(page, /^Hoàn thành .*MB Bank/);
  await expect(done).toBeVisible({ timeout: 30_000 });
  await expect(done.getByText(LONG.invite, { exact: true })).toBeVisible();
  await expect(done.getByText(`1. ${LONG.giftLine}`, { exact: true })).toBeVisible();
  await noSideScroll(page);
  const box = (await done.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(
    await done.evaluate((el) => el.scrollWidth <= el.clientWidth),
    "hộp không tràn ngang",
  ).toBe(true);
  await look(page, 2500);
  await shot(page, "15-student-first-bank-long-320");
});
