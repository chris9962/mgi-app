import { VIDEO_PASSWORD, VIDEO_SCHOOL, VIDEO_USERS } from "../../../scripts/video-data";
import { MB, look } from "../gift-rule/support";
import { apiStudent, expect, loginAs, note, openMenu, search, test } from "../support";

const INFO = { fullName: "Đặng Khánh Linh", className: "", phone: "0935112277" };
const WORD = "Khánh Linh";

test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext();
  await apiStudent({ request }, INFO, [MB], { schoolId: VIDEO_SCHOOL.id });
  await request.dispose();
});

test("Link quay lại ở trang chi tiết giữ từ khoá của danh sách", async ({ page }) => {
  await test.step("Tìm hồ sơ theo họ tên rồi mở trang chi tiết", async () => {
    await loginAs(page, VIDEO_USERS.admin.username, VIDEO_PASSWORD);
    await openMenu(page, "Hồ sơ học sinh");
    await search(page, "Họ tên, SĐT…", WORD);
    await note(page, [`Danh sách đang tìm theo từ khoá ${WORD}.`], 2500);
    await page.getByRole("link", { name: INFO.fullName }).click();
    await expect(page).toHaveURL(/\/customers\/[0-9a-f-]+$/);
    await look(page, 1500);
  });

  await test.step("Bấm link quay lại: danh sách còn nguyên từ khoá", async () => {
    await page.locator("main").getByRole("link", { name: "Hồ sơ học sinh", exact: true }).click();
    await expect(page).toHaveURL(/\/customers\?.*q=/);
    await expect(page.getByRole("search").getByPlaceholder("Họ tên, SĐT…")).toHaveValue(WORD);
    await expect(page.getByRole("link", { name: INFO.fullName })).toBeVisible();
    await note(page, ["Bấm link quay lại.", "Danh sách còn nguyên từ khoá trên URL."], 3500);
  });
});
