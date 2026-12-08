import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { VIDEO_PASSWORD, VIDEO_USERS } from "../../../scripts/video-data";
import { ADMIN, expect } from "../support";

export const MB = "Ngân hàng TMCP Quân đội (MB Bank)";
export const TPB = "Ngân hàng TMCP Tiên Phong (TPBank)";

// HD-6 tạo hướng dẫn này cho MB trên màn hình, HD-7 chọn nó cho mã của MB.
export const GUIDE_WITH_CODE = { name: "Nhập mã trong app", codeTitle: "Sao chép mã giới thiệu" };

export const look = (page: Page, ms = 1500) => page.waitForTimeout(ms);

export async function show(target: Locator) {
  await target.evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" }));
  await look(target.page(), 1000);
}

// Dữ liệu dựng trước khi trang mở để clip không có đoạn chờ; Đạt qua API cần phiên của Quản trị.
export async function adminRequest(playwright: {
  request: { newContext: () => Promise<APIRequestContext> };
}) {
  const request = await playwright.request.newContext();
  const login = await request.post(`${ADMIN}/api/admin/login`, {
    headers: { Origin: ADMIN },
    data: { username: VIDEO_USERS.admin.username, password: VIDEO_PASSWORD },
  });
  expect(login.ok(), await login.text()).toBe(true);
  return request;
}

export async function openCustomer(page: Page, phone: string, fullName: string) {
  const box = page.getByRole("search").getByPlaceholder("Họ tên, SĐT phụ huynh…");
  await box.pressSequentially(phone, { delay: 40 });
  await box.press("Enter");
  await page.waitForURL(/[?&]q=/);
  await page.waitForLoadState("networkidle");
  await look(page, 800);
  await page.getByRole("link", { name: fullName }).click();
  await page.waitForURL(/\/customers\/[0-9a-f-]{36}/);
  await page.waitForLoadState("networkidle");
}

export async function openTab(page: Page, label: string) {
  await page
    .getByRole("navigation", { name: "Hồ sơ học sinh" })
    .getByRole("link", { name: new RegExp(`^${label}`) })
    .click();
  await page.waitForURL(/[?&]tab=/);
  await page.waitForLoadState("networkidle");
}
