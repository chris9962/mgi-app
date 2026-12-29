import { expect, test, type Page } from "@playwright/test";
import QRCode from "qrcode";
import { openSidebarGroups } from "./sidebar-groups";

const PASSWORD = "e2e23test";

async function loginAs(page: Page, username: string) {
  await page.goto("/login");
  await page.getByLabel("Tài khoản").fill(username);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await page.waitForURL(/\/(users|profile|schools|banks)/);
  await page.waitForLoadState("networkidle");
}

test("Quản trị tạo trường, ngân hàng có 2 khung ảnh, mã gắn cho trường", async ({ page }) => {
  await loginAs(page, "zz_e2e_admin");

  await page.goto("/schools");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Thêm trường" }).click();
  const school = page.getByRole("dialog", { name: "Thêm trường" });
  await school.getByLabel("Tên trường", { exact: true }).fill("ZZE2E THPT Nguyễn Du");
  await school.getByLabel("Tỉnh/thành phố").selectOption({ label: "Tỉnh Tây Ninh" });
  await school.getByRole("combobox", { name: "Xã/phường" }).fill("chau thanh");
  await page.getByRole("option", { name: "Xã Châu Thành" }).click();
  await school.getByLabel("Họ tên người liên hệ").fill("Lê Thu Hương");
  await school.getByLabel("Nhóm đối tượng bảo hiểm").selectOption("0407");
  await school.getByLabel("Bộ câu").selectOption({ label: "Quỹ khuyến học" });
  await school.getByLabel("SĐT người liên hệ").fill("0903111222");
  await school.getByRole("button", { name: "Tạo trường" }).click();
  await expect(page.getByRole("cell", { name: "ZZE2E THPT Nguyễn Du", exact: true })).toBeVisible();

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: "http://admin.localhost:3100",
  });
  await page.getByRole("button", { name: "Chép link của ZZE2E THPT Nguyễn Du" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Đã chép link" })).toHaveCount(1);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
    /^http:\/\/bank\.localhost:3100\/t\/[0-9a-f-]{36}$/,
  );

  await page.goto("/banks");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Thêm ngân hàng" }).click();
  const bank = page.getByRole("dialog", { name: "Thêm ngân hàng" });
  await bank.getByLabel("Mã ngân hàng").fill("ZZE2E");
  await bank.getByLabel("Độ ưu tiên").fill("1");
  await bank.getByLabel("Tên ngân hàng").fill("ZZE2E VPBank");
  await bank.getByLabel("Tên gọn").fill("ZZE2E gọn");
  await expect(bank.getByLabel("Số tiền quà")).toHaveValue("30.000");
  await bank.getByRole("button", { name: "Tạo ngân hàng" }).click();
  await expect(page.getByRole("cell", { name: "ZZE2E VPBank", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Hướng dẫn mở tài khoản ZZE2E VPBank" }).click();
  const guide = page.getByRole("dialog", { name: /Hướng dẫn mở tài khoản/ });
  await guide.getByLabel("Tên ảnh 1").fill("Ảnh màn hình chính");
  await guide.getByRole("button", { name: "Thêm ảnh" }).click();
  await guide.getByLabel("Tên ảnh 2").fill("Ảnh chuyển khoản");
  await guide.getByRole("button", { name: "Lưu" }).click();
  await expect(guide).toBeHidden();
  // Bảng ngân hàng không còn cột số ảnh: mở lại hộp để thấy 2 khung đã lưu.
  await page.getByRole("button", { name: "Hướng dẫn mở tài khoản ZZE2E VPBank" }).click();
  await expect(guide.getByLabel("Tên ảnh 2")).toHaveValue("Ảnh chuyển khoản");
  await guide.getByRole("button", { name: "Huỷ" }).click();

  await page.goto("/banks/codes");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Thêm mã" }).click();
  const code = page.getByRole("dialog", { name: "Thêm mã giới thiệu" });
  await code.getByLabel("Ngân hàng").selectOption({ label: "ZZE2E VPBank" });
  await code.getByLabel("Tên hiển thị").fill("ZZE2E VPB Nguyễn Du");
  await expect(code.getByLabel("Người chuyển quà").locator("option")).toHaveText([
    "Ngân hàng tự chuyển",
  ]);
  await expect(code.getByLabel("Số tiền quà")).toHaveCount(0);
  await code.getByLabel("Mã text (Mã giới thiệu)").fill("ND-E2E-01");
  await code.getByRole("combobox", { name: "Trường dùng mã này" }).fill("ZZE2E THPT Nguyễn");
  await page.getByRole("option", { name: /ZZE2E THPT Nguyễn Du - Châu Thành/ }).click();
  await code.getByRole("button", { name: "Tạo mã" }).click();
  await expect(code.getByRole("alert").filter({ hasText: "Chưa chọn ảnh QR" })).toBeVisible();
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    code.getByRole("button", { name: "Chọn ảnh QR" }).click(),
  ]);
  await chooser.setFiles({
    name: "qr-ma-gioi-thieu.png",
    mimeType: "image/png",
    buffer: await QRCode.toBuffer("https://vpbank.example/zze2e", { width: 400, margin: 2 }),
  });
  await expect(code.getByRole("img", { name: "Ảnh QR đã chọn" })).toBeVisible({ timeout: 30_000 });
  await expect(code.getByText("Chưa chọn ảnh QR")).toHaveCount(0);
  await code.getByRole("button", { name: "Tạo mã" }).click();
  const row = page.getByRole("row", { name: /ZZE2E VPB Nguyễn Du/ });
  await expect(row.getByText("Còn chỗ")).toBeVisible();
  await expect(row.getByText("0/200")).toBeVisible();
});

test("Nhân viên được giao một ngân hàng chỉ thấy ngân hàng đó", async ({ page }) => {
  await loginAs(page, "zz_e2e_admin");
  const status = await page.evaluate(async () => {
    const staff = (await (await fetch("/api/admin/users/options?q=zz_e2e_staff")).json())[0];
    const post = (body: object) =>
      fetch("/api/admin/banks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).then((r) => r.status);
    return [
      await post({
        code: "ZZE2EA",
        name: "ZZE2E Ngân hàng giao",
        shortName: "ZZE2E gọn",
        sortOrder: "1",
        managerIds: [staff.id],
      }),
      await post({
        code: "ZZE2EB",
        name: "ZZE2E Ngân hàng khác",
        shortName: "ZZE2E gọn",
        sortOrder: "2",
        managerIds: [],
      }),
    ];
  });
  expect(status).toEqual([201, 201]);
  await page.context().clearCookies();

  await loginAs(page, "zz_e2e_staff");
  await page.goto("/banks");
  await expect(page.getByRole("cell", { name: "ZZE2E Ngân hàng giao", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "ZZE2E Ngân hàng khác", exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: "Thêm ngân hàng" })).toHaveCount(0);
  await openSidebarGroups(page);
  await expect(page.getByRole("link", { name: "Trường" })).toHaveCount(0);
});

test("bấm Enter trong ô tìm trường lúc chưa có kết quả thì không gửi form", async ({ page }) => {
  await loginAs(page, "zz_e2e_admin");
  await page.evaluate(() =>
    fetch("/api/admin/banks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: "ZZE2EC",
        name: "ZZE2E Ngân hàng Enter",
        shortName: "ZZE2E gọn",
        sortOrder: "1",
        managerIds: [],
      }),
    }),
  );
  await page.goto("/banks/codes");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Thêm mã" }).click();
  const code = page.getByRole("dialog", { name: "Thêm mã giới thiệu" });
  await code.getByLabel("Ngân hàng").selectOption({ label: "ZZE2E Ngân hàng Enter" });
  await code.getByLabel("Tên hiển thị").fill("ZZE2E Mã Enter");
  await code.getByLabel("Mã text (Mã giới thiệu)").fill("ND-ENTER");
  const box = code.getByRole("combobox", { name: "Trường dùng mã này" });
  await box.fill("zze2e");
  await box.press("Enter");
  // Form gửi đi thì hộp thoại đóng sau một lượt gọi API, nên đợi rồi mới kiểm.
  await page.waitForTimeout(1000);
  await expect(code).toBeVisible();
  await expect(code.getByText("Chưa chọn ảnh QR")).toHaveCount(0);
  await page.getByLabel("Tên hiển thị").focus();
  await page.waitForTimeout(600);
  await expect(page.getByRole("listbox")).toHaveCount(0);
});

test("Cài đặt vẽ QR ngay khi gõ link Zalo", async ({ page }) => {
  await loginAs(page, "zz_e2e_admin");
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Link Zalo", { exact: true }).fill("https://zalo.me/0900000000");
  await expect(page.getByRole("img", { name: "QR kết bạn Zalo" })).toBeVisible();
});
