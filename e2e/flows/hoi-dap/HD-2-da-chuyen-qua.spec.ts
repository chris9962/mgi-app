import { VIDEO_PASSWORD, VIDEO_SCHOOL, VIDEO_USERS } from "../../../scripts/video-data";
import { apiReview, apiStudent, bankOf, expect, loginAs, note, openMenu, test } from "../support";
import { MB, TPB, adminRequest, look, openCustomer, openTab, show } from "./support";

const INFO = { fullName: "Trần Gia Hân", className: "10A5", phone: "0916234567" };

// Mã Ngân hàng tự chuyển: quà có từ lúc gửi kiểm tra. MB Đạt, TPBank Chờ kiểm tra.
test.beforeAll(async ({ playwright }) => {
  const request = await adminRequest(playwright);
  const s = await apiStudent({ request }, INFO, [MB, TPB], { schoolId: VIDEO_SCHOOL.id });
  await apiReview({ request }, bankOf(s, MB).id, "passed");
  await request.dispose();
});

test("Làm sao đánh dấu ngân hàng đã chuyển quà?", async ({ page }) => {
  const gift = page.getByRole("region", { name: "Quà", exact: true });

  await test.step("Mở Hồ sơ học sinh, mở hồ sơ", async () => {
    await loginAs(page, VIDEO_USERS.manager.username, VIDEO_PASSWORD);
    await openMenu(page, "Hồ sơ học sinh");
    await look(page);
    await openCustomer(page, INFO.phone, INFO.fullName);
    await look(page);
  });

  await test.step("Mở tab Quà tặng", async () => {
    await openTab(page, "Quà tặng");
    await expect(gift.getByText("Chờ ngân hàng chuyển")).toHaveCount(2);
    await show(gift);
    await note(
      page,
      ["Tra trên trang của đối tác.", "Ngân hàng đã chuyển thì bấm nút ở dòng đó."],
      3500,
    );
  });

  await test.step("Bấm Xác nhận đã chuyển, bấm Đã chuyển", async () => {
    const mb = gift.getByRole("row").filter({ hasText: MB });
    await expect(mb).toContainText("Đạt");
    await mb.getByRole("button", { name: `Xác nhận đã chuyển quà ${MB}` }).click();
    const dialog = page.getByRole("dialog", { name: "Chuyển quà" });
    await expect(dialog).toContainText(INFO.fullName);
    await look(page);
    await dialog.getByRole("button", { name: "Đã chuyển" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(mb.getByRole("button")).toHaveCount(0);
    await expect(mb).toContainText("Ngân hàng đã chuyển");
    await look(page, 2500);
  });
});
