import { VIDEO_SCHOOL } from "../../../scripts/video-data";
import { look } from "../hoi-dap/support";
import { expect, note, openMenu, test } from "../support";
import { NEW_SET, STUDY, UNION, UNION_TEXT, admin, setsCard, setsTable, shot } from "./support";

test("Quản trị xem bộ câu ở Cài đặt, chọn bộ câu cho trường", async ({ page }) => {
  await admin(page);

  await test.step("Cài đặt có thẻ Bộ câu với 2 bộ tạo sẵn", async () => {
    await openMenu(page, "Cài đặt");
    const card = setsCard(page);
    await card.scrollIntoViewIfNeeded();
    await expect(card.getByText("2 bộ câu")).toBeVisible();
    await expect(setsTable(page).getByRole("columnheader")).toHaveText(["Bộ câu", "Thao tác"]);
    await expect(setsTable(page).locator("tbody tr td:first-child")).toHaveText([STUDY, UNION]);
    await note(page, ["Thẻ Bộ câu nằm cuối trang Cài đặt.", "Deploy tạo sẵn 2 bộ câu."], 3000);
    await shot(page, "1-settings-card");
  });

  await test.step("Hộp Thêm bộ câu: 5 ô bắt buộc, tên không trùng", async () => {
    await page.getByRole("button", { name: "Thêm bộ câu" }).click();
    const form = page.getByRole("dialog", { name: "Thêm bộ câu" });
    await expect(form.getByLabel("Tên bộ câu")).toBeFocused();
    await shot(page, "2-add-dialog");
    await form.getByRole("button", { name: "Tạo bộ câu" }).click();
    for (const message of [
      "Nhập tên bộ câu",
      "Nhập câu mời",
      "Nhập dòng quà",
      "Nhập câu cảm ơn",
      "Nhập dòng phần thưởng",
    ])
      await expect(form.getByText(message, { exact: true })).toBeVisible();
    await shot(page, "3-add-dialog-errors");
    await form.getByLabel("Tên bộ câu").fill(UNION.toUpperCase());
    await form.getByLabel("Câu mời").fill(NEW_SET.invite);
    await form.getByLabel("Dòng quà").fill(NEW_SET.giftLine);
    await form.getByLabel("Câu cảm ơn").fill(NEW_SET.thanks);
    await form.getByLabel("Dòng phần thưởng").fill(NEW_SET.rewardLine);
    await form.getByRole("button", { name: "Tạo bộ câu" }).click();
    await expect(form.getByText("Tên bộ câu đã có.")).toBeVisible();
    await look(page);
    await form.getByRole("button", { name: "Huỷ" }).click();
    await expect(form).toHaveCount(0);
    await expect(setsTable(page).locator("tbody tr")).toHaveCount(2);
  });

  await test.step("Hộp Sửa bộ câu hiện đủ 4 câu của Quỹ công tác Đoàn", async () => {
    await page.getByRole("button", { name: `Sửa bộ câu ${UNION}` }).click();
    const form = page.getByRole("dialog", { name: "Sửa bộ câu" });
    await expect(form.getByLabel("Tên bộ câu")).toHaveValue(UNION);
    await expect(form.getByRole("group", { name: "Xong ngân hàng thứ 1" })).toBeVisible();
    await expect(form.getByRole("group", { name: "Từ ngân hàng thứ 2" })).toBeVisible();
    await expect(form.getByLabel("Câu mời")).toHaveValue(UNION_TEXT.invite);
    await expect(form.getByLabel("Dòng quà")).toHaveValue(UNION_TEXT.giftLine);
    await expect(form.getByLabel("Câu cảm ơn")).toHaveValue(UNION_TEXT.thanks);
    await expect(form.getByLabel("Dòng phần thưởng")).toHaveValue(UNION_TEXT.rewardLine);
    await shot(page, "4-edit-dialog");
    await look(page, 2000);
    await form.getByRole("button", { name: "Lưu" }).click();
    await expect(form).toHaveCount(0);
    await expect(setsTable(page).locator("tbody tr td:first-child")).toHaveText([STUDY, UNION]);
  });

  await test.step("Hộp Thêm trường có ô Bộ câu bắt buộc", async () => {
    await openMenu(page, "Trường");
    await page.getByRole("button", { name: "Thêm trường" }).click();
    const form = page.getByRole("dialog", { name: "Thêm trường" });
    const sets = form.getByLabel("Bộ câu");
    await expect(sets.locator("option")).toHaveText(["Chọn bộ câu", STUDY, UNION]);
    await expect(sets).toHaveValue("");
    await shot(page, "5-add-school");
    await form.getByRole("button", { name: "Tạo trường" }).click();
    await expect(sets).toHaveAttribute("aria-invalid", "true");
    await expect(form.getByText("Chọn bộ câu", { exact: true }).last()).toBeVisible();
    await shot(page, "6-add-school-errors");
    await form.getByRole("button", { name: "Huỷ" }).click();
    await expect(form).toHaveCount(0);
  });

  await test.step("Sửa trường: đổi từ Quỹ khuyến học sang Quỹ công tác Đoàn", async () => {
    const edit = page.getByRole("button", { name: `Sửa trường ${VIDEO_SCHOOL.name}` });
    await edit.click();
    const form = page.getByRole("dialog", { name: "Sửa trường" });
    const sets = form.getByLabel("Bộ câu");
    await expect(sets.locator("option")).toHaveText([STUDY, UNION]);
    await expect(sets.locator("option:checked")).toHaveText(STUDY);
    await sets.selectOption({ label: UNION });
    await note(page, [`${VIDEO_SCHOOL.name} tặng vào quỹ của Đoàn.`], 2500);
    await shot(page, "7-edit-school");
    await form.getByRole("button", { name: "Lưu" }).click();
    await expect(form).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    await edit.click();
    await expect(form.getByLabel("Bộ câu").locator("option:checked")).toHaveText(UNION);
    await form.getByRole("button", { name: "Huỷ" }).click();
  });
});
