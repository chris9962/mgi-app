import type { APIRequestContext, Page } from "@playwright/test";
import { VIDEO_PASSWORD, VIDEO_USERS } from "../../../scripts/video-data";
import { adminRequest, look, show, vietnamDayShift } from "../gift-rule/support";
import { ADMIN, expect, loginAs, logout, note, openMenu, search, test } from "../support";
import { PRODUCT, insuredStudent } from "../student-insurance/support";

const FIRST = {
  fullName: "Lê Minh Châu",
  className: "12A1",
  phone: "0987123461",
  dob: vietnamDayShift(19),
  parentPhone: "0912345681",
};
const SECOND = {
  fullName: "Võ Hoàng Nam",
  className: "12A3",
  phone: "0987123462",
  dob: vietnamDayShift(19, -20),
  parentPhone: "0912345682",
};

let staff: APIRequestContext;
let firstCode: string;
let secondVoucherId: string;

test.beforeAll(async ({ playwright }) => {
  staff = await adminRequest(playwright);
  ({ code: firstCode } = await insuredStudent(staff, FIRST));
  await insuredStudent(staff, SECOND);
  const list = await staff.get(
    `${ADMIN}/api/admin/vouchers?q=${encodeURIComponent(SECOND.fullName)}`,
  );
  secondVoucherId = (await list.json()).rows[0].id;
});
test.afterAll(() => staff.dispose());

const card = (page: Page) => page.getByRole("region", { name: "Gửi đơn qua API PVI" });
const studentSwitch = (page: Page) => card(page).getByRole("switch", { name: "Tai nạn học sinh" });

async function openSettings(page: Page) {
  await openMenu(page, "Cài đặt");
  await show(card(page));
}

test("Bật tắt gửi đơn qua API PVI theo loại bảo hiểm", async ({ page }) => {
  const dialog = page.getByRole("dialog");
  const row = page.getByRole("row", { name: new RegExp(FIRST.fullName) });

  await test.step("Quản trị mở Cài đặt: Tai nạn học sinh đang Làm tay", async () => {
    await loginAs(page, VIDEO_USERS.admin.username, VIDEO_PASSWORD);
    await page.screencast.showChapter("Gửi đơn qua API PVI", {
      description: "Mỗi loại bảo hiểm một công tắc ở trang Cài đặt.",
      duration: 3000,
    });
    await openSettings(page);
    await expect(studentSwitch(page)).not.toBeChecked();
    await expect(card(page)).toContainText("Làm tay");
    await note(page, ["Xe máy, Tai nạn điện: Gửi API.", "Tai nạn học sinh: Làm tay."], 3500);
    await logout(page);
  });

  await test.step("Nhân viên tặng bảo hiểm tai nạn học sinh: đơn vào Chờ làm tay", async () => {
    await loginAs(page, VIDEO_USERS.thao.username, VIDEO_PASSWORD);
    await openMenu(page, "Mã voucher");
    await search(page, "Mã voucher, họ tên, SĐT…", firstCode);
    await page.getByRole("button", { name: `Tặng bảo hiểm cho ${FIRST.fullName}` }).click();
    await dialog.getByLabel("Loại bảo hiểm").selectOption({ label: PRODUCT });
    await dialog.getByLabel("Giới tính").selectOption({ label: "Nữ" });
    await dialog.getByLabel("CCCD của học sinh").pressSequentially("079206001234", { delay: 40 });
    await look(page);
    await dialog.getByRole("button", { name: "Tạo đơn" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row).toContainText("Chờ làm tay");
    await look(page);
  });

  await test.step("Chi tiết đơn: không có nút Gửi lại PVI, dòng thời gian ghi lý do", async () => {
    await row.getByRole("link", { name: /^Xem đơn bảo hiểm/ }).click();
    await page.waitForURL(/\/insurance\//);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("button", { name: "Nhận làm tay" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Gửi lại PVI" })).toHaveCount(0);
    const reason = page.getByText("Tạo đơn. API PVI đang tắt cho Tai nạn học sinh");
    await show(reason);
    await note(page, ["Nút Gửi lại PVI ẩn khi loại bảo hiểm đang tắt API."], 3500);
    await logout(page);
  });

  await test.step("Quản trị bật API cho Tai nạn học sinh", async () => {
    await loginAs(page, VIDEO_USERS.admin.username, VIDEO_PASSWORD);
    await openSettings(page);
    await studentSwitch(page).click();
    await expect(studentSwitch(page)).toBeChecked();
    await look(page);
    await page.getByRole("button", { name: "Lưu cấu hình" }).click();
    await expect(page.locator("main").getByRole("status")).toHaveText("Đã lưu cấu hình.");
    await look(page, 2000);
  });

  await test.step("Đơn thứ hai tạo lúc API bật: Chờ tạo", async () => {
    const created = await staff.post(`${ADMIN}/api/admin/vouchers/${secondVoucherId}/insurance`, {
      headers: { Origin: ADMIN },
      data: {
        product: "student",
        startDate: vietnamDayShift(0, 1),
        fullName: SECOND.fullName,
        className: SECOND.className,
        dob: SECOND.dob,
        gender: "male",
        idNumber: "079206004321",
        schoolName: "THPT Nguyễn Du",
      },
    });
    expect(created.status(), await created.text()).toBe(201);
    await openMenu(page, "Bảo hiểm");
    await search(page, "Học sinh, mã đơn, số giấy chứng nhận…", SECOND.fullName);
    const second = page.getByRole("row", { name: new RegExp(SECOND.fullName) });
    await expect(second).toContainText("Chờ tạo");
    await show(second);
    await note(page, ["Worker không chạy trong clip nên đơn còn ở Chờ tạo."], 3000);
  });

  await test.step("Quản trị tắt API: đơn Chờ tạo chuyển sang Chờ làm tay", async () => {
    await openSettings(page);
    await studentSwitch(page).click();
    await expect(studentSwitch(page)).not.toBeChecked();
    await page.getByRole("button", { name: "Lưu cấu hình" }).click();
    await expect(page.locator("main").getByRole("status")).toHaveText(
      "Đã lưu cấu hình. 1 đơn Tai nạn học sinh đang Chờ tạo chuyển sang Chờ làm tay.",
    );
    await look(page, 3000);
    await openMenu(page, "Bảo hiểm");
    await search(page, "Học sinh, mã đơn, số giấy chứng nhận…", SECOND.fullName);
    const second = page.getByRole("row", { name: new RegExp(SECOND.fullName) });
    await expect(second).toContainText("Chờ làm tay");
    await second.getByRole("link").first().click();
    await page.waitForURL(/\/insurance\//);
    await page.waitForLoadState("networkidle");
    await show(page.getByText("Tắt API PVI, chuyển sang làm tay"));
    await look(page, 3000);
  });
});
