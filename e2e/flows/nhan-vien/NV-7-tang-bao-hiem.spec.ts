import type { Page } from "@playwright/test";
import { certificateScreen } from "../../../tests/support/certificateScreen";
import { VIDEO_PASSWORD, VIDEO_SCHOOL, VIDEO_USERS } from "../../../scripts/video-data";
import {
  ADMIN,
  apiReview,
  apiStudent,
  expect,
  loginAs,
  note,
  openMenu,
  test,
  videoWorkers,
} from "../support";

const { admin, thao } = VIDEO_USERS;
const BANK = "Ngân hàng TMCP Quân đội (MB Bank)";
const BIKE = { fullName: "Lê Gia Bảo", className: "10A1", parentPhone: "0912345678" };
const ACCIDENT = { fullName: "Phạm Thảo Vy", className: "12A2", parentPhone: "0934567890" };
const POLICY = "26/11/HS/000124";
const codes: Record<string, string> = {};

const look = (page: Page, ms = 1500) => page.waitForTimeout(ms);
const card = (page: Page, title: string, description: string) =>
  page.screencast.showChapter(title, { description, duration: 3000 });
const vietnamNow = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 16);

// Dựng hồ sơ trước khi trang mở: tải ảnh mất vài giây, nằm trong test thì video có đoạn trắng.
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext();
  const login = await request.post(`${ADMIN}/api/admin/login`, {
    headers: { Origin: ADMIN },
    data: { username: admin.username, password: VIDEO_PASSWORD },
  });
  expect(login.ok(), await login.text()).toBe(true);
  for (const info of [BIKE, ACCIDENT]) {
    const s = await apiStudent({ request }, info, [BANK], { schoolId: VIDEO_SCHOOL.id });
    await apiReview({ request }, s.banks[0].id, "passed");
    const list = await request.get(
      `${ADMIN}/api/admin/vouchers?q=${encodeURIComponent(info.fullName)}`,
    );
    codes[info.fullName] = (await list.json()).rows[0].code;
  }
  await request.dispose();
  videoWorkers();
});

test("Nhân viên nhập mã voucher và tạo bảo hiểm", async ({ page }) => {
  const dialog = page.getByRole("dialog");
  const row = (name: string) => page.getByRole("row", { name: new RegExp(name) });

  async function findCode(name: string) {
    const box = page.getByRole("search").getByPlaceholder("Mã voucher, họ tên, SĐT phụ huynh…");
    await box.pressSequentially(codes[name], { delay: 40 });
    await look(page, 800);
    await box.press("Enter");
    await page.waitForURL(/[?&]q=/);
    await expect(row(name)).toContainText("Đã cấp");
    await expect(page.getByRole("row")).toHaveCount(2);
    await look(page);
  }

  async function confirmPurchase(name: string, sender: string) {
    await page.getByRole("button", { name: `Xác nhận mua cho ${name}` }).click();
    await dialog.getByLabel("Giờ nhận tin").fill(vietnamNow());
    await dialog.getByLabel("Tên Zalo người nhắn").pressSequentially(sender, { delay: 40 });
    await dialog
      .getByLabel("Nội dung tin")
      .fill(`Tôi xác nhận mua bảo hiểm PVI. Mã voucher: ${codes[name]}`);
    await look(page);
    await dialog.getByRole("button", { name: "Xác nhận mua" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row(name)).toContainText("Đã xác nhận mua");
    await look(page);
  }

  const openOrder = async (name: string) => {
    await row(name).getByRole("link", { name: "Xem đơn" }).click();
    await page.waitForURL(/\/insurance\//);
    await page.waitForLoadState("networkidle");
  };
  const product = dialog.getByLabel("Loại bảo hiểm");

  await test.step("Nhân viên đăng nhập, mở Mã voucher", async () => {
    await loginAs(page, thao.username, VIDEO_PASSWORD);
    await openMenu(page, "Mã voucher");
    await expect(row(BIKE.fullName)).toContainText("Đã gửi");
    await look(page);
  });

  await test.step("Phụ huynh nhắn mã voucher tới Zalo OA", async () => {
    await note(
      page,
      [
        "Tin nhắn tới Zalo OA, người nhắn: Trần Thị Hoa",
        `Tôi xác nhận mua bảo hiểm PVI. Mã voucher: ${codes[BIKE.fullName]}`,
      ],
      4000,
    );
  });

  await test.step("Nhập mã voucher vào ô tìm, bấm Enter", async () => {
    await findCode(BIKE.fullName);
  });

  await test.step("Bấm Xác nhận mua, nhập giờ nhận tin, tên Zalo, nội dung tin", async () => {
    await confirmPurchase(BIKE.fullName, "Trần Thị Hoa");
  });

  await test.step("Bấm Tặng bảo hiểm, chọn loại bảo hiểm", async () => {
    await page.getByRole("button", { name: `Tặng bảo hiểm cho ${BIKE.fullName}` }).click();
    for (const label of [
      "Bảo hiểm tai nạn học sinh 1 năm",
      "Bảo hiểm tai nạn hộ sử dụng điện 1 năm",
      "Bảo hiểm xe máy 1 năm",
    ]) {
      await product.selectOption({ label });
      await look(page);
    }
  });

  await test.step("Thông tin hồ sơ đã có thì điền sẵn, thiếu thì phải nhập", async () => {
    await expect(dialog.getByLabel("Họ tên học sinh")).toHaveValue(BIKE.fullName);
    await expect(dialog.getByLabel("SĐT phụ huynh")).toHaveValue(BIKE.parentPhone);
    await dialog.getByRole("button", { name: "Tạo đơn" }).click();
    await expect(dialog.getByLabel("Địa chỉ")).toHaveAccessibleDescription("Nhập địa chỉ");
    await expect(dialog.getByLabel("Biển số xe")).toHaveAccessibleDescription("Nhập biển số xe");
    await look(page);
    await dialog.getByLabel("Địa chỉ").pressSequentially("12 Lê Lợi, Phường 1", { delay: 40 });
    await dialog.getByLabel("Biển số xe").pressSequentially("84B1-123.45", { delay: 40 });
    await look(page);
  });

  await test.step("Bấm Tạo đơn", async () => {
    await dialog.getByRole("button", { name: "Tạo đơn" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row(BIKE.fullName)).toContainText("Chờ tạo");
    await look(page);
  });

  await test.step("Bấm Xem đơn: đơn Chờ tạo", async () => {
    await openOrder(BIKE.fullName);
    await expect(page.getByText("Chờ tạo").first()).toBeVisible();
    await look(page, 2000);
  });

  await test.step("App gửi đơn sang PVI, lấy giấy chứng nhận về", async () => {
    await card(page, "App gửi đơn sang PVI", "PVI cấp giấy chứng nhận, app lưu ảnh vào đơn.");
    videoWorkers();
    await page.reload();
    const image = page.getByRole("img", { name: `Giấy chứng nhận của ${BIKE.fullName}` });
    await expect(image).toHaveJSProperty("complete", true, { timeout: 20_000 });
    await look(page, 2500);
    await page
      .getByRole("heading", { name: "Dòng thời gian" })
      .evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" }));
    await look(page, 2500);
  });

  await test.step("Bấm Tải ảnh, gửi cho phụ huynh qua Zalo OA", async () => {
    const link = page.getByRole("link", { name: "Tải ảnh" });
    const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
    await note(page, [
      `Đã tải ${download.suggestedFilename()}`,
      "Nhân viên gửi ảnh cho phụ huynh trong Zalo OA",
    ]);
  });

  await test.step("Bảo hiểm tai nạn học sinh: nhập mã, xác nhận mua", async () => {
    await openMenu(page, "Mã voucher");
    await findCode(ACCIDENT.fullName);
    await confirmPurchase(ACCIDENT.fullName, "Phạm Văn Long");
  });

  await test.step("Bấm Tặng bảo hiểm: họ tên, lớp, trường có sẵn", async () => {
    await page.getByRole("button", { name: `Tặng bảo hiểm cho ${ACCIDENT.fullName}` }).click();
    await product.selectOption({ label: "Bảo hiểm tai nạn học sinh 1 năm" });
    await expect(dialog.getByLabel("Lớp")).toHaveValue(ACCIDENT.className);
    await expect(dialog.getByLabel("Trường")).toHaveValue(VIDEO_SCHOOL.name);
    await look(page, 2000);
    await dialog.getByRole("button", { name: "Tạo đơn" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row(ACCIDENT.fullName)).toContainText("Chờ làm tay");
    await look(page);
  });

  await test.step("Mở đơn, bấm Nhận làm tay", async () => {
    await openOrder(ACCIDENT.fullName);
    await page.getByRole("button", { name: "Nhận làm tay" }).click();
    await look(page);
    await dialog.getByRole("button", { name: "Nhận làm tay" }).click();
    await expect(dialog).toHaveCount(0);
    await card(page, "Nhân viên lập đơn trên PVI", "PVI không có API cho tai nạn học sinh.");
  });

  await test.step("Bấm Hoàn thành, nhập số và ảnh giấy chứng nhận", async () => {
    const photo = await certificateScreen("Tai nạn học sinh", [
      ["Số giấy chứng nhận", POLICY],
      ["Họ tên học sinh", ACCIDENT.fullName],
      ["Lớp", ACCIDENT.className],
      ["Trường", VIDEO_SCHOOL.name],
    ]);
    await page.getByRole("button", { name: "Hoàn thành" }).click();
    await dialog.getByLabel("Số giấy chứng nhận").pressSequentially(POLICY, { delay: 40 });
    await dialog.getByLabel("Ảnh giấy chứng nhận").setInputFiles({
      name: "giay-chung-nhan.webp",
      mimeType: "image/webp",
      buffer: Buffer.from(photo),
    });
    await look(page);
    await dialog.getByRole("button", { name: "Hoàn thành" }).click();
    await expect(dialog).toHaveCount(0);
    const image = page.getByRole("img", { name: `Giấy chứng nhận của ${ACCIDENT.fullName}` });
    await expect(image).toHaveJSProperty("complete", true, { timeout: 20_000 });
    await look(page, 2500);
  });

  await test.step("Mở Bảo hiểm: hai đơn Hoàn thành", async () => {
    await openMenu(page, "Bảo hiểm");
    for (const s of [BIKE, ACCIDENT]) await expect(row(s.fullName)).toContainText("Hoàn thành");
    await look(page, 2500);
  });

  await test.step("Mở Mã voucher: hai mã Đã có bảo hiểm", async () => {
    await openMenu(page, "Mã voucher");
    for (const s of [BIKE, ACCIDENT]) await expect(row(s.fullName)).toContainText("Đã có bảo hiểm");
    await look(page, 2500);
  });
});
