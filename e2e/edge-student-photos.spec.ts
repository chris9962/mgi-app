import { doneDialog, guideStep, tabPanel } from "./edge-student-support";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { BANK, NAME, SCHOOL, SLOT } from "../scripts/e2e-data-student";
import {
  PHONE,
  PHOTO,
  apiCreate,
  apiPhotos,
  apiPick,
  dbOp,
  device,
  expectInsideScreen,
  expectNoSideScroll,
  info,
  onDevice,
  withEdgeData,
  type ApiStudent,
  type Info,
} from "./edge-student-support";

test.use(PHONE);
withEdgeData();

const MAIN = "Ảnh màn hình chính";
const BANK_NAME_P1 = NAME.p1;
const BANK_NAME_P3 = NAME.p3;
const TRANSFER = "Ảnh chuyển khoản";

// Mỗi ca một học sinh đã giữ chỗ P1 (2 khung) và P3 (1 khung), đang ở tab P1 của B3.
async function atB3(
  page: Page,
  request: import("@playwright/test").APIRequestContext,
  name: string,
): Promise<ApiStudent> {
  const s = await apiCreate(request, SCHOOL.photo, info(name));
  await apiPick(request, s, [BANK.p1, BANK.p3]);
  await onDevice(page, device(SCHOOL.photo, s));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
  await guideStep(tabPanel(page), "Gửi ảnh chụp màn hình");
  return s;
}

const slotItem = (page: Page, name: string) =>
  tabPanel(page).getByRole("listitem", { includeHidden: true }).filter({ hasText: name });

function countUploads(page: Page) {
  const seen = { n: 0 };
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/customers/me/photos")
      seen.n += 1;
  });
  return seen;
}

async function pick(
  page: Page,
  slot: string,
  file: string | { name: string; mimeType: string; buffer: Buffer },
) {
  await tabPanel(page).getByLabel(`${slot}: chọn ảnh`).setInputFiles(file);
}

test("E1 file văn bản đổi đuôi .jpg: báo chỉ nhận ảnh, khung vẫn trống", async ({
  page,
  request,
}) => {
  await atB3(page, request, "Ảnh Giả Đuôi");
  await pick(page, MAIN, {
    name: "anh.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("đây không phải ảnh, chỉ là chữ"),
  });
  await expect(slotItem(page, MAIN).getByRole("alert")).toHaveText(
    "Chỉ nhận ảnh jpg, png, webp hoặc heic.",
  );
  await expect(tabPanel(page).getByLabel(`${MAIN}: chọn ảnh`)).toBeEnabled();
});

test("E2 file .txt: báo không mở được ảnh, không gửi lên máy chủ", async ({ page, request }) => {
  await atB3(page, request, "Tệp Chữ");
  const uploads = countUploads(page);
  await pick(page, MAIN, {
    name: "ghi-chu.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("ghi chú"),
  });
  await expect(slotItem(page, MAIN).getByRole("alert")).toHaveText(
    "Không mở được ảnh này. Chọn ảnh khác.",
  );
  expect(uploads.n).toBe(0);
});

test("E3 file 0 byte: báo file rỗng như mgst-app, không báo Chọn ảnh", async ({
  page,
  request,
}) => {
  await atB3(page, request, "Tệp Rỗng");
  await pick(page, MAIN, { name: "anh.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(0) });
  await expect(slotItem(page, MAIN).getByRole("alert")).toHaveText("File rỗng.");
});

test("E4 file HEIC 21 MB trình duyệt không mở được: báo lớn hơn 20 MB ngay ở máy, không gửi lên máy chủ", async ({
  page,
  request,
}) => {
  await atB3(page, request, "Ảnh Quá Nặng");
  const uploads = countUploads(page);
  await pick(page, MAIN, {
    name: "IMG_0001.HEIC",
    mimeType: "image/heic",
    buffer: randomBytes(21 * 1024 * 1024),
  });
  await expect(slotItem(page, MAIN).getByRole("alert")).toHaveText("Ảnh lớn hơn 20 MB.");
  expect(uploads.n).toBe(0);
});

test("E5 ảnh HEIC thật mà Chrome không mở được: gửi bản gốc, máy chủ đổi WebP, khung ghi Đã gửi", async ({
  page,
  request,
}) => {
  const s = await atB3(page, request, "Ảnh Máy Android");
  await pick(page, MAIN, {
    name: "IMG_0002.HEIC",
    mimeType: "image/heic",
    buffer: readFileSync("tests/fixtures/heic-320x240.heic"),
  });
  await expect(tabPanel(page).getByLabel(`${MAIN}: chọn lại`)).toBeAttached({
    timeout: 30_000,
  });
  await expect(slotItem(page, MAIN).getByText("Đã gửi")).toBeVisible();
  const photo = (await s.me()).banks[0].slots[0].photo!;
  expect(new URL(photo.url).pathname).toMatch(/\.webp$/);
});

test("E6, E7 ảnh JPEG 6000x8000 và ảnh PNG 1x1: gửi được, ảnh lớn được nén dưới 300 KB", async ({
  page,
  request,
}) => {
  const s = await atB3(page, request, "Ảnh Rất Lớn Rất Nhỏ");
  const big = await sharp({
    create: { width: 6000, height: 8000, channels: 3, background: { r: 30, g: 120, b: 200 } },
  })
    .jpeg({ quality: 90 })
    .toBuffer();
  const tiny = await sharp({
    create: { width: 1, height: 1, channels: 3, background: { r: 0, g: 0, b: 0 } },
  })
    .png()
    .toBuffer();
  await pick(page, MAIN, { name: "lon.jpg", mimeType: "image/jpeg", buffer: big });
  await expect(tabPanel(page).getByLabel(`${MAIN}: chọn lại`)).toBeAttached({
    timeout: 60_000,
  });
  await pick(page, TRANSFER, { name: "nho.png", mimeType: "image/png", buffer: tiny });
  // Ảnh cuối lưu xong là P1 Chờ kiểm tra: khung không còn nút chọn lại, hộp chúc mừng mở.
  await expect(doneDialog(page, `Hoàn thành ${BANK_NAME_P1}!`)).toBeVisible({ timeout: 30_000 });
  const [main, transfer] = (await s.me()).banks[0].slots;
  expect(main.photo!.sizeBytes).toBeLessThanOrEqual(300 * 1024);
  expect(transfer.photo!.sizeBytes).toBeGreaterThan(0);
});

test("E8 đang tải ảnh ở một khung: ô chọn của khung đó khoá, khung khác vẫn tải được, hộp chúc mừng chỉ mở khi ảnh đang tải xong", async ({
  page,
  request,
}) => {
  await atB3(page, request, "Hai Khung Cùng Lúc");
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  let first = true;
  await page.route("**/api/customers/me/photos", async (route) => {
    if (first) {
      first = false;
      await gate;
    }
    await route.continue();
  });
  await pick(page, MAIN, PHOTO);
  await expect(slotItem(page, MAIN).getByText("Đang tải ảnh")).toBeVisible();
  await expect(tabPanel(page).getByLabel(`${MAIN}: chọn ảnh`)).toBeDisabled();
  await pick(page, TRANSFER, PHOTO);
  await expect(tabPanel(page).getByLabel(`${TRANSFER}: chọn lại`)).toBeAttached({
    timeout: 30_000,
  });
  await expect(slotItem(page, MAIN).getByText("Đang tải ảnh")).toBeVisible();
  await expect(doneDialog(page)).toHaveCount(0);
  release();
  // Ảnh cuối lưu xong là P1 Chờ kiểm tra: khung không còn nút chọn lại, hộp chúc mừng mở.
  await expect(doneDialog(page, `Hoàn thành ${BANK_NAME_P1}!`)).toBeVisible({ timeout: 30_000 });
  await expect(
    doneDialog(page).getByRole("button", { name: `Làm tiếp ${BANK_NAME_P3}` }),
  ).toBeVisible();
});

// Học sinh đã gửi kiểm tra P1 (2 khung) và P3 (1 khung), đang ở màn Kết quả.
async function atResult(
  page: Page,
  request: import("@playwright/test").APIRequestContext,
  name: string,
  extra: Partial<Info> = {},
): Promise<ApiStudent> {
  const s = await apiCreate(request, SCHOOL.photo, info(name, extra));
  await apiPick(request, s, [BANK.p1, BANK.p3]);
  await apiPhotos(request, s);
  await onDevice(page, device(SCHOOL.photo, s));
  await page.goto("/");
  await expect(banks(page)).toBeVisible();
  return s;
}

const banks = (page: Page) => page.getByRole("list", { name: "Ngân hàng đã gửi" });
const bankRow = (page: Page, name: string) =>
  banks(page).getByRole("button", { name: new RegExp(name) });
const photosDialog = (page: Page, name: string) =>
  page.getByRole("dialog", { name: `Ảnh ${name}` });
const keyOf = (url: string) => new URL(url).pathname;
const firstPhoto = async (s: ApiStudent) => keyOf((await s.me()).banks[0].slots[0].photo!.url);

// Học sinh nộp đủ ảnh P1 (2 khung) nên P1 Chờ kiểm tra, chưa nộp ảnh P3: còn ở bước 3, tab P3 đang mở.
async function atStep3(
  page: Page,
  request: import("@playwright/test").APIRequestContext,
  name: string,
): Promise<ApiStudent> {
  const s = await apiCreate(request, SCHOOL.photo, info(name));
  await apiPick(request, s, [BANK.p1, BANK.p3]);
  await apiPhotos(request, s, [SLOT.p3]);
  await onDevice(page, device(SCHOOL.photo, s));
  await page.goto("/");
  await expect(page.getByRole("tablist", { name: "Ngân hàng đã chọn" })).toBeVisible();
  return s;
}

const bankTab = (page: Page, name: string) => page.getByRole("tab", { name: new RegExp(name) });

test("E13 bước 3: ngân hàng đã gửi có nút Đổi ảnh, mở hộp Ảnh, chọn lại ảnh thì ảnh mới thay ảnh cũ, ngân hàng vẫn Chờ kiểm tra; Esc trả con trỏ về nút; ngân hàng Đạt không có nút", async ({
  page,
  request,
}) => {
  const s = await atStep3(page, request, "Đổi Ảnh Ở Bước Ba");
  const before = await firstPhoto(s);
  await bankTab(page, BANK_NAME_P1).click();
  await expect(tabPanel(page)).toContainText("Chờ kiểm tra");
  const change = tabPanel(page).getByRole("button", { name: "Đổi ảnh" });
  await change.click();
  const dialog = photosDialog(page, BANK_NAME_P1);
  await expect(dialog.getByRole("listitem")).toHaveCount(2);
  await expect(dialog.getByText("Đã gửi")).toHaveCount(2);
  await expectInsideScreen(page, dialog);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(change).toBeFocused();

  await change.click();
  await dialog.getByLabel(`${MAIN}: chọn lại`).setInputFiles({
    name: "chon-lai.png",
    mimeType: "image/png",
    buffer: await sharp({
      create: { width: 40, height: 60, channels: 3, background: { r: 40, g: 120, b: 200 } },
    })
      .png()
      .toBuffer(),
  });
  await expect.poll(() => firstPhoto(s), { timeout: 30_000 }).not.toBe(before);
  await expect(dialog.getByText("Đang tải ảnh")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Xong" }).click();
  await expect(dialog).toHaveCount(0);
  // Đổi ảnh của ngân hàng đã Chờ kiểm tra không mở lại hộp chúc mừng.
  await expect(doneDialog(page)).toHaveCount(0);
  await expect(tabPanel(page)).toContainText("Chờ kiểm tra");
  expect((await s.me()).banks.map((b) => b.status)).toEqual(["pending", "selected"]);

  dbOp("review", s.id, "passed");
  await page.reload();
  await bankTab(page, BANK_NAME_P1).click();
  await expect(tabPanel(page)).toContainText("Đạt");
  await expect(tabPanel(page).getByRole("button", { name: "Đổi ảnh" })).toHaveCount(0);
});

test("E12 hộp Sửa thông tin ở màn Kết quả: ô bắt buộc có dấu * và aria-required, ô Đơn vị không bắt buộc; dưới 18 tuổi thì SĐT phụ huynh có dấu *", async ({
  page,
  request,
}) => {
  await atResult(page, request, "Sửa Thông Tin Có Dấu");
  await page.getByRole("button", { name: "Sửa thông tin" }).click();
  const dialog = page.getByRole("dialog", { name: "Sửa thông tin" });
  const stars = dialog.locator('[aria-hidden="true"]', { hasText: "*" });
  for (const label of ["Họ và tên", "Ngày sinh", "SĐT"])
    await expect(dialog.getByLabel(label, { exact: true }), label).toHaveAttribute(
      "aria-required",
      "true",
    );
  const cls = dialog.getByLabel("Đơn vị: Ấp | lớp", { exact: true });
  await expect(cls).toHaveValue("10A1");
  await expect(cls).not.toHaveAttribute("aria-required", "true");
  await expect(stars).toHaveCount(3);
  await dialog
    .getByLabel("Ngày sinh", { exact: true })
    .fill(`20/05/${new Date().getFullYear() - 16}`);
  await expect(dialog.getByLabel("SĐT phụ huynh", { exact: true })).toHaveAttribute(
    "aria-required",
    "true",
  );
  await expect(stars).toHaveCount(4);
});

test("E12b hồ sơ không có Đơn vị: hộp Sửa thông tin không có ô Đơn vị, lưu SĐT mới được, Đơn vị vẫn trống", async ({
  page,
  request,
}) => {
  const s = await atResult(page, request, "Sửa Thông Tin Không Lớp", { className: "" });
  await page.getByRole("button", { name: "Sửa thông tin" }).click();
  const dialog = page.getByRole("dialog", { name: "Sửa thông tin" });
  await expect(dialog.getByLabel("Họ và tên", { exact: true })).toHaveValue(
    "Sửa Thông Tin Không Lớp",
  );
  await expect(dialog.getByLabel("Đơn vị: Ấp | lớp")).toHaveCount(0);
  await dialog.getByLabel("SĐT", { exact: true }).fill(`0924${String(Date.now()).slice(-6)}`);
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toHaveCount(0);
  expect((await s.me()).customer.className).toBe("");
});

test("E9 ngân hàng Chờ kiểm tra: bấm dòng mở hộp Ảnh, chọn lại một ảnh thì ảnh mới thay ảnh cũ, ngân hàng vẫn Chờ kiểm tra; Esc và Xong đóng hộp", async ({
  page,
  request,
}) => {
  const s = await atResult(page, request, "Đổi Ảnh Chờ Kiểm Tra");
  const before = await firstPhoto(s);
  await expect(banks(page).getByRole("button")).toHaveCount(2);
  await bankRow(page, BANK_NAME_P1).click();
  const dialog = photosDialog(page, BANK_NAME_P1);
  await expect(dialog.getByRole("listitem")).toHaveCount(2);
  await expect(dialog.getByText("Đã gửi")).toHaveCount(2);
  await expect(dialog.getByText(MAIN, { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Xong" })).toBeVisible();
  await expectInsideScreen(page, dialog);
  await expectNoSideScroll(page);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(bankRow(page, BANK_NAME_P1)).toBeFocused();

  await bankRow(page, BANK_NAME_P1).click();
  await dialog.getByLabel(`${MAIN}: chọn lại`).setInputFiles({
    name: "chon-lai.png",
    mimeType: "image/png",
    buffer: await sharp({
      create: { width: 40, height: 60, channels: 3, background: { r: 200, g: 40, b: 40 } },
    })
      .png()
      .toBuffer(),
  });
  await expect.poll(() => firstPhoto(s), { timeout: 30_000 }).not.toBe(before);
  await expect(dialog.getByText("Đang tải ảnh")).toHaveCount(0);
  await expect(dialog.getByText("Đã gửi")).toHaveCount(2);
  await dialog.getByRole("button", { name: "Xong" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(banks(page).getByText("Chờ kiểm tra")).toHaveCount(2);
  expect((await s.me()).banks.map((b) => b.status)).toEqual(["pending", "pending"]);
});

test("E10 file không phải ảnh trong hộp Ảnh: báo lỗi ở khung, ảnh cũ giữ nguyên", async ({
  page,
  request,
}) => {
  const s = await atResult(page, request, "Đổi Ảnh Sai Tệp");
  const before = await firstPhoto(s);
  await bankRow(page, BANK_NAME_P1).click();
  const dialog = photosDialog(page, BANK_NAME_P1);
  await dialog.getByLabel(`${MAIN}: chọn lại`).setInputFiles({
    name: "anh.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("đây không phải ảnh, chỉ là chữ"),
  });
  await expect(
    dialog.getByRole("listitem").filter({ hasText: MAIN }).getByRole("alert"),
  ).toHaveText("Chỉ nhận ảnh jpg, png, webp hoặc heic.");
  expect(await firstPhoto(s)).toBe(before);
});

test("E11 ngân hàng có kết quả khi hộp Ảnh đang mở: chọn ảnh thì máy chủ từ chối, hộp đóng, dòng Đạt và Không đạt không bấm được", async ({
  page,
  request,
}) => {
  const s = await atResult(page, request, "Đổi Ảnh Khi Đã Đạt");
  const before = await firstPhoto(s);
  await bankRow(page, BANK_NAME_P1).click();
  const dialog = photosDialog(page, BANK_NAME_P1);
  await expect(dialog).toBeVisible();
  dbOp("review", s.id, "passed,failed");
  await dialog.getByLabel(`${MAIN}: chọn lại`).setInputFiles(PHOTO);
  await expect(dialog).toHaveCount(0, { timeout: 30_000 });
  await expect(banks(page).getByText(/^(✓\s*)?Đạt$/)).toHaveCount(1);
  await expect(banks(page).getByText("Không đạt", { exact: true })).toHaveCount(1);
  await expect(banks(page).getByRole("button")).toHaveCount(0);
  expect(await firstPhoto(s)).toBe(before);
});
