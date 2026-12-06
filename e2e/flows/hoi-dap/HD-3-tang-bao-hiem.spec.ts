import { VIDEO_PASSWORD, VIDEO_SCHOOL, VIDEO_USERS } from "../../../scripts/video-data";
import { apiReview, apiStudent, expect, loginAs, note, openMenu, test } from "../support";
import { MB, adminRequest, look } from "./support";

const INFO = { fullName: "Võ Quốc Huy", className: "12A1", parentPhone: "0987345678" };

// Mã voucher cấp khi học sinh có ngân hàng Đạt đầu tiên.
test.beforeAll(async ({ playwright }) => {
  const request = await adminRequest(playwright);
  const s = await apiStudent({ request }, INFO, [MB], { schoolId: VIDEO_SCHOOL.id });
  await apiReview({ request }, s.banks[0].id, "passed");
  await request.dispose();
});

test("Làm sao tặng bảo hiểm cho học sinh?", async ({ page }) => {
  const dialog = page.getByRole("dialog");
  const row = page.getByRole("row", { name: new RegExp(INFO.fullName) });
  const product = dialog.getByLabel("Loại bảo hiểm");

  await test.step("Mở Mã voucher, tìm học sinh", async () => {
    await loginAs(page, VIDEO_USERS.thao.username, VIDEO_PASSWORD);
    await openMenu(page, "Mã voucher");
    await look(page);
    const box = page.getByRole("search").getByPlaceholder("Mã voucher, họ tên, SĐT phụ huynh…");
    await box.pressSequentially(INFO.parentPhone, { delay: 40 });
    await box.press("Enter");
    await page.waitForURL(/[?&]q=/);
    await expect(page.getByRole("row")).toHaveCount(2);
    await note(page, ["Tìm theo mã voucher, họ tên hoặc SĐT phụ huynh."], 2500);
  });

  await test.step("Bấm Tặng bảo hiểm, chọn loại bảo hiểm", async () => {
    await row.getByRole("button", { name: `Tặng bảo hiểm cho ${INFO.fullName}` }).click();
    await expect(dialog.getByLabel("Họ tên học sinh")).toHaveValue(INFO.fullName);
    await look(page);
    for (const label of [
      "Bảo hiểm tai nạn học sinh 1 năm",
      "Bảo hiểm tai nạn hộ sử dụng điện 1 năm",
      "Bảo hiểm xe máy 1 năm",
    ]) {
      await product.selectOption({ label });
      await look(page, 1000);
    }
  });

  await test.step("Nhập ô còn thiếu, bấm Tạo đơn", async () => {
    await note(page, ["Thông tin có trong hồ sơ đã điền sẵn. Nhập các ô còn trống."], 3000);
    await dialog.getByLabel("Địa chỉ").pressSequentially("25 Trần Phú, Phường 2", { delay: 40 });
    await dialog.getByLabel("Biển số xe").pressSequentially("84B1-456.78", { delay: 40 });
    await look(page);
    await dialog.getByRole("button", { name: "Tạo đơn" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row).toContainText("Chờ tạo");
    await look(page);
    await note(
      page,
      ["App gửi đơn sang PVI.", "PVI cấp giấy chứng nhận xong thì đơn chuyển Hoàn thành."],
      3500,
    );
  });
});
