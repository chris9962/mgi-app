import { expect, test, type Page } from "@playwright/test";
import { BANK, NAME, SCHOOL, SLOT } from "../scripts/e2e-data-student";
import { DEFAULT_THANKS_TEXT } from "../src/lib/settingsForm";
import {
  PHONE,
  PHOTO,
  apiCreate,
  apiPhotos,
  apiPick,
  dbOp,
  device,
  doneDialog,
  expectInsideBox,
  expectInsideScreen,
  expectNoSideScroll,
  guideStep,
  info,
  onDevice,
  withEdgeData,
  withZalo,
  withZaloOa,
  type ApiStudent,
  tabPanel,
} from "./edge-student-support";

// Máy đặt múi giờ khác Việt Nam: màn kết quả vẫn phải hiện giờ Việt Nam.
test.use({ ...PHONE, timezoneId: "America/New_York" });
withEdgeData();

const LONG_NAME = "NguyễnThịMinhKhai".repeat(6).slice(0, 100);
const LONG_CLASS = "12A1CHUYENTOANTINHOC";

async function submitted(
  request: import("@playwright/test").APIRequestContext,
  fullName = LONG_NAME,
): Promise<ApiStudent> {
  const s = await apiCreate(request, SCHOOL.long, info(fullName, { className: LONG_CLASS }));
  await apiPick(request, s, [BANK.longSpace, BANK.longWord]);
  await apiPhotos(request, s);
  return s;
}

const banks = (page: Page) => page.getByRole("list", { name: "Ngân hàng đã gửi" });

// Ảnh cuối lưu xong là ngân hàng Chờ kiểm tra: khung không còn nút chọn lại, test chờ hộp chúc mừng.
async function uploadLast(page: Page, slot: string) {
  const panel = tabPanel(page);
  await guideStep(panel, "Gửi ảnh chụp màn hình");
  await panel.getByLabel(`${slot}: chọn ảnh`).setInputFiles(PHOTO);
}

test("F1, F2, F4, F5 họ tên 100 ký tự không dấu cách, tên ngân hàng dài, gửi lúc 23:30 giờ Việt Nam: chữ xuống dòng, giờ Việt Nam, chưa có khối Bảo hiểm PVI", async ({
  page,
  request,
}) => {
  expect(LONG_NAME.length).toBe(100);
  const s = await submitted(request);
  dbOp("submitted", s.id, "2026-11-05T16:30:00Z");
  await onDevice(page, device(SCHOOL.long, s));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${LONG_NAME} - ${LONG_CLASS}`);
  await expect(
    page.getByText("Đã gửi 05/11/2026 23:30. Nhân viên kiểm tra trong giờ làm việc."),
  ).toBeVisible();
  await expect(banks(page).getByRole("listitem")).toHaveCount(2);
  await expect(banks(page).getByText("Chờ kiểm tra")).toHaveCount(2);
  await expect(page.getByRole("region", { name: "Bảo hiểm PVI" })).toHaveCount(0);
  await expectNoSideScroll(page);
  await expectInsideBox(banks(page).getByRole("listitem"), ":scope > *");
  await expectInsideScreen(page, page.locator("header").getByText(LONG_NAME));

  dbOp("submitted", s.id, "2026-11-05T17:30:00Z");
  await page.reload();
  await expect(
    page.getByText("Đã gửi 06/11/2026 00:30. Nhân viên kiểm tra trong giờ làm việc."),
  ).toBeVisible();
});

test("F3, F6, F7 có voucher, một ngân hàng Đạt một Không đạt: khối Bảo hiểm PVI không hiện mã, luôn ghi Đã gửi voucher dù tin chưa gửi, bị lỗi hay đã gửi; liên hệ Zalo ở thẻ và trong form mở hộp chép đủ 5 mục; form có dấu bắt buộc, tạo đơn bằng mã voucher; không có QR, không có câu nhân viên gọi cho phụ huynh", async ({
  page,
  request,
}) => {
  const s = await submitted(request, "Phạm Có Quà");
  dbOp("voucher", s.id);
  dbOp("review", s.id, "passed,failed");
  const code = `ZZE2E-HSB-${s.id.slice(0, 8)}`;
  const oaUrl = "https://zalo.me/zze2eoa";
  await withZaloOa(page, oaUrl);
  await onDevice(page, device(SCHOOL.long, s));
  await page.goto("/");
  await expect(banks(page)).toBeVisible();
  await expect(page.getByText(/kiểm tra xong|Đã gửi \d/i)).toHaveCount(0);
  await expect(banks(page).getByText(/^(✓\s*)?Đạt$/)).toHaveCount(1);
  await expect(banks(page).getByText("Không đạt", { exact: true })).toHaveCount(1);
  await expect(banks(page).getByText("Lý do: Sai mã giới thiệu")).toBeVisible();
  await expect(page.getByText(/gọi cho phụ huynh/)).toHaveCount(0);
  const insurance = page.getByRole("region", { name: "Bảo hiểm PVI" });
  const sentLine = insurance.getByText(/^Đã gửi voucher qua Zalo số \d{4} \d{3} \d{3}$/);
  await expect(sentLine).toBeVisible();
  await expect(insurance.getByText(/ZZE2E-HSB/i)).toHaveCount(0);
  const claim = insurance.getByRole("button", { name: "Nhận bảo hiểm" });
  await expect(claim).toBeVisible();
  await expect(
    insurance.getByText("Nếu chưa nhận được voucher, vui lòng liên hệ Zalo để được hỗ trợ"),
  ).toBeVisible();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.context().route(oaUrl, (r) => r.fulfill({ body: "Zalo OA" }));
  const me = await s.me();
  const contact = page.getByRole("dialog", { name: "Liên hệ Zalo để được hỗ trợ" });
  const copyInContact = async (missing: string) => {
    const openOa = contact.getByRole("link", { name: "Mở Zalo OA" });
    await expect(openOa).toHaveAttribute("href", oaUrl);
    await expectInsideScreen(page, contact);
    await contact.getByRole("button", { name: "Sao chép" }).click();
    await expect(contact.getByRole("button", { name: "Đã sao chép" })).toBeVisible();
    expect((await page.evaluate(() => navigator.clipboard.readText())).split("\n")).toEqual([
      `- Họ và tên học sinh: ${me.customer.fullName}`,
      `- Đơn vị: ${me.customer.className}`,
      `- Trường đang học: ${me.school.name}`,
      expect.stringMatching(/^- Số điện thoại (phụ huynh|học sinh): \d{10}$/),
      expect.stringMatching(new RegExp(`^- Nội dung cần hỗ trợ: Chưa nhận được ${missing} - .+$`)),
    ]);
    const [zaloTab] = await Promise.all([page.waitForEvent("popup"), openOa.click()]);
    await zaloTab.close();
    await contact.getByRole("button", { name: "Đóng" }).click();
    await expect(contact).toHaveCount(0);
  };
  const contactLink = { name: "liên hệ Zalo để được hỗ trợ" };
  await insurance.getByRole("link", contactLink).click();
  await copyInContact("voucher");
  await expect(insurance.getByRole("img")).toHaveCount(0);
  await expectInsideBox(insurance, "a, button");
  await expectNoSideScroll(page);
  await expectInsideBox(banks(page).getByRole("listitem"), ":scope > *");

  await insurance.getByRole("button", { name: "Hướng dẫn lấy mã voucher" }).click();
  const guide = page.getByRole("dialog", { name: "Lấy mã voucher trong Zalo" });
  const open = guide.getByRole("link", { name: "Mở Zalo OA" });
  await expect(open).toHaveAttribute("href", oaUrl);
  await expect(open).toHaveAttribute("target", "_blank");
  await expectInsideScreen(page, guide);
  await guide.getByRole("button", { name: "Đóng" }).click();

  for (const status of ["failed", "sent"]) {
    dbOp("zalo", s.id, status);
    await page.reload();
    await expect(sentLine).toBeVisible();
    await expect(insurance.getByRole("button", { name: "Hướng dẫn lấy mã voucher" })).toBeVisible();
  }
  await expectInsideScreen(page, claim);
  await claim.click();
  const dialog = page.getByRole("dialog", { name: "Nhận bảo hiểm" });
  const voucherCode = dialog.getByLabel("Mã voucher");
  const submit = dialog.getByRole("button", { name: "Nhận bảo hiểm" });
  await expect(dialog.getByLabel("Biển số xe")).toBeVisible();
  await expect(dialog.getByLabel("Loại xe")).toHaveCount(0);
  await expect(dialog.getByLabel("Số khung")).toBeVisible();
  await expect(dialog.getByLabel("Số máy")).toBeVisible();
  for (const name of ["Loại bảo hiểm", "Ngày bắt đầu", "Họ tên chủ xe", "SĐT", "Địa chỉ"])
    await expect(dialog.getByLabel(name, { exact: true })).toHaveAttribute("aria-required", "true");
  for (const field of [dialog.getByLabel("Biển số xe"), voucherCode])
    await expect(field).toHaveAttribute("aria-required", "true");
  await dialog.getByLabel("Biển số xe").fill("84B1-123.45");
  await dialog.getByRole("link", contactLink).click();
  await copyInContact("voucher");
  await expect(dialog.getByLabel("Biển số xe")).toHaveValue("84B1-123.45");
  const ownerName = await dialog.getByLabel("Họ tên chủ xe").inputValue();
  expect(ownerName).not.toBe("");
  await dialog
    .getByLabel("Loại bảo hiểm")
    .selectOption({ label: "Bảo hiểm tai nạn hộ sử dụng điện 1 năm" });
  await expect(dialog.getByLabel("Họ tên chủ hộ")).toHaveValue("");
  await expect(dialog.getByLabel("Ngày sinh", { exact: true })).toHaveValue("");
  await dialog
    .getByLabel("Loại bảo hiểm")
    .selectOption({ label: "Bảo hiểm tai nạn học sinh 1 năm" });
  await expect(dialog.getByLabel("Họ tên học sinh")).toHaveValue(ownerName);
  await submit.click();
  await expect(voucherCode).toHaveAccessibleDescription("Nhập mã voucher");
  const gender = dialog.getByLabel("Giới tính");
  await expect(gender).toHaveAccessibleDescription("Chọn giới tính");
  await gender.selectOption({ label: "Nữ" });
  const idNumber = dialog.getByLabel("CCCD của học sinh");
  await expect(idNumber).toHaveAccessibleDescription("Nhập CCCD của học sinh");
  await idNumber.fill("079200001234");
  const dob = dialog.getByLabel("Ngày sinh", { exact: true });
  await expect(dob).toHaveValue("01/01/2000");
  const parentName = dialog.getByLabel("Họ tên phụ huynh");
  await expect(parentName).toHaveCount(0);
  await dob.fill("01/01/2015");
  await parentName.fill("ZZE2E Phụ Huynh");
  await voucherCode.fill("ZZE2E-SAI");
  await submit.click();
  await expect(voucherCode).toHaveAccessibleDescription("Mã voucher không đúng.");
  await voucherCode.fill(` ${code.toLowerCase()} `);
  await submit.click();
  await expect(dialog).toHaveCount(0);
  await expect(
    insurance.getByText("Đang cấp bảo hiểm tai nạn học sinh", { exact: true }),
  ).toBeVisible();
  await expect(insurance.getByText(/ZZE2E-HSB/i)).toHaveCount(0);
  await expect(sentLine).toHaveCount(0);
  await expect(claim).toHaveCount(0);
  await insurance.getByRole("link", contactLink).click();
  await copyInContact("bảo hiểm");

  await page.reload();
  await expect(banks(page).getByText("Không đạt", { exact: true })).toHaveCount(1);
});

test("F8 nút Zalo nổi ở màn hết lượt và màn kết quả: hộp Hỗ trợ qua Zalo nằm gọn trong khổ 390 px", async ({
  page,
  request,
}) => {
  const zaloUrl = `https://zalo.me/g/${"zzhsbnhomzalohotrohocsinh".repeat(4)}`;
  await withZalo(page, zaloUrl);
  const screens: [string, ApiStudent, string][] = [
    [
      SCHOOL.empty,
      await apiCreate(request, SCHOOL.empty, info("Zalo Hết Lượt")),
      "Ngân hàng đã hết lượt trong tháng này",
    ],
    [
      SCHOOL.long,
      await submitted(request, "Zalo Màn Kết Quả"),
      "Zalo Màn Kết Quả - 12A1CHUYENTOANTINHOC",
    ],
  ];
  for (const [school, s, heading] of screens) {
    await onDevice(page, device(school, s));
    await page.goto("/");
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByText("Liên hệ hỗ trợ qua Zalo")).toHaveCount(0);
    const support = page.getByRole("button", { name: "Hỗ trợ qua Zalo" });
    await expectInsideScreen(page, support);
    await support.click();
    const dialog = page.getByRole("dialog", { name: "Hỗ trợ qua Zalo" });
    const { fullName, className } = (await s.me()).customer;
    await expect(dialog.getByText(`${fullName} - ${className}`)).toBeVisible();
    const open = dialog.getByRole("link", { name: "Sao chép và mở Zalo" });
    await expect(open).toHaveAttribute("href", zaloUrl);
    await expect(open).toHaveAttribute("target", "_blank");
    await expect(dialog.getByRole("img")).toHaveCount(0);
    await expectInsideScreen(page, dialog);
    await expectInsideBox(dialog, "a, button");
    await expectNoSideScroll(page);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
});

test("F9 ngân hàng đầu tiên đủ ảnh trên máy: hộp chúc mừng có lời cảm ơn, màn không có khung cảm ơn; ngân hàng sau đủ ảnh thì hộp không còn lời cảm ơn, tải lại không mở hộp", async ({
  page,
  request,
}) => {
  const s = await apiCreate(request, SCHOOL.photo, info("Cảm Ơn Lần Đầu"));
  await apiPick(request, s, [BANK.p1, BANK.p3]);
  await apiPhotos(request, s, [SLOT.p1Transfer, SLOT.p3]);
  await onDevice(page, device(SCHOOL.photo, s, false));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
  await expect(doneDialog(page)).toHaveCount(0);
  await uploadLast(page, "Ảnh chuyển khoản");
  const first = doneDialog(page, `Hoàn thành ${NAME.p1}!`);
  await expect(first).toBeVisible({ timeout: 30_000 });
  await expect(first.getByText(DEFAULT_THANKS_TEXT)).toBeVisible();
  await expectInsideScreen(page, first.getByRole("button", { name: "Để sau" }));
  await first.getByRole("button", { name: "Để sau" }).click();
  await expect(first).toHaveCount(0);
  await expect(page.getByText(DEFAULT_THANKS_TEXT)).toHaveCount(0);

  await uploadLast(page, "Ảnh màn hình chính");
  const second = doneDialog(page, `Hoàn thành ${NAME.p3}!`);
  await expect(second).toBeVisible({ timeout: 30_000 });
  await expect(second.getByText(DEFAULT_THANKS_TEXT)).toHaveCount(0);
  await second.getByRole("button", { name: "Để sau" }).click();
  await expect(second).toHaveCount(0);
  await expectNoSideScroll(page);

  await page.reload();
  await expect(banks(page).getByRole("listitem")).toHaveCount(2);
  await expect(doneDialog(page)).toHaveCount(0);
});

test("F10 nộp ảnh cuối của ngân hàng thứ hai rồi tới màn Kết quả: hộp Nhận quà không mở vì ngân hàng chưa Đạt, hộp chúc mừng có lời cảm ơn; Esc cũng tính là đã xem", async ({
  page,
  request,
}) => {
  const s = await apiCreate(request, SCHOOL.long, info("Quà Rồi Cảm Ơn"));
  await apiPick(request, s, [BANK.longSpace, BANK.longWord]);
  await apiPhotos(request, s, [SLOT.longWord]);
  await onDevice(page, device(SCHOOL.long, s, false));
  await page.goto("/");
  await uploadLast(page, "Ảnh màn hình chính");
  // Trường chỉ có 2 ngân hàng: hộp cuối tổng kết cả 2 ngân hàng.
  const done = doneDialog(page, "Hoàn thành cả 2 ngân hàng!");
  await expect(done).toBeVisible({ timeout: 30_000 });
  await expect(done.getByText(DEFAULT_THANKS_TEXT)).toBeVisible();
  await expect(page.getByRole("dialog", { name: /Nhận 20\.000/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(done).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("mgi.thanksSeen"))).toContain(s.id);

  await page.reload();
  await expect(banks(page).getByRole("listitem")).toHaveCount(2);
  await expect(doneDialog(page)).toHaveCount(0);
});

test("F11 ngân hàng 1 đã gửi bị Không đạt, ngân hàng 2 chưa gửi: màn Mở tài khoản, tab ngân hàng 1 hiện lý do thay chữ Đã kiểm tra xong", async ({
  page,
  request,
}) => {
  const s = await apiCreate(request, SCHOOL.long, info("Lý Do Không Đạt"));
  await apiPick(request, s, [BANK.longSpace, BANK.longWord]);
  await apiPhotos(request, s, [SLOT.longWord]);
  dbOp("review", s.id, "failed");
  await onDevice(page, device(SCHOOL.long, s));
  await page.goto("/");
  await page.getByRole("tab").first().click();
  const panel = tabPanel(page);
  await expect(panel.getByText("Không đạt", { exact: true })).toBeVisible();
  await expect(panel.getByText("Lý do: Sai mã giới thiệu")).toBeVisible();
  await expect(panel.getByText("Đã kiểm tra xong.")).toHaveCount(0);
  await expectNoSideScroll(page);
});

test("F9 điều khoản đổi sau khi học sinh đã đồng ý: hộp Điều khoản hiện lại, không đóng được, Đồng ý thì tắt và không hỏi lại", async ({
  page,
  request,
}) => {
  const s = await apiCreate(request, SCHOOL.photo, info("Đồng Ý Lại"));
  dbOp("consentOld", s.id);
  await onDevice(page, device(SCHOOL.photo, s));
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Điều khoản xử lý dữ liệu cá nhân" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("SĐT của phụ huynh khi học sinh dưới 18 tuổi.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Đóng" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Đồng ý" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
  await expect(dialog).toHaveCount(0);
});

test("F12 điều khoản đổi, máy chưa xem lời cảm ơn, tab kia nộp ảnh cuối: chỉ hộp Điều khoản mở, Đồng ý xong hộp chúc mừng mới mở, có lời cảm ơn", async ({
  page,
  request,
}) => {
  const s = await apiCreate(request, SCHOOL.long, info("Đồng Ý Rồi Cảm Ơn"));
  await apiPick(request, s, [BANK.longSpace, BANK.longWord]);
  await apiPhotos(request, s, [SLOT.longWord]);
  dbOp("consentOld", s.id);
  await onDevice(page, device(SCHOOL.long, s, false));
  await page.goto("/");
  const consent = page.getByRole("dialog", { name: "Điều khoản xử lý dữ liệu cá nhân" });
  await expect(consent).toBeVisible();
  await apiPhotos(request, s, [SLOT.longSpace1, SLOT.longSpace2]);
  // Học sinh quay lại web thì web tải lại hồ sơ: ngân hàng vừa đủ ảnh nhưng hộp Điều khoản còn mở.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(
    page.getByRole("list", { name: "Ngân hàng đã gửi", includeHidden: true }),
  ).toBeVisible();
  await expect(consent).toBeVisible();
  await expect(doneDialog(page)).toHaveCount(0);
  await consent.getByRole("button", { name: "Đồng ý" }).click();
  await expect(consent).toHaveCount(0);
  const done = doneDialog(page, "Hoàn thành cả 2 ngân hàng!");
  await expect(done).toBeVisible();
  await expect(done.getByText(DEFAULT_THANKS_TEXT)).toBeVisible();
});

test("F13 hộp Điều khoản: mất mạng lúc bấm Đồng ý thì câu lỗi hiện ở chân hộp, ngay trên nút Đồng ý", async ({
  page,
  request,
}) => {
  const s = await apiCreate(request, SCHOOL.photo, info("Đồng Ý Mất Mạng"));
  dbOp("consentOld", s.id);
  await onDevice(page, device(SCHOOL.photo, s));
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Điều khoản xử lý dữ liệu cá nhân" });
  await expect(dialog).toBeVisible();
  await page.route("**/api/customers/me/consent", (route) => route.abort());
  const accept = dialog.getByRole("button", { name: "Đồng ý" });
  await accept.click();
  const alert = dialog.getByRole("alert");
  await expect(alert).toBeVisible();
  await expectInsideScreen(page, alert);
  const [alertBox, buttonBox] = [await alert.boundingBox(), await accept.boundingBox()];
  expect(alertBox!.y + alertBox!.height).toBeLessThanOrEqual(buttonBox!.y);
});
