import type { Locator, Page } from "@playwright/test";
import { VIDEO_PASSWORD, VIDEO_SCHOOL, VIDEO_USERS } from "../../../scripts/video-data";
import {
  STUDENT,
  apiStudent,
  expect,
  loginAs,
  note,
  openMenu,
  test,
  type Student,
} from "../support";

const INFO = { fullName: "Lê Hoàng Phúc", className: "11A1", parentPhone: "0938765432" };
const BANK = "Ngân hàng TMCP Quân đội (MB Bank)";
let student: Student;

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const look = (page: Page, ms = 1500) => page.waitForTimeout(ms);
const show = async (target: Locator) => {
  await target.evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" }));
  await look(target.page(), 1000);
};

// Hồ sơ dựng trước khi trang mở để video không có đoạn chờ.
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext();
  student = await apiStudent({ request }, INFO, [BANK], {
    schoolId: VIDEO_SCHOOL.id,
    submit: false,
  });
  await request.dispose();
});

test("Nhân viên tạo link đăng nhập, đăng xuất học sinh", async ({ page }) => {
  const sessionCard = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Phiên đăng nhập" }) });

  await test.step("Nhân viên đăng nhập, mở Hồ sơ học sinh", async () => {
    await loginAs(page, VIDEO_USERS.lan.username, VIDEO_PASSWORD);
    await openMenu(page, "Hồ sơ học sinh");
    await look(page);
  });

  await test.step("Học sinh nhắn Zalo hỗ trợ kèm thông tin đã sao chép", async () => {
    await note(
      page,
      [
        "Tin nhắn tới Zalo hỗ trợ:",
        `${INFO.fullName} - ${INFO.className} - ${VIDEO_SCHOOL.name} - SĐT phụ huynh 0938 765 432`,
      ],
      4000,
    );
    await note(page, ["Nhân viên xác thực phụ huynh qua Zalo cá nhân theo 4 bước."], 3000);
  });

  await test.step("Tìm hồ sơ theo SĐT phụ huynh", async () => {
    const box = page.getByRole("search").getByPlaceholder("Họ tên, SĐT phụ huynh…");
    await box.pressSequentially(INFO.parentPhone, { delay: 40 });
    await box.press("Enter");
    await page.waitForURL(/[?&]q=/);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("link", { name: INFO.fullName })).toBeVisible();
    await look(page);
  });

  await test.step("Mở hồ sơ, xem thẻ Phiên đăng nhập", async () => {
    await page.getByRole("link", { name: INFO.fullName }).click();
    await page.waitForURL(/\/customers\/[0-9a-f-]{36}/);
    await page.waitForLoadState("networkidle");
    await expect(sessionCard.getByText("Đang đăng nhập")).toBeVisible();
    await show(sessionCard);
    await look(page, 2500);
  });

  await test.step("Bấm Tạo link đăng nhập, sao chép link", async () => {
    await sessionCard.getByRole("button", { name: "Tạo link đăng nhập" }).click();
    const dialog = page.getByRole("dialog", { name: "Link đăng nhập" });
    await expect(dialog.getByLabel("Link", { exact: true })).toHaveValue(/\/r\/[A-Za-z0-9_-]{20}$/);
    await look(page);
    await dialog.getByRole("button", { name: "Sao chép link" }).click();
    await expect(dialog.getByText("Đã sao chép")).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    await note(page, ["Gửi link qua Zalo cho học sinh:", copied], 3500);
    await dialog.getByRole("button", { name: "Đóng" }).first().click();
    await expect(dialog).toHaveCount(0);
  });

  await test.step("Bấm Đăng xuất học sinh", async () => {
    await sessionCard.getByRole("button", { name: "Đăng xuất học sinh" }).click();
    const confirm = page.getByRole("dialog", { name: "Đăng xuất học sinh" });
    await expect(confirm).toContainText(`Đăng xuất ${INFO.fullName}?`);
    await look(page);
    await confirm.getByRole("button", { name: "Đăng xuất học sinh" }).click();
    await expect(confirm).toHaveCount(0);
    await expect(sessionCard.getByText("Chưa đăng nhập")).toBeVisible();
    await look(page, 2000);
  });

  await test.step("Máy của học sinh mở lại web: về bước 1", async () => {
    const me = await page.request.get(`${STUDENT}/api/customers/me`, {
      headers: { Origin: STUDENT, Authorization: `Bearer ${student.token}` },
    });
    expect(me.status()).toBe(401);
    await note(page, ["Máy của học sinh mở lại web: token hết hiệu lực, web về bước 1."], 3000);
  });
});
