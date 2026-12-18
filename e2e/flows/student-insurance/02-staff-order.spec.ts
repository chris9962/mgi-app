import type { APIRequestContext } from "@playwright/test";
import { VIDEO_PASSWORD, VIDEO_USERS } from "../../../scripts/video-data";
import { adminRequest, look, show, vietnamDayShift } from "../gift-rule/support";
import {
  expect,
  loginAs,
  logout,
  note,
  openMenu,
  test,
  videoPviRoute,
  videoWorkers,
} from "../support";
import { PRODUCT, insuredStudent } from "./support";

const PARENT = "Phạm Quốc Dũng";
const ID_NUMBER = "079211004567";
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
  // Clip quay luồng app gửi PVI của việc #111; từ việc #115 tai nạn học sinh mặc định làm tay.
  videoPviRoute("student", "api");
  staff = await adminRequest(playwright);
  ({ code } = await insuredStudent(staff, INFO));
});
test.afterAll(() => staff.dispose());

test("Nhân viên tạo đơn bảo hiểm tai nạn học sinh, app gửi PVI, quyền Xem CCCD", async ({
  page,
}) => {
  const dialog = page.getByRole("dialog");
  const row = page.getByRole("row", { name: new RegExp(INFO.fullName) });
  const main = page.locator("main");
  const idNumber = main.getByText(ID_NUMBER, { exact: true });
  let orderUrl = "";

  await test.step("Mở Mã voucher, tìm mã", async () => {
    await loginAs(page, VIDEO_USERS.thao.username, VIDEO_PASSWORD);
    await openMenu(page, "Mã voucher");
    const box = page.getByRole("search").getByPlaceholder("Mã voucher, họ tên, SĐT…");
    await box.pressSequentially(code, { delay: 40 });
    await box.press("Enter");
    await page.waitForURL(/[?&]q=/);
    await look(page);
  });

  await test.step("Tặng bảo hiểm: thêm Ngày sinh, Giới tính, CCCD, Họ tên phụ huynh", async () => {
    await page.getByRole("button", { name: `Tặng bảo hiểm cho ${INFO.fullName}` }).click();
    await dialog.getByLabel("Loại bảo hiểm").selectOption({ label: PRODUCT });
    await look(page, 2000);
    await note(page, ["Học sinh dưới 18 tuổi nên có ô Họ tên phụ huynh."], 3000);
    await dialog.getByLabel("Giới tính").selectOption({ label: "Nữ" });
    await dialog.getByLabel("CCCD của học sinh").pressSequentially(ID_NUMBER, { delay: 60 });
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
    orderUrl = page.url();
    for (const text of ["100.000 đồng", "50.000.000 đồng", PARENT])
      await expect(main.getByText(text, { exact: true })).toBeVisible();
    await note(page, ["Phí 100.000 đồng, số tiền bảo hiểm 50.000.000 đồng."], 3500);
    await look(page);
    await expect(idNumber).toHaveCount(0);
    expect(await page.content()).not.toContain(ID_NUMBER);
    await show(main.getByText(PARENT, { exact: true }));
    await note(page, ["Tài khoản này chưa có quyền Xem CCCD nên không có dòng CCCD."], 4000);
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

  await test.step("Quản trị xem CCCD ở đơn, cấp quyền Xem CCCD cho nhân viên", async () => {
    await logout(page);
    await loginAs(page, VIDEO_USERS.admin.username, VIDEO_PASSWORD);
    await page.screencast.showChapter("Cấp quyền Xem CCCD", {
      description: "Quản trị và Quản lý xem được sẵn. Nhân viên phải được tick.",
      duration: 3500,
    });
    await page.goto(orderUrl);
    await page.waitForLoadState("networkidle");
    await expect(idNumber).toBeVisible();
    await show(idNumber);
    await look(page, 2000);
    await openMenu(page, "Tài khoản");
    await page.getByRole("link", { name: VIDEO_USERS.thao.fullName }).click();
    await page.waitForURL(/\/users\/[0-9a-f-]{36}/);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Sửa" }).click();
    const form = page.getByRole("dialog", { name: "Sửa tài khoản" });
    await show(form.getByLabel("Xem CCCD"));
    await form.getByLabel("Xem CCCD").check();
    await look(page, 2000);
    await form.getByRole("button", { name: "Lưu" }).click();
    await expect(page.getByRole("region", { name: "Quyền" })).toContainText("Xem CCCD");
    await look(page, 2000);
    await logout(page);
  });

  await test.step("Nhân viên đã có quyền thấy CCCD ở đơn", async () => {
    await loginAs(page, VIDEO_USERS.thao.username, VIDEO_PASSWORD);
    await page.goto(orderUrl);
    await page.waitForLoadState("networkidle");
    await expect(idNumber).toBeVisible();
    await show(idNumber);
    await note(page, ["Tài khoản đã có quyền Xem CCCD."], 4000);
  });
});
