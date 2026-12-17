import { VIDEO_PASSWORD, VIDEO_SCHOOL, VIDEO_USERS } from "../../../scripts/video-data";
import { MB, adminRequest, look, openCustomer, openTab, show } from "../gift-rule/support";
import { ADMIN, apiStudent, expect, loginAs, note, test } from "../support";
import { CODE, VPBANK } from "./support";

const INFO = {
  fullName: "Trần Gia Bảo",
  className: "12A1",
  phone: "0987123462",
  parentPhone: "0912345682",
};

test("Mã DAO SALE ở trang học sinh, danh sách Ngân hàng và file Excel", async ({
  page,
  playwright,
}) => {
  const staff = await adminRequest(playwright);
  await apiStudent({ request: staff }, INFO, [VPBANK, MB], { schoolId: VIDEO_SCHOOL.id });
  await staff.dispose();
  await loginAs(page, VIDEO_USERS.admin.username, VIDEO_PASSWORD);

  await test.step("Trang học sinh", async () => {
    await page.goto(`${ADMIN}/customers`);
    await page.waitForLoadState("networkidle");
    await openCustomer(page, INFO.phone, INFO.fullName);
    await openTab(page, "Ngân hàng");
    const meta = page.getByText(`Mã giới thiệu ${CODE.code} - Mã DAO SALE ${CODE.daoSale}`);
    await expect(meta).toBeVisible();
    await show(meta);
    await look(page, 2500);
    await page.screenshot({ path: "test-results/dao-sale-customer.png" });
  });

  await test.step("Danh sách Ngân hàng", async () => {
    await page.goto(`${ADMIN}/customer-banks?q=${INFO.phone}`);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("tbody tr")).toHaveCount(2);
    await expect(page.getByText(`DAO SALE ${CODE.daoSale}`)).toHaveCount(1);
    await page.screenshot({ path: "test-results/dao-sale-list.png" });
    await note(page, ["Chỉ dòng VPBank có Mã DAO SALE."], 2500);
    await look(page, 2500);
  });

  await test.step("Phần chọn cột khi xuất Excel", async () => {
    await page.getByRole("button", { name: "Xuất Excel" }).click();
    const column = page.getByRole("dialog").getByText("Mã DAO SALE", { exact: true });
    await show(column);
    await look(page, 2500);
    await page.screenshot({ path: "test-results/dao-sale-export.png" });
  });
});
