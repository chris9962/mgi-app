import { VIDEO_PASSWORD, VIDEO_SCHOOL, VIDEO_USERS } from "../../../scripts/video-data";
import {
  apiStudent,
  bankOf,
  expect,
  loginAs,
  note,
  openMenu,
  test,
  videoWorkers,
  type Student,
} from "../support";
import { MB, SPP, TPB, adminRequest, look, openCustomer, openTab, review, show } from "./support";

const ALL_PASSED = {
  fullName: "Ngô Khánh Linh",
  className: "11A4",
  phone: "0972334455",
  dob: "2010-03-15",
  parentPhone: "0903887766",
};
const ONE_FAILED = { fullName: "Trịnh Quang Huy", className: "11A4", phone: "0986554433" };

let allPassed: Student;
let oneFailed: Student;

// Ba ngân hàng Đạt cấp 2 mã voucher; hồ sơ thứ hai có TPBank Không đạt.
test.beforeAll(async ({ playwright }) => {
  const request = await adminRequest(playwright);
  allPassed = await apiStudent({ request }, ALL_PASSED, [MB, TPB, SPP], {
    schoolId: VIDEO_SCHOOL.id,
  });
  for (const name of [MB, TPB, SPP]) await review(request, bankOf(allPassed, name).id, "passed");
  oneFailed = await apiStudent({ request }, ONE_FAILED, [MB, TPB], { schoolId: VIDEO_SCHOOL.id });
  await review(request, bankOf(oneFailed, MB).id, "passed");
  await review(request, bankOf(oneFailed, TPB).id, "failed", { reason: "Ảnh chụp màn hình bị mờ" });
  videoWorkers();
  await request.dispose();
});

test("Trang quản lý: quà, mã voucher, tin Zalo theo từng ngân hàng", async ({ page }) => {
  const gift = page.getByRole("region", { name: "Quà", exact: true });

  await test.step("Mở hồ sơ có 3 ngân hàng Đạt", async () => {
    await loginAs(page, VIDEO_USERS.manager.username, VIDEO_PASSWORD);
    await openMenu(page, "Hồ sơ học sinh");
    await openCustomer(page, ALL_PASSED.phone, ALL_PASSED.fullName);
    await look(page);
  });

  await test.step("Tab Quà tặng: mỗi mã voucher một thẻ Bảo hiểm", async () => {
    await openTab(page, "Quà tặng");
    const cards = page.getByText(/^Bảo hiểm - /);
    await expect(cards).toHaveCount(2);
    await expect(page.getByText(`Bảo hiểm - ${MB}`, { exact: true })).toHaveCount(0);
    await look(page, 1500);
    await note(
      page,
      ["MB Bank Đạt đầu: không cấp mã.", "TPBank, ShopeePay Đạt sau: mỗi dòng 1 mã."],
      4000,
    );
  });

  await test.step("Thẻ Quà: 3 ngân hàng chờ ngân hàng chuyển", async () => {
    await expect(gift.getByText("Chờ ngân hàng chuyển")).toHaveCount(3);
    await expect(gift).toContainText("80.000 xu và voucher");
    await show(gift);
    await note(
      page,
      ["Ngân hàng ghi số tiền của mã.", "ShopeePay ghi 80.000 xu và voucher."],
      3500,
    );
  });

  await test.step("Tab Tin nhắn Zalo: mỗi mã voucher một tin", async () => {
    await openTab(page, "Tin nhắn Zalo");
    await expect(page.getByText("Tin Zalo mã voucher")).toBeVisible();
    await expect(page.getByText("0903 887 766")).toHaveCount(2);
    await look(page, 1500);
    await note(page, ["2 mã voucher: 2 tin Zalo tới SĐT phụ huynh."], 3500);
  });

  await test.step("Hồ sơ có TPBank Không đạt: thẻ Quà không có dòng TPBank", async () => {
    await openMenu(page, "Hồ sơ học sinh");
    await openCustomer(page, ONE_FAILED.phone, ONE_FAILED.fullName);
    await openTab(page, "Quà tặng");
    await expect(gift).toContainText(MB);
    await expect(gift).not.toContainText(TPB);
    await show(gift);
    await note(page, ["Ngân hàng Không đạt không có dòng chuyển quà."], 3500);
  });

  await test.step("Trang Ngân hàng: lọc Chờ ngân hàng chuyển", async () => {
    await openMenu(page, "Ngân hàng", "Nghiệp vụ");
    await page.getByRole("button", { name: "Bộ lọc" }).click();
    await page
      .getByRole("navigation", { name: "Mục lọc" })
      .getByRole("button", { name: "Chuyển quà" })
      .click();
    await page.getByRole("radio", { name: "Chờ ngân hàng chuyển" }).check();
    await expect(page).toHaveURL(/gift=waiting/);
    await look(page);
    await page.getByRole("button", { name: "Xong" }).click();
    await page.waitForLoadState("networkidle");
    await look(page, 1500);
  });

  await test.step("Bấm Xác nhận đã chuyển ở dòng MB Bank, bấm Đã chuyển", async () => {
    const button = page.getByRole("button", {
      name: `Xác nhận đã chuyển quà ${MB} của ${ALL_PASSED.fullName}`,
    });
    await show(button);
    await button.click();
    const dialog = page.getByRole("dialog", { name: "Chuyển quà" });
    await expect(dialog).toContainText(ALL_PASSED.fullName);
    await look(page);
    await dialog.getByRole("button", { name: "Đã chuyển" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(button).toHaveCount(0);
    await look(page, 1500);
    await note(page, ["Dòng đã đánh dấu ra khỏi bộ lọc Chờ ngân hàng chuyển."], 3500);
  });
});
