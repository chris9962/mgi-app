import { closeDone, guideStep, tabPanel } from "./edge-student-support";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { E2E_STUDENT_SCHOOL_ID } from "../scripts/e2e-data";

const PASSWORD = "e2e23test";
const PHOTO = "public/brand/photo.jpg";
const STUDENT = "Ngô Thị Hậu Kiểm";

async function loginAs(browser: Browser, username: string): Promise<Page> {
  const page = await (
    await browser.newContext({ baseURL: "http://admin.localhost:3100" })
  ).newPage();
  await page.goto("/login");
  await page.getByLabel("Tài khoản").fill(username);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await page.waitForURL(/\/(users|profile)$/);
  await page.waitForLoadState("networkidle");
  return page;
}

// Học sinh khai, chọn VPBank và TPBank, nộp ảnh mọi khung thì ngân hàng Chờ kiểm tra; giữ trang để xem lại màn kết quả.
async function submittedStudent(browser: Browser): Promise<Page> {
  const page = await (
    await browser.newContext({
      baseURL: "http://bank.localhost:3100",
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
  ).newPage();
  await page.goto(`/t/${E2E_STUDENT_SCHOOL_ID}`);
  await page.getByLabel("Họ và tên", { exact: true }).fill(STUDENT);
  await page.getByLabel("Đơn vị: Ấp | lớp").fill("12C2");
  await page.getByLabel("Ngày sinh").fill("01/01/2000");
  await page.getByLabel("SĐT", { exact: true }).fill("0977123456");
  await page.getByRole("checkbox", { name: "Đồng ý" }).check();
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await page.getByRole("button", { name: /ZZE2E HS VPBank/ }).click();
  await page.getByRole("button", { name: /ZZE2E HS TPBank/ }).click();
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  const panel = tabPanel(page);
  for (const tab of ["ZZE2E HS VPBank", "ZZE2E HS TPBank"]) {
    await page.getByRole("tab", { name: new RegExp(tab) }).click();
    await guideStep(panel, "Gửi ảnh chụp màn hình");
    const names = await panel
      .locator('input[type="file"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")!.split(":")[0]));
    for (const [i, name] of names.entries()) {
      await panel.getByLabel(`${name}: chọn ảnh`).setInputFiles(PHOTO);
      // Ảnh cuối lưu xong là ngân hàng Chờ kiểm tra: khung không còn nút chọn lại, hộp chúc mừng mở.
      if (i < names.length - 1)
        await expect(panel.getByLabel(`${name}: chọn lại`)).toBeAttached({ timeout: 30_000 });
    }
    await closeDone(page, `Hoàn thành ${tab}!`);
  }
  await expect(page.getByText("Chờ kiểm tra")).toHaveCount(2);
  return page;
}

test("Người quản ngân hàng đánh dấu Đạt; ngân hàng Đạt thứ 2 cấp voucher, voucher hiện ở Trang 4, Trang 12 và thẻ bảo hiểm của học sinh ghi ngân hàng cấp mã; ảnh ngân hàng khác không hiện", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const student = await submittedStudent(browser);

  const admin = await loginAs(browser, "zz_e2e_admin");
  await admin.goto(`/customers?q=${encodeURIComponent("ngo thi hau kiem")}`);
  await admin.getByRole("link", { name: STUDENT }).click();
  // Hồ sơ chia tab từ 2026-12-03: thẻ ngân hàng ở tab Ngân hàng, tin Zalo ở tab Tin Zalo.
  await admin.waitForURL(/\/customers\/[0-9a-f-]{36}$/);
  const detail = admin.url();
  await admin.goto(`${detail}?tab=banks`);
  const tpbank = admin.getByRole("region", { name: "ZZE2E HS TPBank" });
  const otherPhoto = await tpbank
    .getByRole("img")
    .first()
    .evaluate((img) => (img as HTMLImageElement).getAttribute("src")!);
  expect(otherPhoto).toMatch(/^\/api\/admin\/photos\//);

  const reviewer = await loginAs(browser, "zz_e2e_reviewer");
  await reviewer.goto("/customers");
  await expect(reviewer.getByRole("row", { name: new RegExp(STUDENT) })).toContainText("Chờ");
  await reviewer.getByRole("link", { name: STUDENT }).click();
  await reviewer.waitForURL(detail);
  await reviewer.goto(`${detail}?tab=banks`);
  const vpbank = reviewer.getByRole("region", { name: "ZZE2E HS VPBank" });
  await expect(
    vpbank.getByRole("img", { name: `Ảnh màn hình chính của ${STUDENT}` }),
  ).toBeVisible();
  await expect(vpbank.getByRole("img", { name: `Ảnh chuyển khoản của ${STUDENT}` })).toBeVisible();
  await expect(
    reviewer.getByRole("region", { name: "ZZE2E HS TPBank" }).getByRole("img"),
  ).toHaveCount(0);
  await expect(
    reviewer.getByRole("region", { name: "ZZE2E HS TPBank" }).getByRole("button"),
  ).toHaveCount(0);
  expect((await reviewer.request.get(otherPhoto, { maxRedirects: 0 })).status()).toBe(404);

  const markPassed = async (page: typeof reviewer, bank: string) => {
    await page
      .getByRole("region", { name: bank })
      .getByRole("button", { name: "Đạt", exact: true })
      .click();
    const confirm = page.getByRole("dialog", { name: "Đánh dấu Đạt" });
    await confirm.getByRole("button", { name: "Đạt" }).click();
    // Hộp đang lưu thì Radix ẩn vùng ngân hàng khỏi cây trợ năng: phải chờ hộp đóng, chuyển trang sớm sẽ huỷ request.
    await expect(confirm).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: bank }).getByRole("button", { name: "Đạt", exact: true }),
    ).toHaveCount(0);
  };
  // Ngân hàng Đạt đầu không cấp mã voucher; ngân hàng Đạt thứ 2 cấp mã ghi tên ngân hàng đó.
  await markPassed(reviewer, "ZZE2E HS VPBank");
  await reviewer.goto(`${detail}?tab=zalo`);
  const zalo = reviewer.getByRole("region", { name: "Tin Zalo mã voucher" });
  await expect(zalo).toContainText("Chưa gửi");
  await expect(zalo.locator("dd")).toHaveCount(0);

  await admin.reload();
  await markPassed(admin, "ZZE2E HS TPBank");
  await reviewer.reload();
  await expect(zalo.locator("dd").first()).toHaveText(/^HS-NTHK-12C2-[23456789A-HJKMNP-Z]{4}$/);
  await expect(zalo.getByText("ZZE2E HS TPBank", { exact: true })).toBeVisible();
  const code = (await zalo.locator("dd").first().textContent())!.trim();
  await reviewer.goto(detail);
  await expect(reviewer.getByRole("region", { name: "Thông tin" })).toBeVisible();
  await expect(reviewer.getByRole("button", { name: "Sửa thông tin" })).toHaveCount(0);

  await reviewer.goto("/vouchers");
  await expect(reviewer.getByRole("row", { name: new RegExp(code) })).toContainText(STUDENT);

  await student.reload();
  const insurance = student.getByRole("region", { name: "Bảo hiểm PVI 1 năm - ZZE2E HS TPBank" });
  await expect(insurance).toBeVisible();
  await expect(insurance.getByText(code)).toHaveCount(0);

  await student.getByRole("button", { name: "Sửa thông tin" }).click();
  const details = student.getByRole("dialog", { name: "Sửa thông tin" });
  await expect(details).toContainText("Hồ sơ đã duyệt, không thể thay đổi.");
  await expect(details.getByLabel("Họ và tên")).toHaveValue(STUDENT);
  await expect(details.getByLabel("Đơn vị: Ấp | lớp")).toHaveValue("12C2");
  await expect(details.getByLabel("Ngày sinh")).toHaveValue("01/01/2000");
  await expect(details.getByLabel("SĐT", { exact: true })).toHaveValue("0977123456");
  for (const label of ["Họ và tên", "Đơn vị: Ấp | lớp", "Ngày sinh", "SĐT"])
    await expect(details.getByLabel(label, { exact: true })).toBeDisabled();
  await expect(details.locator('[aria-required="true"]')).toHaveCount(0);
  await expect(details.locator('[aria-hidden="true"]', { hasText: "*" })).toHaveCount(0);
  await expect(details.getByRole("button", { name: "Lưu" })).toHaveCount(0);
  await details.getByRole("button", { name: "Đóng" }).last().click();
  await expect(details).toHaveCount(0);
});

test("Bộ lọc hồ sơ ghi lên URL, chip bỏ được lọc, Esc đóng bảng và trả focus về nút", async ({
  browser,
}) => {
  const page = await loginAs(browser, "zz_e2e_admin");
  await page.goto("/customers");
  await page.waitForLoadState("networkidle");
  const trigger = page.getByRole("button", { name: "Bộ lọc" });
  await trigger.click();
  await page.getByRole("radio", { name: "Chờ kiểm tra" }).check();
  await expect(page).toHaveURL(/status=pending_review/);
  await page.getByRole("button", { name: "Số ngân hàng đạt" }).click();
  await page.getByRole("radio", { name: "Đạt 1 ngân hàng" }).check();
  await expect(page).toHaveURL(/passed=1/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await page.getByRole("link", { name: "Bỏ lọc Trạng thái: Chờ kiểm tra" }).click();
  await expect(page).not.toHaveURL(/status=/);
  await expect(page).toHaveURL(/passed=1/);
});
