import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { bankScreen } from "../../../tests/support/bankScreen";
import { certificateScreen } from "../../../tests/support/certificateScreen";
import guides from "../../../scripts/data/bank-guides.json";
import {
  VIDEO_CODES,
  VIDEO_PASSWORD,
  VIDEO_SCHOOL,
  VIDEO_USERS,
  VIDEO_WALLET,
} from "../../../scripts/video-data";
import {
  cameraOptions,
  doneDialog,
  guideStep,
  qrCamera,
  tabPanel,
  watchGuideVideo,
} from "../../edge-student-support";
import { ADMIN, PHONE, STUDENT, expect, note, test, videoWorkers } from "../support";
import { flowVideo } from "../video";

const NAME = "Trần Minh Anh";
const PHONE_NUMBER = "0987654321";
const PARENT_PHONE = "0912345678";
const PARENT = "Nguyễn Văn Hùng";
const DOB = `20/05/${new Date().getFullYear() - 16}`;
const POLICY = "26/11/HS/000123";
const MB = "MB Bank";
const SPP = "ShopeePay";

// Camera nhìn nền tối trước rồi mới thấy mã: mã có ngay từ khung đầu thì hộp quét đóng trước khi người xem kịp nhìn.
function delayedCamera(): string {
  const source = readFileSync(qrCamera(`https://bank.mgst.com.vn/t/${VIDEO_SCHOOL.id}`));
  const headerEnd = source.indexOf("\n") + 1;
  const frame = source.subarray(headerEnd, headerEnd + (source.length - headerEnd) / 2);
  const dark = Buffer.from(frame);
  dark.fill(70, "FRAME\n".length, "FRAME\n".length + 640 * 480);
  const file = join(tmpdir(), "mgi-video-qr.y4m");
  writeFileSync(
    file,
    Buffer.concat([
      source.subarray(0, headerEnd),
      ...Array.from({ length: 6 }, () => dark),
      ...Array.from({ length: 40 }, () => frame),
    ]),
  );
  return file;
}

const camera = cameraOptions(delayedCamera());
test.use({
  ...PHONE,
  baseURL: STUDENT,
  video: flowVideo(390, 844),
  permissions: [...camera.permissions, "clipboard-read", "clipboard-write"],
  launchOptions: { ...camera.launchOptions, slowMo: 300 },
});

const look = (page: Page, ms = 1500) => page.waitForTimeout(ms);
const card = (page: Page, title: string, description: string) =>
  page.screencast.showChapter(title, { description, duration: 3000 });
const show = async (target: Locator) => {
  await target.evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" }));
  await look(target.page(), 1000);
};

async function ok(res: Awaited<ReturnType<APIRequestContext["post"]>>) {
  expect(res.ok(), await res.text()).toBe(true);
  return res;
}

test("Toàn bộ flow của học sinh", async ({ page, playwright }) => {
  const panel = tabPanel(page);
  const tab = (name: string) => page.getByRole("tab", { name: new RegExp(name) });
  const staff = await playwright.request.newContext({
    baseURL: ADMIN,
    extraHTTPHeaders: { Origin: ADMIN },
  });
  await ok(
    await staff.post("/api/admin/login", {
      data: { username: VIDEO_USERS.admin.username, password: VIDEO_PASSWORD },
    }),
  );

  async function submitPhotos(code: string) {
    const bank = VIDEO_CODES.find((c) => c.bank === code)!;
    const file = {
      name: "man-hinh.png",
      mimeType: "image/png",
      buffer: Buffer.from(await bankScreen({ name: "TRAN MINH ANH", code: bank.code }, "png")),
    };
    const slots =
      code === VIDEO_WALLET.code ? VIDEO_WALLET.slots : guides.find((g) => g.code === code)!.slots!;
    for (const [i, slot] of slots.entries()) {
      const input = panel.getByLabel(`${slot.name}: chọn ảnh`, { exact: true });
      await input.evaluate((el) =>
        el.closest("li")!.scrollIntoView({ behavior: "smooth", block: "center" }),
      );
      await input.setInputFiles(file);
      // Ảnh cuối lưu xong là ngân hàng Chờ kiểm tra: khung không còn nút chọn lại, hộp chúc mừng mở.
      if (i < slots.length - 1)
        await expect(
          panel.getByLabel(`${slot.name}: chọn lại`, { exact: true }).first(),
        ).toBeAttached({ timeout: 30_000 });
    }
  }

  await test.step("Mở web, bấm Quét mã QR", async () => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Chưa có trường" })).toBeVisible();
    await page.getByRole("button", { name: "Quét mã QR" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Thông tin" })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText(VIDEO_SCHOOL.name)).toBeVisible();
  });

  await test.step("Khai họ tên, ngày sinh, SĐT, SĐT phụ huynh", async () => {
    await page.getByLabel("Họ và tên", { exact: true }).pressSequentially(NAME, { delay: 40 });
    await page.getByLabel("Ngày sinh").fill(DOB);
    await page.getByLabel("SĐT", { exact: true }).pressSequentially(PHONE_NUMBER, { delay: 40 });
    await page.getByLabel("SĐT phụ huynh").pressSequentially(PARENT_PHONE, { delay: 40 });
  });

  await test.step("Đọc điều khoản, bấm Đồng ý", async () => {
    await page.getByRole("button", { name: "điều khoản xử lý dữ liệu cá nhân" }).click();
    await look(page, 2000);
    await page.getByRole("dialog").getByRole("button", { name: "Đồng ý" }).click();
    await expect(page.getByRole("checkbox", { name: "Đồng ý" })).toBeChecked();
    await page.getByRole("button", { name: "Tiếp tục" }).click();
  });

  await test.step("Xem thông tin ngân hàng", async () => {
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
    // Nút bước 1 ở đầu trang cũng tên Thông tin, nút của ngân hàng có aria-describedby.
    await page.locator('button[aria-label="Thông tin"][aria-describedby]').first().click();
    const info = page.getByRole("dialog", { name: MB });
    await expect(info.getByText("Tổng đài")).toBeVisible();
    await look(page, 2500);
    await info.getByRole("button", { name: "Đóng" }).first().click();
    await expect(info).toHaveCount(0);
  });

  await test.step("Chọn MB Bank và ví ShopeePay", async () => {
    // Nút Thông tin không có aria-pressed nên không lẫn với nút chọn ngân hàng.
    for (const name of [MB, SPP])
      await page.getByRole("button", { name: new RegExp(name), pressed: false }).click();
    await expect(page.getByText("Đã chọn 2.")).toBeVisible();
    await look(page, 2500);
    await page.getByRole("button", { name: "Tiếp tục" }).click();
    await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
  });

  await test.step("MB Bank: màn video hướng dẫn tự mở, xem hết mới đóng được", async () => {
    await expect(page.getByRole("dialog", { name: /Video hướng dẫn/ })).toBeVisible();
    await look(page, 2500);
    await watchGuideVideo(page);
  });

  await test.step("MB Bank: bước 1 mở link QR để tải app", async () => {
    await expect(tab(MB)).toHaveAttribute("aria-selected", "true");
    await expect(panel.getByRole("button", { name: /^Bước \d+: / })).toHaveCount(2);
    await look(page, 2000);
    // Link mở ngay trong trang; trả 204 để trình duyệt ở lại trang và lượt quay không gọi ra ngoài.
    await page.context().route("https://www.mbbank.com.vn/**", (r) => r.fulfill({ status: 204 }));
    await panel.getByRole("link", { name: "Mở link QR" }).click();
    await card(page, "Tải app và mở tài khoản", "Chụp màn hình từng bước để nộp ảnh.");
  });

  await test.step("Bước 2 gửi ảnh, xem lại video hướng dẫn", async () => {
    await guideStep(panel, "Gửi ảnh chụp màn hình");
    await look(page);
    await panel.getByRole("button", { name: /Xem video/ }).click();
    const video = page.getByRole("dialog", { name: /Video hướng dẫn/ });
    await expect(video.locator("video")).toBeVisible();
    await look(page, 2500);
    await video.getByRole("button", { name: "Đóng" }).click();
    await expect(video).toHaveCount(0);
  });

  await test.step("Xem ảnh mẫu", async () => {
    const sample = panel.getByRole("button", { name: /Xem ảnh mẫu/ }).first();
    await show(sample);
    await sample.click();
    const viewer = page.getByRole("dialog", { name: /Ảnh mẫu/ });
    await expect(viewer.getByRole("img")).toBeVisible();
    await look(page);
    await viewer.getByRole("button", { name: "Đóng" }).click();
  });

  await test.step("MB Bank: chọn ảnh cho từng khung", async () => {
    await submitPhotos("MB");
  });

  await test.step("Đủ ảnh: hộp chúc mừng kèm lời cảm ơn, bấm Làm tiếp ShopeePay", async () => {
    const done = doneDialog(page, new RegExp(`^Hoàn thành .*${MB}`));
    await expect(done).toBeVisible({ timeout: 30_000 });
    await note(
      page,
      ["Đủ ảnh là MB Bank tự chuyển Chờ kiểm tra.", "Lần đầu, hộp có lời cảm ơn."],
      3500,
    );
    await expect(done.getByText(/^Mời bạn mở thêm một tài khoản ngân hàng/)).toBeVisible();
    await show(done.getByText("Quà tặng gồm:"));
    await look(page, 2500);
    await done.getByRole("button", { name: `Làm tiếp ${SPP}` }).click();
    await expect(done).toHaveCount(0);
    await expect(tab(MB)).toContainText("đã gửi");
  });

  await test.step("ShopeePay 2 bước như ngân hàng: chọn ảnh, hộp chúc mừng có câu cảm ơn, bấm Để sau", async () => {
    await expect(tab(SPP)).toHaveAttribute("aria-selected", "true");
    await expect(panel.getByRole("button", { name: /^Bước \d+: / })).toHaveCount(2);
    await look(page, 2000);
    await guideStep(panel, "Gửi ảnh chụp màn hình");
    await submitPhotos(VIDEO_WALLET.code);
    const done = doneDialog(page, `Hoàn thành ${SPP}!`);
    await expect(done).toBeVisible({ timeout: 30_000 });
    await expect(done.getByText("Cảm ơn bạn đã đồng hành cùng quỹ khuyến học")).toBeVisible();
    await look(page, 4000);
    await done.getByRole("button", { name: "Để sau" }).click();
    await expect(done).toHaveCount(0);
  });

  await test.step("Chờ nhân viên kiểm tra", async () => {
    await expect(page.getByRole("heading", { name: NAME })).toBeVisible();
    await expect(page.getByText("Chờ kiểm tra")).toHaveCount(2);
    await look(page, 2500);
  });

  await test.step("Nhân viên đánh dấu Đạt, mã gửi tới Zalo phụ huynh", async () => {
    const token = await page.evaluate(
      () => JSON.parse(localStorage.getItem("mgi.profiles") ?? "[]")[0]?.token,
    );
    const me = await page.request.get(`${STUDENT}/api/customers/me`, {
      headers: { Origin: STUDENT, Authorization: `Bearer ${token}` },
    });
    const banks: { id: string }[] = (await me.json()).banks;
    for (const b of banks)
      await ok(
        await staff.post(`/api/admin/customer-banks/${b.id}/review`, {
          data: { result: "passed", expected: "pending" },
        }),
      );
    // Worker Zalo giả trên DB video: tin chuyển sang Đã gửi, không gửi tin thật.
    videoWorkers();
    await card(
      page,
      "Nhân viên kiểm tra ảnh",
      "MB Bank Đạt trước, ShopeePay Đạt sau. Mã voucher gửi tới Zalo phụ huynh.",
    );
  });

  const region = page.getByRole("region", { name: "Bảo hiểm PVI" });
  await test.step("Mở lại web: MB Bank và ShopeePay Đạt, mã voucher đã gửi qua Zalo", async () => {
    await page.reload();
    await expect(page.getByText("Đạt", { exact: true })).toHaveCount(2);
    await expect(region.getByText(/^Đã gửi voucher qua Zalo số /)).toBeVisible();
    await expect(region.getByText("(bank 2)")).toBeVisible();
    await look(page, 2000);
    await show(region);
    await look(page);
  });

  await test.step("Xem quà của từng ngân hàng", async () => {
    const bankGift = page.getByText("Ngân hàng tặng 30.000 đồng vào tài khoản", { exact: true });
    await expect(bankGift).toBeVisible();
    await show(bankGift);
    await look(page, 1500);
    const walletGift = page.getByText(`${SPP} tặng 80.000 xu và voucher`);
    await expect(walletGift).toBeVisible();
    await expect(page.getByText("Xem trong app Shopee")).toBeVisible();
    await show(walletGift);
    await note(
      page,
      [
        "Số tiền đi theo ngân hàng, nhập ở form Ngân hàng.",
        "ShopeePay tặng xu và voucher trong app Shopee.",
      ],
      3500,
    );
  });

  await test.step("Ngân hàng Đạt đầu không có bảo hiểm, ngân hàng Đạt thứ 2 có 1 năm", async () => {
    const insured = page
      .getByRole("list", { name: "Ngân hàng đã gửi" })
      .getByRole("listitem")
      .filter({ has: page.getByText("Bảo hiểm PVI 1 năm", { exact: true }) });
    await expect(insured).toHaveCount(1);
    await expect(insured).toContainText(SPP);
    await show(insured);
    await note(
      page,
      ["MB Bank Đạt đầu: không có bảo hiểm.", "ShopeePay Đạt thứ 2: thêm 1 năm bảo hiểm PVI."],
      3500,
    );
  });

  await test.step("Bấm icon sách: cách lấy mã voucher trong Zalo", async () => {
    await region.getByRole("button", { name: "Hướng dẫn lấy mã voucher" }).click();
    const guide = page.getByRole("dialog", { name: "Lấy mã voucher trong Zalo" });
    await expect(guide.getByRole("link", { name: "Mở Zalo OA" })).toBeVisible();
    await look(page, 2500);
    await guide.getByRole("button", { name: "Đóng" }).click();
  });

  const vouchers = async () =>
    (await (await staff.get(`/api/admin/vouchers?q=${encodeURIComponent(NAME)}`)).json()).rows[0];
  const { code } = await vouchers();
  const start = new Date(Date.now() + 31 * 3600 * 1000).toISOString().slice(0, 10);
  let orderId = "";
  await test.step("Bấm Nhận bảo hiểm, chọn bảo hiểm học sinh, dán mã voucher từ Zalo", async () => {
    await region.getByRole("button", { name: "Nhận bảo hiểm" }).click();
    const dialog = page.getByRole("dialog", { name: "Nhận bảo hiểm" });
    await dialog
      .getByLabel("Loại bảo hiểm")
      .selectOption({ label: "Bảo hiểm tai nạn học sinh 1 năm" });
    await dialog.getByLabel("Giới tính").selectOption({ label: "Nam" });
    await dialog.getByLabel("CCCD của học sinh").fill("079210001234");
    await dialog.getByLabel("Họ tên phụ huynh").fill(PARENT);
    await look(page);
    // Học sinh chép mã trong tin Zalo; lượt quay ghi mã vào bộ nhớ tạm thay bước đó.
    await page.evaluate((c) => navigator.clipboard.writeText(c), code);
    await dialog.getByRole("button", { name: "Dán" }).click();
    await expect(dialog.getByLabel("Mã voucher")).toHaveValue(code);
    await look(page);
    await dialog.getByRole("button", { name: "Nhận bảo hiểm" }).click();
    await expect(dialog).toHaveCount(0);
    orderId = (await vouchers()).order.id;
  });

  await test.step("Thẻ Bảo hiểm PVI: Đang cấp bảo hiểm tai nạn học sinh", async () => {
    await expect(
      region.getByText("Đang cấp bảo hiểm tai nạn học sinh", { exact: true }),
    ).toBeVisible();
    await show(region);
    await look(page, 2500);
  });

  await test.step("Nhân viên tải giấy chứng nhận lên", async () => {
    await ok(await staff.post(`/api/admin/insurance/${orderId}/manual`));
    await ok(await staff.post(`/api/admin/insurance/${orderId}/take`));
    const [y, m, d] = start.split("-");
    const photo = await certificateScreen("Tai nạn học sinh", [
      ["Số giấy chứng nhận", POLICY],
      ["Họ tên học sinh", NAME],
      ["Trường", VIDEO_SCHOOL.name],
      ["Thời hạn", `${d}/${m}/${y} - ${d}/${m}/${Number(y) + 1}`],
    ]);
    await ok(
      await staff.post(`/api/admin/insurance/${orderId}/finish`, {
        multipart: {
          policyNumber: POLICY,
          file: { name: "gcn.webp", mimeType: "image/webp", buffer: Buffer.from(photo) },
        },
      }),
    );
    await card(
      page,
      "Nhân viên tải giấy chứng nhận lên",
      "Giấy chứng nhận hiện trên web và gửi qua Zalo.",
    );
  });

  await test.step("Mở lại web: xem giấy chứng nhận bảo hiểm", async () => {
    await page.reload();
    await expect(page.getByText("Đã có bảo hiểm")).toBeVisible();
    const image = page.getByRole("img", { name: `Giấy chứng nhận ${POLICY}` });
    await expect(image).toHaveJSProperty("complete", true, { timeout: 20_000 });
    await show(page.getByText(POLICY, { exact: true }));
    await look(page);
    await show(image);
    await look(page, 2500);
  });

  await test.step("Bấm Tải ảnh để lưu giấy chứng nhận", async () => {
    const link = page.getByRole("link", { name: "Tải ảnh" });
    await show(link);
    const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
    expect(download.suggestedFilename()).toMatch(/\.(webp|jpe?g|png)$/);
    await look(page, 2000);
  });
  await staff.dispose();
});
