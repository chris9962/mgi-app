import type { Page } from "@playwright/test";
import { VIDEO_PASSWORD, VIDEO_SCHOOL, VIDEO_USERS } from "../../../scripts/video-data";
import { guideStep, tabPanel, watchGuideVideo } from "../../edge-student-support";
import { PHOTO, STUDENT, bankOf, expect, loginAs, type Student } from "../support";

export const STUDY = "Quỹ khuyến học";
export const UNION = "Quỹ công tác Đoàn";
// Bốn câu của bộ Quỹ công tác Đoàn chép từ bảng câu của plan 2026-12-29.
export const UNION_TEXT = {
  invite: "Mời bạn mở thêm một tài khoản ngân hàng để đồng hành cùng Quỹ công tác Đoàn.",
  giftLine: "25.000 đồng được đóng góp vào Quỹ công tác Đoàn",
  thanks: "Cảm ơn bạn đã đồng hành cùng Quỹ công tác Đoàn",
  rewardLine: "25.000 đồng được đóng góp vào Quỹ công tác Đoàn",
};
export const NEW_SET = {
  name: "Quỹ học bổng",
  invite: "Mời bạn mở thêm một tài khoản ngân hàng để đồng hành cùng Quỹ học bổng.",
  giftLine: "25.000 đồng được đóng góp vào Quỹ học bổng",
  thanks: "Cảm ơn bạn đã đồng hành cùng Quỹ học bổng",
  rewardLine: "25.000 đồng được đóng góp vào Quỹ học bổng",
};

export const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/bank-done-text-${name}.png` });
export const admin = (page: Page) => loginAs(page, VIDEO_USERS.admin.username, VIDEO_PASSWORD);
export const setsTable = (page: Page) => page.getByRole("table", { name: "Bộ câu và thao tác" });
export const setsCard = (page: Page) => page.getByRole("region", { name: "Bộ câu" });
export const noSideScroll = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);

// Máy mới của học sinh: chưa có mgi.thanksSeen nên hộp Hoàn thành đầu tiên kèm câu cảm ơn của Cài đặt.
export async function openStudentDevice(page: Page, kid: Student) {
  await page.addInitScript(
    ({ origin, store }) => {
      if (location.origin === origin && !localStorage.getItem("mgi.profiles"))
        for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
    },
    {
      origin: STUDENT,
      store: {
        "mgi.schoolId": VIDEO_SCHOOL.id,
        "mgi.profiles": JSON.stringify([
          { id: kid.id, schoolId: VIDEO_SCHOOL.id, token: kid.token },
        ]),
      },
    },
  );
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
}

// Ảnh cuối lưu xong là hộp Hoàn thành mở. Màn video hướng dẫn chỉ tự mở khi hướng dẫn của ngân hàng có clip.
export async function sendPhotos(page: Page, kid: Student, bankName: string) {
  const panel = tabPanel(page);
  const video = page.getByRole("dialog", { name: /^Video hướng dẫn/ });
  const opened = await video.waitFor({ state: "visible", timeout: 5000 }).then(
    () => true,
    () => false,
  );
  if (opened) await watchGuideVideo(page);
  await guideStep(panel, "Gửi ảnh chụp màn hình");
  const slots = bankOf(kid, bankName).slots;
  for (const [i, slot] of slots.entries()) {
    const input = panel.getByLabel(`${slot.name}: chọn ảnh`, { exact: true });
    await input.evaluate((el) => el.closest("li")!.scrollIntoView({ block: "center" }));
    await input.setInputFiles(PHOTO);
    if (i < slots.length - 1)
      await expect(
        panel.getByLabel(`${slot.name}: chọn lại`, { exact: true }).first(),
      ).toBeAttached({ timeout: 30_000 });
  }
}
