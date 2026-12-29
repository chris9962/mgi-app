import { VIDEO_SCHOOL } from "../../../scripts/video-data";
import { ADMIN, expect, test } from "../support";
import { flowVideo } from "../video";
import {
  NEW_SET,
  STUDY,
  UNION,
  UNION_TEXT,
  admin,
  noSideScroll,
  setsCard,
  setsTable,
  shot,
} from "./support";

test.use({ viewport: { width: 320, height: 640 }, video: flowVideo(320, 640) });

test("Thẻ Bộ câu, hộp bộ câu, hộp trường không tràn ngang; thêm bộ câu mới", async ({ page }) => {
  await admin(page);

  await test.step("Thẻ Bộ câu", async () => {
    await page.goto(`${ADMIN}/settings`);
    await page.waitForLoadState("networkidle");
    const card = setsCard(page);
    await card.scrollIntoViewIfNeeded();
    await expect(setsTable(page).locator("tbody tr td:first-child")).toHaveText([STUDY, UNION]);
    await noSideScroll(page);
    await shot(page, "8-settings-card-320");
  });

  await test.step("Hộp Sửa bộ câu: câu dài xuống hàng trong ô", async () => {
    await page.getByRole("button", { name: `Sửa bộ câu ${UNION}` }).click();
    const form = page.getByRole("dialog", { name: "Sửa bộ câu" });
    const invite = form.getByLabel("Câu mời");
    await expect(invite).toHaveValue(UNION_TEXT.invite);
    expect(
      await invite.evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
      "ô Câu mời cao đủ cho cả câu",
    ).toBe(true);
    await noSideScroll(page);
    await shot(page, "9-edit-dialog-320-top");
    await form.getByLabel("Dòng phần thưởng").scrollIntoViewIfNeeded();
    await shot(page, "10-edit-dialog-320-bottom");
    await form.getByRole("button", { name: "Huỷ" }).click();
    await expect(form).toHaveCount(0);
  });

  await test.step("Hộp Sửa trường", async () => {
    await page.goto(`${ADMIN}/schools`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: `Sửa trường ${VIDEO_SCHOOL.name}` }).click();
    const form = page.getByRole("dialog", { name: "Sửa trường" });
    await expect(form.getByLabel("Bộ câu").locator("option:checked")).toHaveText(UNION);
    await noSideScroll(page);
    await shot(page, "11-edit-school-320");
    await form.getByRole("button", { name: "Huỷ" }).click();
  });

  await test.step("Thêm bộ câu mới, hộp Thêm trường chọn được bộ đó", async () => {
    await page.goto(`${ADMIN}/settings`);
    await page.waitForLoadState("networkidle");
    await setsCard(page).scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: "Thêm bộ câu" }).click();
    const form = page.getByRole("dialog", { name: "Thêm bộ câu" });
    await form.getByLabel("Tên bộ câu").fill(NEW_SET.name);
    await form.getByLabel("Câu mời").fill(NEW_SET.invite);
    await form.getByLabel("Dòng quà").fill(NEW_SET.giftLine);
    await form.getByLabel("Câu cảm ơn").fill(NEW_SET.thanks);
    await form.getByLabel("Dòng phần thưởng").fill(NEW_SET.rewardLine);
    await noSideScroll(page);
    await form.getByRole("button", { name: "Tạo bộ câu" }).click();
    await expect(form).toHaveCount(0);
    await expect(setsCard(page).getByText("3 bộ câu")).toBeVisible();
    await expect(setsTable(page).locator("tbody tr td:first-child")).toHaveText([
      STUDY,
      UNION,
      NEW_SET.name,
    ]);
    await setsCard(page).scrollIntoViewIfNeeded();
    await shot(page, "14-settings-card-three-sets-320");

    await page.goto(`${ADMIN}/schools`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Thêm trường" }).click();
    await expect(
      page.getByRole("dialog", { name: "Thêm trường" }).getByLabel("Bộ câu").locator("option"),
    ).toHaveText(["Chọn bộ câu", STUDY, UNION, NEW_SET.name]);
  });
});
