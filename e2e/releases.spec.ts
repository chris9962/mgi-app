import { execFileSync } from "node:child_process";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  api,
  apiLogin,
  asUser,
  box,
  createUser,
  newPage,
  open,
  pageScroll,
  PHONE,
} from "./edge-config-support";
import { RELEASES } from "../src/lib/releases";

const LATEST = RELEASES[0];
const dialog = (page: Page) => page.getByRole("dialog", { name: LATEST.title });
const viewButton = (page: Page) => dialog(page).getByRole("button", { name: "Xem", exact: true });
const recheck = (page: Page) =>
  page.evaluate(() => void document.dispatchEvent(new Event("visibilitychange")));
const announce = (username: string) =>
  execFileSync("bun", ["--env-file=.env.local", "scripts/e2e-seed-release.ts", username], {
    encoding: "utf8",
    timeout: 60_000,
  });

// Mỗi test một tài khoản riêng: hộp thoại che màn hình của tài khoản dùng chung thì test khác fail.
async function newUser(browser: Browser, username: string, device?: object) {
  const admin = await asUser(browser, "zz_e2e_admin");
  const { password } = await createUser(admin, { fullName: "ZZE2E Bản cập nhật", username });
  await admin.context().close();
  return { password, page: await asUser(browser, username, password, device) };
}

test("bản cập nhật: số bản ở cuối sidebar mở danh sách, danh sách mở từng bản, bản nào cũng có nút quay lại", async ({
  browser,
}) => {
  const { page } = await newUser(browser, "zz_e2e_r_list");
  await open(page, "/profile");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const link = page.getByRole("link", { name: `Bản cập nhật v${LATEST.version}` });
  await expect(link).toHaveText(`v${LATEST.version}`);
  await link.click();
  await expect(page).toHaveURL(/\/releases$/);
  await expect(page.getByRole("heading", { level: 1, name: "Bản cập nhật" })).toBeVisible();
  expect(
    await page.locator("main a").evaluateAll((links) => links.map((a) => a.getAttribute("href"))),
  ).toEqual(RELEASES.map((r) => `/releases/${r.id}`));

  await page.locator("main").getByRole("link", { name: LATEST.title }).click();
  await expect(page).toHaveURL(new RegExp(`/releases/${LATEST.id}$`));
  await expect(page.getByRole("heading", { level: 1, name: LATEST.title })).toBeVisible();
  await expect(page.getByText(LATEST.summary)).toBeVisible();
  await page.locator("main").getByRole("link", { name: "Bản cập nhật" }).click();
  await expect(page).toHaveURL(/\/releases$/);
});

test("bản cập nhật: có bản chưa đọc thì hộp thoại che màn hình, Esc không đóng, bấm Xem mở đúng bản và không hiện lại", async ({
  browser,
}) => {
  const { page } = await newUser(browser, "zz_e2e_r_gate");
  announce("zz_e2e_r_gate");
  await open(page, "/profile");
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText(`v${LATEST.version}`);
  await expect(dialog(page)).toContainText(LATEST.summary);
  await expect(dialog(page).getByRole("button")).toHaveText(["Xem"]);
  for (let i = 0; i < 4; i++) await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(dialog(page)).toBeVisible();
  await page.reload();
  await expect(dialog(page)).toBeVisible();

  await viewButton(page).click();
  await expect(page).toHaveURL(new RegExp(`/releases/${LATEST.id}$`));
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await open(page, "/profile");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("bản cập nhật: tab đang mở tự thấy bản mới; tab khác đọc rồi thì tab này tự đóng hộp thoại", async ({
  browser,
}) => {
  const { page } = await newUser(browser, "zz_e2e_r_tabs");
  await open(page, "/profile");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  announce("zz_e2e_r_tabs");
  await recheck(page);
  await expect(dialog(page)).toBeVisible();

  const second = await page.context().newPage();
  await open(second, "/profile");
  await viewButton(second).click();
  await expect(second).toHaveURL(new RegExp(`/releases/${LATEST.id}$`));
  await recheck(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("bản cập nhật: hai tab cùng hiện hộp thoại, tab sau bấm Xem vẫn mở được", async ({
  browser,
}) => {
  const { page } = await newUser(browser, "zz_e2e_r_both");
  announce("zz_e2e_r_both");
  await open(page, "/profile");
  const second = await page.context().newPage();
  await open(second, "/profile");
  await viewButton(second).click();
  await expect(second).toHaveURL(new RegExp(`/releases/${LATEST.id}$`));
  await viewButton(page).click();
  await expect(page).toHaveURL(new RegExp(`/releases/${LATEST.id}$`));
});

test("bản cập nhật: máy chủ lỗi lúc bấm Xem thì hộp thoại báo lỗi và bấm lại được", async ({
  browser,
}) => {
  const { page } = await newUser(browser, "zz_e2e_r_fail");
  announce("zz_e2e_r_fail");
  await open(page, "/profile");
  await page.route("**/api/admin/releases/*/read", (route) =>
    route.fulfill({ status: 500, body: "" }),
  );
  await viewButton(page).click();
  await expect(dialog(page).getByRole("alert")).toBeVisible();
  await expect(viewButton(page)).toBeEnabled();
  await page.unroute("**/api/admin/releases/*/read");
  await viewButton(page).click();
  await expect(page).toHaveURL(new RegExp(`/releases/${LATEST.id}$`));
});

test("bản cập nhật: mất kết nối lúc hỏi bản mới thì trang vẫn dùng được", async ({ browser }) => {
  const { page } = await newUser(browser, "zz_e2e_r_offline");
  await page.route("**/api/admin/releases/pending", (route) => route.abort());
  await open(page, "/profile");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Cá nhân" })).toBeVisible();
});

test("bản cập nhật: id lạ trả 404, web học sinh không có trang này, chưa đăng nhập thì về màn đăng nhập", async ({
  browser,
}) => {
  const { page } = await newUser(browser, "zz_e2e_r_url");
  for (const id of ["1999-01-01", "abc", "2026-13-45", `${LATEST.id}x`])
    expect([id, (await page.goto(`/releases/${id}`))?.status()]).toEqual([id, 404]);

  const guest = await newPage(browser);
  await guest.goto(`/releases/${LATEST.id}`);
  await expect(guest).toHaveURL(/\/login$/);
  expect((await api(guest, "GET", "/api/admin/releases/pending")).status).toBe(401);
  const student = await newPage(browser, { baseURL: "http://bank.localhost:3100" });
  expect((await student.goto("/releases"))?.status()).toBe(404);
  expect((await api(student, "GET", "/api/admin/releases/pending")).status).toBe(404);
});

test("bản cập nhật: lệnh đọc gửi từ trang khác bị từ chối, bản chưa gửi cho mình trả 404", async ({
  browser,
}) => {
  const { page, password } = await newUser(browser, "zz_e2e_r_api");
  await apiLogin(page, "zz_e2e_r_api", password);
  const url = `/api/admin/releases/${LATEST.id}/read`;
  expect((await api(page, "POST", url)).status).toBe(404);
  announce("zz_e2e_r_api");
  expect(
    (await api(page, "POST", url, undefined, { Origin: "http://bank.localhost:3100" })).status,
  ).toBe(403);
  expect((await api(page, "POST", "/api/admin/releases/1999-01-01/read")).status).toBe(404);
  expect((await api(page, "POST", "/api/admin/releases/2026%00/read")).status).toBe(404);
  expect((await api(page, "POST", url)).status).toBe(204);
});

test("điện thoại: hộp thoại bản cập nhật nằm trọn màn hình, số bản trong ngăn mở trang và đóng ngăn", async ({
  browser,
}) => {
  const { page } = await newUser(browser, "zz_e2e_r_phone", PHONE);
  announce("zz_e2e_r_phone");
  await open(page, "/profile");
  const d = await box(dialog(page));
  expect(d.left).toBeGreaterThanOrEqual(0);
  expect(d.right).toBeLessThanOrEqual(PHONE.viewport.width);
  await viewButton(page).click();
  await expect(page).toHaveURL(new RegExp(`/releases/${LATEST.id}$`));
  const { scroll, client } = await pageScroll(page);
  expect(scroll).toBe(client);

  await page
    .getByRole("navigation", { name: "Điều hướng nhanh" })
    .getByRole("button", { name: "Thêm" })
    .click();
  const sidebar = page.getByRole("navigation", { name: "Điều hướng chính" });
  await sidebar.getByRole("link", { name: `Bản cập nhật v${LATEST.version}` }).click();
  await expect(page).toHaveURL(/\/releases$/);
  await expect(sidebar).toBeHidden();
});
