import QRCode from "qrcode";
import { VIDEO_PASSWORD, VIDEO_USERS } from "../../../scripts/video-data";
import { expect, loginAs, note, openMenu, test } from "../support";
import { look, show } from "./support";

const SHB = "Ngân hàng TMCP Sài Gòn - Hà Nội (SHB)";
const SPP = "ShopeePay";
const NAME = "SHB Lê Quý Đôn";

test("Hộp Thêm mã: số tiền quà từ 10.000 tới 50.000 đồng, ảnh QR bắt buộc", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Thêm mã giới thiệu" });
  const amount = dialog.getByLabel("Số tiền quà");
  const create = dialog.getByRole("button", { name: "Tạo mã" });
  const amountError = dialog.getByText("Số tiền quà từ 10.000 tới 50.000 đồng");

  async function typeAmount(value: string) {
    await amount.fill("");
    await amount.pressSequentially(value, { delay: 60 });
    await create.click();
  }

  await test.step("Mở Mã giới thiệu, bấm Thêm mã", async () => {
    await loginAs(page, VIDEO_USERS.admin.username, VIDEO_PASSWORD);
    await openMenu(page, "Mã giới thiệu", "Cấu hình dữ liệu");
    await page.getByRole("button", { name: "Thêm mã" }).click();
    await expect(dialog).toBeVisible();
    await look(page);
  });

  await test.step("Chọn ShopeePay: ví không có ô Số tiền quà", async () => {
    await dialog.getByLabel("Ngân hàng").selectOption({ label: SPP });
    await expect(amount).toHaveCount(0);
    await look(page);
    await note(
      page,
      ["Ví ShopeePay tặng 80.000 xu và voucher.", "Hộp không có ô Số tiền quà."],
      3500,
    );
  });

  await test.step("Chọn SHB: Người chuyển quà chỉ có Ngân hàng tự chuyển, quà điền sẵn 30.000", async () => {
    await dialog.getByLabel("Ngân hàng").selectOption({ label: SHB });
    const payer = dialog.getByLabel("Người chuyển quà");
    await expect(payer.locator("option")).toHaveCount(1);
    await expect(payer).toHaveValue("bank");
    await expect(amount).toHaveValue("30.000");
    await show(amount);
    await note(
      page,
      ["Người chuyển quà chỉ có Ngân hàng tự chuyển.", "Số tiền quà điền sẵn 30.000 đồng."],
      3500,
    );
  });

  await test.step("Chưa chọn ảnh QR, bấm Tạo mã: báo lỗi", async () => {
    await dialog.getByLabel("Tên hiển thị").pressSequentially(NAME, { delay: 40 });
    await create.click();
    const qrError = dialog.getByText("Chưa chọn ảnh QR");
    await expect(qrError).toBeVisible();
    await show(qrError);
    await note(page, ["Mã giới thiệu phải có ảnh QR."], 3000);
  });

  await test.step("Số tiền quà 60.000 và 5.000: báo lỗi", async () => {
    await typeAmount("60000");
    await expect(amountError).toBeVisible();
    await show(amountError);
    await look(page);
    await typeAmount("5000");
    await expect(amountError).toBeVisible();
    await note(page, ["Số tiền quà từ 10.000 tới 50.000 đồng."], 3000);
  });

  await test.step("Số tiền quà 50.000, chọn ảnh QR, bấm Tạo mã", async () => {
    await amount.fill("");
    await amount.pressSequentially("50000", { delay: 60 });
    const qr = await QRCode.toBuffer("https://www.shb.com.vn", { width: 400, margin: 2 });
    const chooser = page.waitForEvent("filechooser");
    await dialog.getByRole("button", { name: "Chọn ảnh QR" }).click();
    await (await chooser).setFiles({ name: "qr-shb.png", mimeType: "image/png", buffer: qr });
    await expect(dialog.getByRole("img", { name: "Ảnh QR đã chọn" })).toBeVisible();
    await dialog
      .getByLabel("Mã text (Mã giới thiệu)")
      .pressSequentially("LQD-SHB-01", { delay: 40 });
    await look(page);
    await create.click();
    await expect(dialog).toHaveCount(0);
    const row = page.getByRole("row", { name: new RegExp(NAME) });
    await expect(row).toBeVisible();
    await show(row);
    await look(page, 2000);
  });
});
