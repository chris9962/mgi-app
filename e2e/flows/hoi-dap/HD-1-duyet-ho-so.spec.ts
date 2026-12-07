import type { Cookie } from "@playwright/test";
import { VIDEO_PASSWORD, VIDEO_SCHOOL, VIDEO_USERS } from "../../../scripts/video-data";
import { ADMIN, apiStudent, expect, note, test } from "../support";
import { MB, TPB, look, openCustomer, openTab, show } from "./support";

const INFO = { fullName: "Nguyễn Minh Khang", className: "11A3", parentPhone: "0905123456" };
let staffCookies: Cookie[] = [];

// Clip không có cảnh đăng nhập và cảnh mở hết nhóm menu (chốt 2026-12-06): đăng nhập trước khi quay, mở thẳng trang.
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext();
  await apiStudent({ request }, INFO, [MB, TPB], { schoolId: VIDEO_SCHOOL.id });
  await request.dispose();
  const staff = await playwright.request.newContext();
  const login = await staff.post(`${ADMIN}/api/admin/login`, {
    headers: { Origin: ADMIN },
    data: { username: VIDEO_USERS.lan.username, password: VIDEO_PASSWORD },
  });
  expect(login.ok(), await login.text()).toBe(true);
  staffCookies = (await staff.storageState()).cookies;
  await staff.dispose();
});

test("Làm sao duyệt hồ sơ học sinh?", async ({ page }) => {
  const dialog = page.getByRole("dialog");
  const mb = page.getByRole("region", { name: MB });
  const tpb = page.getByRole("region", { name: TPB });

  await test.step("Mở Hồ sơ học sinh, mở hồ sơ", async () => {
    await page.context().addCookies(staffCookies);
    await page.goto(`${ADMIN}/customers`);
    await page.waitForLoadState("networkidle");
    await look(page);
    await openCustomer(page, INFO.parentPhone, INFO.fullName);
    await look(page);
  });

  await test.step("Mở tab Ngân hàng, xem ảnh", async () => {
    await openTab(page, "Ngân hàng");
    await show(mb);
    await note(page, ["Xem ảnh học sinh nộp cho từng ngân hàng."], 3000);
  });

  await test.step("Ảnh đúng: bấm Đạt", async () => {
    await note(page, ["Ảnh đúng: bấm Đạt."], 2000);
    await mb.getByRole("button", { name: "Đạt", exact: true }).click();
    await expect(dialog).toContainText(`Đánh dấu Đạt cho ${MB}?`);
    await look(page);
    await dialog.getByRole("button", { name: "Đạt", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(mb.getByRole("button", { name: "Đạt", exact: true })).toHaveCount(0);
    await look(page, 2000);
  });

  await test.step("Ảnh sai: bấm Không đạt, nhập lý do", async () => {
    await show(tpb);
    await note(page, ["Ảnh sai: bấm Không đạt."], 2000);
    await tpb.getByRole("button", { name: "Không đạt", exact: true }).click();
    await expect(dialog).toContainText(`Đánh dấu Không đạt cho ${TPB}?`);
    await look(page);
    await note(page, ["Nhập lý do hoặc bấm gợi ý."], 2000);
    await dialog
      .getByRole("button", { name: 'Thêm "Sai mã giới thiệu" vào lý do không đạt' })
      .click();
    await expect(dialog.getByLabel("Lý do không đạt", { exact: true })).toHaveValue(
      "Sai mã giới thiệu",
    );
    await look(page);
    await dialog.getByRole("button", { name: "Không đạt", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(tpb.getByRole("button", { name: "Không đạt", exact: true })).toHaveCount(0);
    await show(tpb.getByRole("region", { name: "Lý do không đạt" }));
    await look(page, 2500);
  });
});
