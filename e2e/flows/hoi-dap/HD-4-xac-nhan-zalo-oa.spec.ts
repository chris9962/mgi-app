import { VIDEO_PASSWORD, VIDEO_SCHOOL, VIDEO_USERS } from "../../../scripts/video-data";
import { apiStudent, expect, loginAs, note, openMenu, test } from "../support";
import { MB, look, openCustomer, show } from "./support";

const INFO = { fullName: "Đỗ Ngọc Anh", className: "11A2", parentPhone: "0939456789" };

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext();
  await apiStudent({ request }, INFO, [MB], { schoolId: VIDEO_SCHOOL.id, submit: false });
  await request.dispose();
});

test("Học sinh nhắn Zalo OA xin vào lại hồ sơ thì làm sao?", async ({ page }) => {
  const info = page.getByRole("region", { name: "Thông tin" });
  const session = page.getByRole("region", { name: "Phiên đăng nhập" });

  await test.step("Học sinh nhắn Zalo OA", async () => {
    await loginAs(page, VIDEO_USERS.lan.username, VIDEO_PASSWORD);
    await openMenu(page, "Hồ sơ học sinh");
    await page.waitForURL(/\/customers$/);
    await look(page, 800);
    await note(
      page,
      [
        "Tin nhắn tới Zalo OA:",
        `${INFO.fullName} - ${INFO.className} - ${VIDEO_SCHOOL.name} - SĐT phụ huynh ${INFO.parentPhone}`,
      ],
      4000,
    );
  });

  await test.step("Bước 1: tìm hồ sơ, lấy SĐT phụ huynh trong hồ sơ", async () => {
    await openCustomer(page, INFO.parentPhone, INFO.fullName);
    await show(info);
    await note(page, ["Bước 1: lấy SĐT phụ huynh ghi trong hồ sơ."], 3000);
  });

  await test.step("Bước 2 và 3: xác nhận người nhắn bằng Zalo cá nhân", async () => {
    await note(page, ["Bước 2: tra SĐT phụ huynh đó bằng Zalo cá nhân."], 3000);
    await note(
      page,
      [
        "Bước 3: so tên và ảnh đại diện Zalo với người đang nhắn.",
        "Không khớp thì không gửi link.",
      ],
      4000,
    );
  });

  await test.step("Bước 4: tạo link đăng nhập, gửi cho người đang nhắn", async () => {
    await show(session);
    await session.getByRole("button", { name: "Tạo link đăng nhập" }).click();
    const dialog = page.getByRole("dialog", { name: "Link đăng nhập" });
    await expect(dialog.getByLabel("Link", { exact: true })).toHaveValue(/\/r\/[A-Za-z0-9_-]{20}$/);
    await look(page);
    await dialog.getByRole("button", { name: "Sao chép link" }).click();
    await expect(dialog.getByText("Đã sao chép")).toBeVisible();
    await note(
      page,
      [
        "Bước 4: gửi link cho người đang nhắn qua Zalo OA.",
        "Link dùng được 1 lần, hết hạn sau 7 ngày.",
      ],
      4000,
    );
    await dialog.getByRole("button", { name: "Đóng" }).first().click();
    await expect(dialog).toHaveCount(0);
    await look(page);
  });
});
