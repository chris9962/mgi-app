import type { APIRequestContext, Page } from "@playwright/test";
import { VIDEO_PASSWORD, VIDEO_SCHOOL, VIDEO_USERS } from "../../../scripts/video-data";
import { thanksDialog } from "../../edge-student-support";
import { ADMIN, PHONE, STUDENT, apiStudent, expect, note, test } from "../support";
import { flowVideo } from "../video";

const NAME = "Nguyễn Gia Hân";
const CLASS = "10A2";
const PHONE_NUMBER = "0905123456";
const PARENT_PHONE = "0912345678";
const DOB = `${new Date().getFullYear() - 16}-05-20`;
const BANK = "Ngân hàng TMCP Quân đội (MB Bank)";
let customerId = "";

test.use({
  ...PHONE,
  baseURL: STUDENT,
  video: flowVideo(390, 844),
  permissions: ["clipboard-read", "clipboard-write"],
});

const look = (page: Page, ms = 1500) => page.waitForTimeout(ms);
const card = (page: Page, title: string, description: string) =>
  page.screencast.showChapter(title, { description, duration: 3000 });

async function ok(res: Awaited<ReturnType<APIRequestContext["post"]>>) {
  expect(res.ok(), await res.text()).toBe(true);
  return res;
}

// Hồ sơ cũ dựng trước khi trang mở: tải ảnh mất vài giây, nằm trong test thì video có đoạn trắng.
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext();
  const s = await apiStudent(
    { request },
    { fullName: NAME, className: CLASS, phone: PHONE_NUMBER },
    [BANK],
    { schoolId: VIDEO_SCHOOL.id },
  );
  customerId = s.id;
  await request.dispose();
});

test("Học sinh khai trùng hồ sơ, mở link đăng nhập nhân viên gửi", async ({ page, playwright }) => {
  const staff = await playwright.request.newContext({
    baseURL: ADMIN,
    extraHTTPHeaders: { Origin: ADMIN },
  });
  await ok(
    await staff.post("/api/admin/login", {
      data: { username: VIDEO_USERS.lan.username, password: VIDEO_PASSWORD },
    }),
  );
  let link = "";

  await test.step("Máy khác: mở link QR của trường", async () => {
    await page.goto(`/t/${VIDEO_SCHOOL.id}`);
    await expect(page.getByRole("heading", { level: 1, name: "Thông tin" })).toBeVisible({
      timeout: 20_000,
    });
    await card(page, "Học sinh đã có hồ sơ", `${NAME} mở web trên máy không còn hồ sơ cũ.`);
  });

  await test.step("Khai lại họ tên, lớp, SĐT như hồ sơ cũ", async () => {
    await page.getByLabel("Họ và tên", { exact: true }).pressSequentially(NAME, { delay: 40 });
    await page.getByLabel("Lớp").pressSequentially(CLASS, { delay: 40 });
    await page.getByLabel("Ngày sinh").fill(DOB);
    await page.getByLabel("SĐT", { exact: true }).pressSequentially(PHONE_NUMBER, { delay: 40 });
    await page.getByLabel("SĐT phụ huynh").pressSequentially(PARENT_PHONE, { delay: 40 });
    await page.getByRole("button", { name: "điều khoản xử lý dữ liệu cá nhân" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Đồng ý" }).click();
    await expect(page.getByRole("checkbox", { name: "Đồng ý" })).toBeChecked();
    await look(page);
    await page.getByRole("button", { name: "Tiếp tục" }).click();
  });

  await test.step("Web báo Thông tin đã có hồ sơ", async () => {
    await expect(page.getByRole("heading", { name: "Thông tin đã có hồ sơ" })).toBeVisible();
    await expect(page.getByText("0905 123 456")).toBeVisible();
    await look(page, 2500);
  });

  await test.step("Bấm Sao chép và mở Zalo, dán và gửi", async () => {
    // Zalo mở ở tab mới, ngoài khung quay; chặn lại để lượt quay không gọi ra ngoài.
    await page
      .context()
      .route("https://zalo.me/**", (r) => r.fulfill({ contentType: "text/html", body: "" }));
    const [popup] = await Promise.all([
      page.context().waitForEvent("page"),
      page.getByRole("link", { name: "Sao chép và mở Zalo" }).click(),
    ]);
    await popup.close();
    await expect(page.getByText("Đã sao chép")).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    await note(page, ["Đã sao chép:", copied], 3500);
    await card(page, "Nhắn Zalo hỗ trợ", "Dán thông tin vừa sao chép và gửi.");
  });

  await test.step("Nhân viên xác thực, gửi link đăng nhập qua Zalo", async () => {
    const res = await ok(await staff.post(`/api/admin/customers/${customerId}/login-link`));
    link = (await res.json()).url;
    await card(page, "Nhân viên gửi link đăng nhập", "Link dùng 1 lần, hết hạn sau 7 ngày.");
    await note(page, ["Tin Zalo của nhân viên:", link], 3500);
  });

  await test.step("Mở link: web vào thẳng hồ sơ cũ", async () => {
    await page.goto(link);
    const thanks = thanksDialog(page);
    await expect(thanks).toBeVisible({ timeout: 20_000 });
    await look(page);
    await thanks.getByRole("button", { name: "Đóng" }).last().click();
    await expect(thanks).toHaveCount(0);
    await expect(page.getByRole("heading", { name: `${NAME} - ${CLASS}` })).toBeVisible();
    await expect(page.getByText("Chờ kiểm tra")).toBeVisible();
    await expect(page).toHaveURL(`${STUDENT}/`);
    await look(page, 2500);
  });

  await test.step("Mở lại link đã dùng: Link đã hết hạn, thanh hồ sơ mở lại hồ sơ trên máy", async () => {
    await page.goto(link);
    await expect(page.getByRole("heading", { name: "Link đã hết hạn" })).toBeVisible();
    await page.getByRole("button", { name: NAME }).click();
    await page
      .getByRole("dialog", { name: "Hồ sơ trên máy này" })
      .getByRole("button", { name: NAME })
      .click();
    await expect(page.getByRole("heading", { name: `${NAME} - ${CLASS}` })).toBeVisible();
    await look(page, 2000);
  });

  await test.step("Máy chưa đăng nhập mở link đã dùng: Link đã hết hạn", async () => {
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
    await page.goto(link);
    await expect(page.getByRole("heading", { name: "Link đã hết hạn" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Hỗ trợ qua Zalo" })).toBeVisible();
    await look(page, 2500);
  });

  await staff.dispose();
});
