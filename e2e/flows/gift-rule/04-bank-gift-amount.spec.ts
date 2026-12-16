import { VIDEO_PASSWORD, VIDEO_USERS } from "../../../scripts/video-data";
import { expect, loginAs, note, openMenu, test } from "../support";
import { look, show } from "./support";

// Sửa số tiền ở TPBank: các flow khác chạy cùng DB và đọc 30.000 của MB Bank.
const TPB = "Ngân hàng TMCP Tiên Phong (TPBank)";
const MB = "Ngân hàng TMCP Quân đội (MB Bank)";
const SPP = "ShopeePay";

test("Số tiền quà ở form Ngân hàng, hướng dẫn của ngân hàng chỉ còn video và ảnh, mã giới thiệu phải có link", async ({
  page,
}) => {
  const dialog = page.getByRole("dialog");
  const save = dialog.getByRole("button", { name: "Lưu", exact: true });

  await test.step("Mở Ngân hàng, bấm Sửa TPBank", async () => {
    await loginAs(page, VIDEO_USERS.admin.username, VIDEO_PASSWORD);
    await openMenu(page, "Ngân hàng", "Cấu hình dữ liệu");
    await page.getByRole("button", { name: `Sửa ngân hàng ${TPB}` }).click();
    await expect(dialog.getByLabel("Số tiền quà")).toHaveValue("30.000");
    await look(page);
  });

  await test.step("Nhập Số tiền quà 120.000, bấm Lưu", async () => {
    const amount = dialog.getByLabel("Số tiền quà");
    await show(amount);
    await amount.fill("");
    await amount.pressSequentially("120.000", { delay: 80 });
    await note(page, ["Mỗi ngân hàng một số tiền, không giới hạn 10.000 tới 50.000."], 3500);
    await save.click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole("button", { name: `Sửa ngân hàng ${TPB}` }).click();
    await expect(dialog.getByLabel("Số tiền quà")).toHaveValue("120.000");
    await look(page);
    await dialog.getByRole("button", { name: "Huỷ", exact: true }).click();
  });

  await test.step("ShopeePay: ô đổi thành Số xu tặng", async () => {
    await page.getByRole("button", { name: `Sửa ngân hàng ${SPP}` }).click();
    await expect(dialog.getByLabel("Số xu tặng")).toHaveValue("80.000");
    await expect(dialog.getByLabel("Số tiền quà")).toHaveCount(0);
    await show(dialog.getByLabel("Số xu tặng"));
    await look(page, 2500);
    await dialog.getByRole("button", { name: "Huỷ", exact: true }).click();
  });

  await test.step("Hướng dẫn MB Bank: tên, Video hướng dẫn, Ảnh cần nộp", async () => {
    await page.getByRole("button", { name: `Hướng dẫn mở tài khoản ${MB}` }).click();
    await expect(dialog.getByText("Video hướng dẫn")).toBeVisible();
    await expect(dialog.getByText("Xem trước")).toHaveCount(0);
    await look(page, 3000);
    await dialog.getByRole("button", { name: "Huỷ", exact: true }).click();
  });

  await test.step("Hướng dẫn ShopeePay: giữ form 4 bước và cột Xem trước", async () => {
    await page.getByRole("button", { name: `Hướng dẫn mở tài khoản ${SPP}` }).click();
    await expect(dialog.getByText("Xem trước")).toBeVisible();
    await look(page, 3000);
    await dialog.getByRole("button", { name: "Huỷ", exact: true }).click();
  });

  await test.step("Mã giới thiệu của ngân hàng: bỏ trống link thì báo lỗi", async () => {
    await openMenu(page, "Mã giới thiệu", "Cấu hình dữ liệu");
    const row = page.getByRole("row", { name: /MB Bank/ }).first();
    await row.getByRole("button", { name: /^Sửa mã/ }).click();
    await expect(dialog.getByLabel("Số tiền quà")).toHaveCount(0);
    const link = dialog.getByLabel("Link mở tài khoản trong QR");
    await show(link);
    await link.fill("");
    await save.click();
    await expect(link).toHaveAccessibleDescription("Nhập link mở tài khoản trong QR");
    await show(link);
    await look(page, 3000);
  });
});
