import { execFileSync } from "node:child_process";
import { VIDEO_SCHOOL } from "../../../scripts/video-data";
import { flowVideo } from "../video";
import { PHONE, STUDENT, apiStudent, bankOf, expect, note, test, type Student } from "../support";
import { MB, adminRequest, look, openStudent, review } from "./support";

const INFO = { fullName: "Đinh Thảo Vy", className: "12A1", phone: "0945778899" };

test.use({ ...PHONE, baseURL: STUDENT, video: flowVideo(390, 844) });

let student: Student;

// Hồ sơ đã đồng ý bản điều khoản trước 2026-12-10.
test.beforeAll(async ({ playwright }) => {
  const request = await adminRequest(playwright);
  student = await apiStudent({ request }, INFO, [MB], { schoolId: VIDEO_SCHOOL.id });
  await review(request, bankOf(student, MB).id, "passed");
  await request.dispose();
  execFileSync("bun", ["--env-file=.env.local", "e2e/flows/gift-rule/old-consent.ts", student.id], {
    encoding: "utf8",
    timeout: 60_000,
  });
});

test("Điều khoản đổi: học sinh đồng ý lại khi mở web", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Điều khoản xử lý dữ liệu cá nhân" });

  await test.step("Mở web: hộp Điều khoản hiện trên màn Kết quả", async () => {
    await openStudent(page, student);
    await expect(dialog).toBeVisible();
    await look(page, 1500);
    await note(page, ["Điều khoản có bản mới.", "Học sinh đọc rồi đồng ý lại."], 3500);
  });

  await test.step("Bấm Esc: hộp vẫn mở", async () => {
    await page.keyboard.press("Escape");
    await look(page, 800);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button")).toHaveText(["Đồng ý"]);
    await note(page, ["Hộp không có nút Đóng.", "Esc không đóng hộp."], 3500);
  });

  await test.step("Đọc điều khoản, bấm Đồng ý", async () => {
    await dialog.getByText("Cam kết của người khai").scrollIntoViewIfNeeded();
    await look(page, 1500);
    await dialog.getByRole("button", { name: "Đồng ý" }).click();
    await expect(dialog).toHaveCount(0);
    await look(page, 1500);
  });

  await test.step("Mở lại web: không hỏi lại", async () => {
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("Đạt", { exact: true })).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await note(page, ["Hồ sơ đã lưu bản điều khoản mới."], 3000);
  });
});
