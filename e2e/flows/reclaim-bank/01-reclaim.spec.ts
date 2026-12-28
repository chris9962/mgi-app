import type { Cookie, Locator, Page } from "@playwright/test";
import {
  VIDEO_PASSWORD,
  VIDEO_SCHOOL,
  VIDEO_USERS,
  type VideoUserKey,
} from "../../../scripts/video-data";
import { MB, TPB, look, openTab, show } from "../hoi-dap/support";
import { ADMIN, PHONE, apiStudent, expect, note, test, type Student } from "../support";
import { flowVideo } from "../video";

const CODE = "LQD-MB-01";
const ON_LIST = { fullName: "Trần Gia Bảo", className: "12A2", phone: "0935112501" };
const ON_PROFILE = { fullName: "Lê Ngọc Hân", className: "12A2", phone: "0935112502" };

test.use({ ...PHONE, video: flowVideo(390, 844) });

let staffCookies: Cookie[] = [];
let managerCookies: Cookie[] = [];
let onProfile: Student;

// Clip không có cảnh đăng nhập (chốt 2026-12-06): đăng nhập trước khi quay, mở thẳng trang.
test.beforeAll(async ({ playwright }) => {
  const cookiesOf = async (key: VideoUserKey) => {
    const request = await playwright.request.newContext();
    const res = await request.post(`${ADMIN}/api/admin/login`, {
      headers: { Origin: ADMIN },
      data: { username: VIDEO_USERS[key].username, password: VIDEO_PASSWORD },
    });
    expect(res.ok(), await res.text()).toBe(true);
    const { cookies } = await request.storageState();
    await request.dispose();
    return cookies;
  };
  staffCookies = await cookiesOf("lan");
  managerCookies = await cookiesOf("manager");

  const request = await playwright.request.newContext();
  const opts = { schoolId: VIDEO_SCHOOL.id, sendOnly: TPB };
  onProfile = await apiStudent({ request }, ON_PROFILE, [MB, TPB], opts);
  await apiStudent({ request }, ON_LIST, [MB, TPB], opts);
  await request.dispose();
});

// Cuộn khung bảng để cột cần xem nằm giữa màn 390 px.
async function centerInTable(cell: Locator) {
  await cell.evaluate((el) => {
    const box = el.closest(".table-scroll")!;
    const { left, width } = el.getBoundingClientRect();
    const from = box.getBoundingClientRect();
    box.scrollBy({ left: left + width / 2 - from.left - from.width / 2, behavior: "smooth" });
  });
  await look(cell.page(), 1200);
}

// Cột Đã dùng đứng sát mép trái thì cột Đang giữ cũng nằm trong khung.
async function startInTable(cell: Locator) {
  await cell.evaluate((el) => {
    const box = el.closest(".table-scroll")!;
    const left = el.getBoundingClientRect().left - box.getBoundingClientRect().left;
    box.scrollBy({ left, behavior: "smooth" });
  });
  await look(cell.page(), 1200);
}

const inViewport = async (target: Locator) => {
  const box = (await target.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
};

const noPageOverflow = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);

async function showHolding(page: Page, holding: number, lines: string[]) {
  await page.goto(`${ADMIN}/banks/codes`);
  await page.waitForLoadState("networkidle");
  const cells = page.getByRole("row").filter({ hasText: CODE }).getByRole("cell");
  await expect(cells.nth(5)).toHaveText(String(holding));
  await expect(cells.nth(3)).toHaveText(`${holding}/200`);
  await noPageOverflow(page);
  await show(cells.nth(1));
  await look(page, 1200);
  await startInTable(cells.nth(3));
  await note(page, lines, 4000);
}

async function confirmReclaim(page: Page, fullName: string, shot: string) {
  const dialog = page.getByRole("dialog", { name: "Thu hồi ngân hàng" });
  await expect(dialog.getByText(`Thu hồi ${MB} của hồ sơ ${fullName}?`)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Huỷ" })).toBeVisible();
  await inViewport(dialog);
  await look(page, 2500);
  await page.screenshot({ path: `test-results/${shot}` });
  await dialog.getByRole("button", { name: "Thu hồi", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

test("Thu hồi ngân hàng Đang tạo ở trang Ngân hàng và ở hồ sơ, mã giới thiệu có lại lượt", async ({
  page,
}) => {
  await page.context().addCookies(staffCookies);

  await test.step("Kho mã trước khi thu hồi", async () => {
    await showHolding(page, 2, [
      "Trước khi thu hồi",
      `Mã ${CODE}`,
      "Đã dùng: 2/200",
      "Đang giữ: 2",
    ]);
  });

  await test.step("Trang Ngân hàng: chỉ dòng Đang tạo có nút Thu hồi", async () => {
    await page.goto(`${ADMIN}/customer-banks`);
    await page.waitForLoadState("networkidle");
    const rows = page.getByRole("row").filter({ hasText: ON_LIST.fullName });
    const selected = rows.filter({ hasText: MB });
    const pending = rows.filter({ hasText: TPB });
    const reclaim = selected.getByRole("button", { name: `Thu hồi ${MB} của ${ON_LIST.fullName}` });
    await expect(selected.getByText("Đang tạo", { exact: true })).toBeVisible();
    await expect(pending.getByText("Chờ kiểm tra", { exact: true })).toBeVisible();
    await expect(reclaim).toHaveText("Thu hồi");
    await expect(pending.getByRole("button", { name: /Thu hồi/ })).toHaveCount(0);
    await noPageOverflow(page);
    await show(selected);
    await centerInTable(selected.getByRole("link", { name: ON_LIST.fullName }));
    await note(page, [`${ON_LIST.fullName} có 2 dòng:`, "MB Bank và TPBank."], 3000);
    await centerInTable(reclaim);
    await inViewport(reclaim);
    await note(page, ["Dòng Đang tạo có nút Thu hồi.", "Dòng Chờ kiểm tra không có nút."], 4500);
    await reclaim.click();
    await confirmReclaim(page, ON_LIST.fullName, "reclaim-dialog-390.png");
    await expect(selected).toHaveCount(0);
    await expect(pending).toHaveCount(1);
    await look(page, 800);
    await centerInTable(pending.getByRole("link", { name: ON_LIST.fullName }));
    await note(
      page,
      [`Dòng MB Bank của ${ON_LIST.fullName} đã mất.`, "Dòng TPBank còn nguyên."],
      4000,
    );
  });

  await test.step("Kho mã sau khi thu hồi", async () => {
    await showHolding(page, 1, ["Sau khi thu hồi", `Mã ${CODE}`, "Đã dùng: 1/200", "Đang giữ: 1"]);
  });

  // Nhân viên không thấy icon thùng rác ở thẻ nào: đổi sang Quản lý mới so được thẻ Đang tạo với thẻ khác.
  await test.step("Hồ sơ, tab Ngân hàng: thẻ Đang tạo có nút Thu hồi, không có icon thùng rác", async () => {
    await page.context().clearCookies();
    await page.context().addCookies(managerCookies);
    await page.goto(`${ADMIN}/customers/${onProfile.id}`);
    await page.waitForLoadState("networkidle");
    await openTab(page, "Ngân hàng");
    const mb = page.getByRole("region", { name: MB });
    const tpb = page.getByRole("region", { name: TPB });
    const reclaim = mb.getByRole("button", { name: `Thu hồi ${MB} của ${ON_PROFILE.fullName}` });
    await expect(reclaim).toBeVisible();
    await expect(mb.getByRole("button", { name: `Xoá ${MB}` })).toHaveCount(0);
    await expect(tpb.getByRole("button", { name: `Xoá ${TPB}` })).toBeVisible();
    await expect(tpb.getByRole("button", { name: /Thu hồi/ })).toHaveCount(0);
    await noPageOverflow(page);
    await show(mb.getByText("Đang tạo", { exact: true }));
    await note(page, ["Tài khoản Quản lý.", "Thẻ Đang tạo không có icon thùng rác."], 3500);
    await show(reclaim);
    await inViewport(reclaim);
    await note(page, ["Nút Thu hồi ở cuối thẻ Đang tạo."], 3500);
    await show(tpb.getByRole("button", { name: `Xoá ${TPB}` }));
    await note(page, ["Thẻ Chờ kiểm tra giữ icon thùng rác, không có nút Thu hồi."], 3500);
    await show(reclaim);
    await reclaim.click();
    await confirmReclaim(page, ON_PROFILE.fullName, "reclaim-dialog-profile-390.png");
    await expect(mb).toHaveCount(0);
    await expect(tpb).toBeVisible();
    await show(tpb.getByRole("button", { name: `Xoá ${TPB}` }));
    await note(page, ["Thẻ MB Bank đã mất, còn thẻ TPBank."], 3500);
  });
});
