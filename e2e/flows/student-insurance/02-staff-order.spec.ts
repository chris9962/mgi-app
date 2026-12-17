import type { APIRequestContext } from "@playwright/test";
import { VIDEO_PASSWORD, VIDEO_USERS } from "../../../scripts/video-data";
import { adminRequest, look, show, vietnamDayShift } from "../gift-rule/support";
import { expect, loginAs, note, openMenu, test, videoWorkers } from "../support";
import { PRODUCT, insuredStudent } from "./support";

const PARENT = "Phạm Quốc Dũng";
const INFO = {
  fullName: "Phạm Gia Hân",
  className: "10A2",
  phone: "0987123458",
  dob: vietnamDayShift(15, -40),
  parentPhone: "0912345679",
};

let staff: APIRequestContext;
let code: string;

test.beforeAll(async ({ playwright }) => {
  staff = await adminRequest(playwright);
  ({ code } = await insuredStudent(staff, INFO));
});
test.afterAll(() => staff.dispose());

test("Nhân viên tạo đơn bảo hiểm tai nạn học sinh, app gửi PVI", async ({ page }) => {
  const dialog = page.getByRole("dialog");
  const row = page.getByRole("row", { name: new RegExp(INFO.fullName) });

  await test.step("Mở Mã voucher, tìm mã", async () => {
    await loginAs(page, VIDEO_USERS.thao.username, VIDEO_PASSWORD);
    await openMenu(page, "Mã voucher");
    const box = page.getByRole("search").getByPlaceholder("Mã voucher, họ tên, SĐT…");
    await box.pressSequentially(code, { delay: 40 });
    await box.press("Enter");
    await page.waitForURL(/[?&]q=/);
    await look(page);
  });

  await test.step("Tặng bảo hiểm: thêm Ngày sinh, Giới tính, Họ tên phụ huynh", async () => {
    await page.getByRole("button", { name: `Tặng bảo hiểm cho ${INFO.fullName}` }).click();
    await dialog.getByLabel("Loại bảo hiểm").selectOption({ label: PRODUCT });
    await look(page, 2000);
    await note(page, ["Học sinh dưới 18 tuổi nên có ô Họ tên phụ huynh."], 3000);
    await dialog.getByLabel("Giới tính").selectOption({ label: "Nữ" });
    await dialog.getByLabel("Họ tên phụ huynh").pressSequentially(PARENT, { delay: 60 });
    await look(page);
    await dialog.getByRole("button", { name: "Tạo đơn" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row).toContainText("Chờ tạo");
    await look(page);
  });

  await test.step("Chi tiết đơn", async () => {
    await row.getByRole("link", { name: /^Xem đơn bảo hiểm/ }).click();
    await page.waitForURL(/\/insurance\//);
    await page.waitForLoadState("networkidle");
    const main = page.locator("main");
    for (const text of ["100.000 đồng", "50.000.000 đồng", PARENT])
      await expect(main.getByText(text, { exact: true })).toBeVisible();
    await note(page, ["Phí 100.000 đồng, số tiền bảo hiểm 50.000.000 đồng."], 3500);
    await look(page);
  });

  await test.step("App gửi đơn sang PVI, đơn Hoàn thành", async () => {
    videoWorkers();
    await page.screencast.showChapter("App tự gửi đơn sang PVI", {
      description: "PVI cấp số giấy, app lưu ảnh giấy chứng nhận vào đơn.",
      duration: 3000,
    });
    await page.reload();
    const image = page.getByRole("img", { name: `Giấy chứng nhận của ${INFO.fullName}` });
    await expect(image).toHaveJSProperty("complete", true, { timeout: 20_000 });
    await expect(page.getByText("Hoàn thành").first()).toBeVisible();
    await note(page, ["Clip dùng ảnh minh hoạ thay giấy thật của PVI."], 3500);
    await show(page.getByRole("heading", { name: "Dòng thời gian" }));
    await look(page, 3000);
  });
});
