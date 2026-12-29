import { VIDEO_SCHOOL } from "../../../scripts/video-data";
import { doneDialog } from "../../edge-student-support";
import { MB, TPB, look } from "../hoi-dap/support";
import { PHONE, STUDENT, apiStudent, expect, test, type Student } from "../support";
import { flowVideo } from "../video";
import { UNION_TEXT, openStudentDevice, sendPhotos, shot } from "./support";

const KID = { fullName: "Đỗ Gia Hân", className: "11A2", phone: "0935112277" };

test.use({ ...PHONE, baseURL: STUDENT, video: flowVideo(390, 844) });

let kid: Student;

test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext();
  kid = await apiStudent({ request }, KID, [MB, TPB], {
    schoolId: VIDEO_SCHOOL.id,
    submit: false,
  });
  await request.dispose();
});

test("Hộp Hoàn thành hiện 4 câu của bộ Quỹ công tác Đoàn", async ({ page }) => {
  await test.step("Mở web bằng hồ sơ của trường tặng quỹ Đoàn", async () => {
    await openStudentDevice(page, kid);
  });

  await test.step("Xong ngân hàng thứ 1: câu mời và dòng quà của Quỹ công tác Đoàn", async () => {
    await sendPhotos(page, kid, MB);
    const done = doneDialog(page, /^Hoàn thành .*MB Bank/);
    await expect(done).toBeVisible({ timeout: 30_000 });
    await expect(done.getByText(UNION_TEXT.invite, { exact: true })).toBeVisible();
    await expect(done.getByText(`1. ${UNION_TEXT.giftLine}`, { exact: true })).toBeVisible();
    await expect(done.getByText(/khuyến học/i)).toHaveCount(0);
    await expect(
      done.getByText("Cám ơn bạn đã đồng hành cùng Chương trình Chuyển đổi số"),
    ).toBeVisible();
    await look(page, 2500);
    await shot(page, "12-student-first-bank");
    await done.getByRole("button", { name: /^Làm tiếp / }).click();
    await expect(done).toHaveCount(0);
  });

  await test.step("Xong ngân hàng thứ 2: câu cảm ơn và dòng phần thưởng của Quỹ công tác Đoàn", async () => {
    await sendPhotos(page, kid, TPB);
    const done = doneDialog(page, /^Hoàn thành .*TPBank/);
    await expect(done).toBeVisible({ timeout: 30_000 });
    await expect(done.getByText(UNION_TEXT.thanks, { exact: true })).toBeVisible();
    await expect(
      done.getByText(new RegExp(`^\\d\\. ${UNION_TEXT.rewardLine.replace(/\./g, "\\.")}$`)),
    ).toBeVisible();
    await expect(done.getByText(/khuyến học/i)).toHaveCount(0);
    await expect(done.getByText(/Chương trình Chuyển đổi số/)).toHaveCount(0);
    await look(page, 2500);
    await shot(page, "13-student-second-bank");
  });
});
