import QRCode from "qrcode";
import { VIDEO_PASSWORD, VIDEO_SCHOOL, VIDEO_USERS } from "../../../scripts/video-data";
import { MB, look, show } from "../gift-rule/support";
import { ADMIN, expect, loginAs, note, test } from "../support";
import { CODE, VPBANK } from "./support";

test("Thêm mã VPBank có Mã DAO SALE, tìm theo Mã DAO SALE", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Thêm mã giới thiệu" });
  const bank = dialog.getByLabel("Ngân hàng", { exact: true });
  const dao = dialog.getByLabel("Mã DAO SALE");
  const row = page.getByRole("row", { name: new RegExp(CODE.displayName) });

  await loginAs(page, VIDEO_USERS.admin.username, VIDEO_PASSWORD);
  await page.goto(`${ADMIN}/banks/codes`);
  await page.waitForLoadState("networkidle");

  await test.step("Chỉ VPBank có ô Mã DAO SALE", async () => {
    await page.getByRole("button", { name: "Thêm mã" }).click();
    await bank.selectOption({ label: MB });
    await expect(dao).toHaveCount(0);
    await note(page, ["MB Bank: không có ô Mã DAO SALE."], 2500);
    await look(page, 2500);
    await bank.selectOption({ label: VPBANK });
    await expect(dao).toBeVisible();
    await note(page, ["VPBank: có thêm ô Mã DAO SALE."], 2500);
    await look(page, 2500);
  });

  await test.step("Nhập và tạo mã", async () => {
    await dialog.getByLabel("Tên hiển thị").pressSequentially(CODE.displayName, { delay: 30 });
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      dialog.getByRole("button", { name: "Chọn ảnh QR" }).click(),
    ]);
    await chooser.setFiles({
      name: "qr.png",
      mimeType: "image/png",
      buffer: await QRCode.toBuffer("https://www.vpbank.com.vn", { width: 400, margin: 2 }),
    });
    await expect(dialog.getByRole("img", { name: "Ảnh QR đã chọn" })).toBeVisible();
    await dialog.getByLabel("Mã text (Mã giới thiệu)").pressSequentially(CODE.code, { delay: 60 });
    await dao.pressSequentially(CODE.daoSale, { delay: 60 });
    await look(page, 2000);
    await page.screenshot({ path: "test-results/dao-sale-form.png" });
    await dialog
      .getByRole("combobox", { name: "Trường dùng mã này" })
      .pressSequentially(VIDEO_SCHOOL.name, { delay: 30 });
    await page.getByRole("option", { name: new RegExp(VIDEO_SCHOOL.name) }).click();
    await look(page, 800);
    await dialog.getByRole("button", { name: "Tạo mã" }).click();
    await expect(dialog).toHaveCount(0);
  });

  await test.step("Kho mã hiện và tìm theo Mã DAO SALE", async () => {
    await expect(row).toContainText(`${CODE.code}DAO SALE ${CODE.daoSale}`);
    await show(row);
    await look(page, 2000);
    await page.screenshot({ path: "test-results/dao-sale-codes.png" });
    const box = page.getByRole("search").getByPlaceholder("Tên hiển thị, mã text…");
    await box.pressSequentially(CODE.daoSale, { delay: 80 });
    await box.press("Enter");
    await page.waitForURL(/[?&]q=/);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(row).toBeVisible();
    await look(page, 2500);
  });
});
