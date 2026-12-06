import { VIDEO_PASSWORD, VIDEO_SCHOOL, VIDEO_USERS } from "../../../scripts/video-data";
import {
  STUDENT,
  apiReview,
  apiStudent,
  bankOf,
  expect,
  loginAs,
  note,
  openMenu,
  test,
} from "../support";
import { MB, TPB, adminRequest, look, openCustomer, openTab, show } from "./support";

const INFO = { fullName: "Trần Gia Hân", className: "10A5", parentPhone: "0916234567" };
const ACCOUNT = { accountNumber: "0916234567", accountName: "TRAN GIA HAN" };

// Quà có từ ngân hàng Đạt thứ hai: Đạt MB rồi TPBank, học sinh nhập tài khoản nhận quà của TPBank.
test.beforeAll(async ({ playwright }) => {
  const request = await adminRequest(playwright);
  const s = await apiStudent({ request }, INFO, [MB, TPB], { schoolId: VIDEO_SCHOOL.id });
  await apiReview({ request }, bankOf(s, MB).id, "passed");
  await apiReview({ request }, bankOf(s, TPB).id, "passed");
  const headers = { Origin: STUDENT, Authorization: `Bearer ${s.token}` };
  const me = await (await request.get(`${STUDENT}/api/customers/me`, { headers })).json();
  const claim = await request.post(`${STUDENT}/api/customers/me/gift`, {
    headers,
    data: { bankId: me.gifts[0].bankId, ...ACCOUNT },
  });
  expect(claim.status(), await claim.text()).toBe(204);
  await request.dispose();
});

test("Làm sao đánh dấu đã chuyển khoản quà?", async ({ page }) => {
  const gift = page.getByRole("region", { name: /^Quà / });

  await test.step("Mở Hồ sơ học sinh, mở hồ sơ", async () => {
    await loginAs(page, VIDEO_USERS.manager.username, VIDEO_PASSWORD);
    await openMenu(page, "Hồ sơ học sinh");
    await look(page);
    await openCustomer(page, INFO.parentPhone, INFO.fullName);
    await look(page);
  });

  await test.step("Mở tab Quà tặng, xem tài khoản nhận quà", async () => {
    await openTab(page, "Quà tặng");
    await expect(gift).toContainText("Chờ chuyển");
    await show(gift);
    await note(
      page,
      ["Chuyển khoản quà vào tài khoản học sinh đã nhập.", "Chuyển xong thì bấm Đã chuyển quà."],
      3500,
    );
  });

  await test.step("Bấm Đã chuyển quà, xác nhận", async () => {
    await gift.getByRole("button", { name: /^Đã chuyển quà/ }).click();
    const dialog = page.getByRole("dialog", { name: "Chuyển quà" });
    await expect(dialog).toContainText(INFO.fullName);
    await look(page);
    await dialog.getByRole("button", { name: "Đã chuyển" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(gift).toContainText("Đã chuyển");
    await look(page, 2500);
  });
});
