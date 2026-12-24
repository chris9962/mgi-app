import { VIDEO_SCHOOL } from "../../../scripts/video-data";
import { doneDialog, guideStep, tabPanel, watchGuideVideo } from "../../edge-student-support";
import { MB, TPB, look, openStudent } from "../gift-rule/support";
import { PHONE, PHOTO, STUDENT, apiStudent, expect, note, test, type Student } from "../support";
import { flowVideo } from "../video";

const FIRST = { fullName: "Trần Minh Anh", className: "10A1", phone: "0935112301" };
const BROKEN = { fullName: "Lê Hoàng Nam", className: "10A1", phone: "0935112302" };
const ADDING = { fullName: "Phạm Thảo Vy", className: "10A1", phone: "0935112303" };

test.use({ ...PHONE, baseURL: STUDENT, video: flowVideo(390, 844) });

let first: Student;
let broken: Student;
let adding: Student;

// Ba hồ sơ dựng qua API trước khi trang mở để clip không có đoạn chờ.
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext();
  const at = { schoolId: VIDEO_SCHOOL.id };
  first = await apiStudent({ request }, FIRST, [MB, TPB], { ...at, submit: false });
  broken = await apiStudent({ request }, BROKEN, [MB], { ...at, submit: false });
  adding = await apiStudent({ request }, ADDING, [TPB], at);
  await request.dispose();
});

test("Bước Mở tài khoản: xem hết video rồi mới mở link QR", async ({ page }) => {
  const panel = tabPanel(page);
  const video = page.getByRole("dialog", { name: /^Video hướng dẫn mở tài khoản/ });
  const clip = video.locator("video");
  const close = video.getByRole("button", { name: "Đóng" });
  const play = video.getByRole("button", { name: "Phát video" });
  const pause = video.getByRole("button", { name: "Dừng video" });
  const next = panel.getByRole("button", { name: "Tiếp tục" });
  const photoStep = panel.getByRole("button", { name: /^Bước \d+: Gửi ảnh chụp màn hình/ });
  const link = panel.getByRole("link", { name: "Mở link QR" });
  const progress = async (s: Student) => {
    const res = await page.request.get(`${STUDENT}/api/customers/me`, {
      headers: { Origin: STUDENT, Authorization: `Bearer ${s.token}` },
    });
    const banks: { name: string; videoWatched: boolean; linkOpened: boolean }[] = (await res.json())
      .banks;
    return banks.map((b) => [b.name, b.videoWatched, b.linkOpened]);
  };

  await test.step("Vào bước Mở tài khoản: màn video tự mở, nút Đóng mờ", async () => {
    await openStudent(page, first);
    await expect(video).toBeVisible();
    await expect(video).toHaveAccessibleName(new RegExp("MB Bank"));
    await expect
      .poll(() => clip.evaluate((v: HTMLVideoElement) => v.readyState))
      .toBeGreaterThan(0);
    await expect(play).toBeVisible();
    await expect(close).toBeDisabled();
    await expect(clip).not.toHaveAttribute("controls");
    expect(await clip.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(video).toBeVisible();
    await note(
      page,
      ["Vào bước Mở tài khoản: màn video tự mở.", "Nút Đóng mờ, chưa bấm được."],
      4000,
    );
  });

  await test.step("Bấm phát; bấm vào video để dừng hoặc phát tiếp; không tua được", async () => {
    await play.click();
    await expect(pause).toBeVisible();
    await look(page, 3000);
    await note(
      page,
      ["Màn này không có thanh tua.", "Bấm vào video để dừng hoặc phát tiếp."],
      3500,
    );
    await pause.click();
    await expect(play).toBeVisible();
    await look(page, 1200);
    await play.click();
    await expect(pause).toBeVisible();
    // Thanh tua của hệ điều hành đặt thẳng thời gian của video: video phải quay về chỗ đang xem.
    const before = await clip.evaluate((v: HTMLVideoElement) => v.currentTime);
    await clip.evaluate((v: HTMLVideoElement) => {
      v.currentTime = v.duration - 0.5;
    });
    await look(page, 1500);
    const after = await clip.evaluate((v: HTMLVideoElement) => v.currentTime);
    expect(after).toBeLessThan(before + 4);
    await expect(close).toBeDisabled();
    expect(await progress(first)).toEqual([
      [MB, false, false],
      [TPB, false, false],
    ]);
  });

  await test.step("Video chạy hết: nút Đóng bấm được, máy chủ ghi đã xem", async () => {
    await note(page, ["Clip này tua nhanh đoạn giữa của video."], 2500);
    await clip.evaluate((v: HTMLVideoElement) => {
      v.playbackRate = 16;
    });
    await expect(close).toBeEnabled({ timeout: 120_000 });
    await expect
      .poll(() => progress(first))
      .toEqual([
        [MB, true, false],
        [TPB, false, false],
      ]);
    await note(page, ["Video chạy hết: nút Đóng bấm được."], 3500);
    await close.click();
    await expect(video).toHaveCount(0);
  });

  await test.step("Sau khi đóng: link QR dùng được, nút Tiếp tục và số bước 2 mờ", async () => {
    await expect(panel.getByRole("img", { name: /^QR mã giới thiệu/ })).toBeVisible();
    await expect(link).toBeVisible();
    await expect(next).toBeDisabled();
    await expect(photoStep).toBeDisabled();
    await note(
      page,
      ["Ảnh QR và nút Mở link QR dùng được ngay.", "Nút Tiếp tục và số bước 2 mờ."],
      4000,
    );
  });

  await test.step("Bấm Mở link QR: nút Tiếp tục và số bước 2 bấm được", async () => {
    // Link mở ngay trong trang; trả 204 để trình duyệt ở lại trang và lượt quay không gọi ra ngoài.
    await page.route(
      (url) => url.hostname === "www.mbbank.com.vn",
      (route) => route.fulfill({ status: 204 }),
    );
    await link.click();
    await expect(next).toBeEnabled();
    await expect(photoStep).toBeEnabled();
    await expect
      .poll(() => progress(first))
      .toEqual([
        [MB, true, true],
        [TPB, false, false],
      ]);
    await note(page, ["Đã bấm Mở link QR.", "Nút Tiếp tục và số bước 2 bấm được."], 3500);
    await next.click();
    await expect(panel.getByRole("heading", { name: /^Gửi ảnh chụp màn hình/ })).toBeVisible();
    await look(page, 1500);
  });

  await test.step("Tải lại trang: không phải xem lại; nút Xem video hướng dẫn vẫn xem lại được", async () => {
    await page.reload();
    await expect(panel.getByRole("heading", { name: /^Gửi ảnh chụp màn hình/ })).toBeVisible();
    await expect(video).toHaveCount(0);
    await note(page, ["Tải lại trang: máy chủ nhớ đã xem.", "Video không tự mở lại."], 3500);
    await panel.getByRole("button", { name: /Xem video/ }).click();
    await expect(clip).toHaveAttribute("controls");
    await expect(close).toBeEnabled();
    await note(page, ["Nút Xem video hướng dẫn: xem lại.", "Có thanh tua, đóng được ngay."], 3500);
    await close.click();
    await expect(video).toHaveCount(0);
  });

  await test.step("Gửi đủ ảnh MB Bank: hộp chúc mừng đóng rồi video của TPBank mới mở", async () => {
    const names = await panel
      .locator('input[type="file"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")!.split(":")[0]));
    for (const [i, name] of names.entries()) {
      await panel.getByLabel(`${name}: chọn ảnh`, { exact: true }).setInputFiles(PHOTO);
      if (i < names.length - 1)
        await expect(panel.getByLabel(`${name}: chọn lại`, { exact: true }).first()).toBeAttached({
          timeout: 30_000,
        });
    }
    const done = doneDialog(page);
    await expect(done).toBeVisible({ timeout: 30_000 });
    await look(page, 1500);
    await expect(video).toHaveCount(0);
    await done.getByRole("button", { name: /^Làm tiếp/ }).click();
    await expect(done).toHaveCount(0);
    await expect(video).toBeVisible();
    await expect(video).toHaveAccessibleName(new RegExp("TPBank"));
    await expect(close).toBeDisabled();
    await note(
      page,
      ["Mỗi ngân hàng có video riêng.", "Mở tab TPBank lần đầu: video của TPBank tự mở."],
      4000,
    );
    await watchGuideVideo(page);
    await guideStep(panel, "Gửi ảnh chụp màn hình");
    await expect(panel.getByRole("heading", { name: /^Gửi ảnh chụp màn hình/ })).toBeVisible();
    await look(page, 1200);
  });

  await test.step("Video không tải được: nút Đóng bấm được, học sinh làm tiếp", async () => {
    await page.route(/\.mp4(\?|$)/, (route) => route.abort());
    await openStudent(page, broken);
    await expect(video.getByRole("alert")).toHaveText("Không tải được video.");
    await expect(close).toBeEnabled();
    await note(page, ["Video không tải được.", "Nút Đóng bấm được, học sinh làm tiếp."], 4000);
    await close.click();
    await expect(video).toHaveCount(0);
    await expect(link).toBeVisible();
    await expect(next).toBeDisabled();
    await page.unroute(/\.mp4(\?|$)/);
    expect(await progress(broken)).toEqual([[MB, false, false]]);
  });

  await test.step("Màn Mở thêm ngân hàng theo cùng luật", async () => {
    await openStudent(page, adding);
    await page.getByRole("button", { name: "Mở thêm ngân hàng" }).click();
    const sheet = page.getByRole("dialog", { name: "Mở thêm ngân hàng" });
    await sheet.getByRole("button", { name: new RegExp("MB Bank"), pressed: false }).click();
    await sheet.getByRole("button", { name: "Tiếp tục" }).click();
    await expect(video).toBeVisible();
    await expect(close).toBeDisabled();
    await note(page, ["Màn Mở thêm ngân hàng theo cùng luật.", "Video của MB Bank tự mở."], 4000);
    await watchGuideVideo(page);
    await expect(sheet.getByRole("link", { name: "Mở link QR" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Tiếp tục" })).toBeDisabled();
    await look(page, 1500);
  });
});
