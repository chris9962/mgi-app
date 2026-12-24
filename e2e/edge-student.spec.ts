import { closeDone, guideStep, tabPanel } from "./edge-student-support";
import { expect, test } from "@playwright/test";
import { BANK, NAME, SCHOOL, SLOT } from "../scripts/e2e-data-student";
import { MULTI_PROFILE } from "../src/lib/studentDevice";
import {
  LATER,
  NETWORK,
  PHONE,
  PHONE_ERROR,
  STUDENT,
  apiCreate,
  apiPhotos,
  apiPick,
  dbOp,
  device,
  expectInsideScreen,
  expectNoSideScroll,
  fillInfo,
  fromDevice,
  info,
  onDevice,
  withEdgeData,
  watchDialogs,
} from "./edge-student-support";

test.use(PHONE);
withEdgeData();

const UNKNOWN = "e2e0a000-0000-4000-8000-0000000fffff";
const next = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: "Tiếp tục" });

test.describe("A. Mở link và chọn trường", () => {
  test("A1 máy mới mở link trường không có thì thấy Chưa có trường, URL về /", async ({ page }) => {
    await page.goto(`/t/${UNKNOWN}`);
    await expect(page.getByRole("heading", { level: 1, name: "Chưa có trường" })).toBeVisible();
    await expect(page).toHaveURL(`${STUDENT}/`);
  });

  test("A2 máy đã có trường, link id sai dạng thì giữ trường đang lưu", async ({ page }) => {
    await onDevice(page, device(SCHOOL.photo));
    await page.goto("/t/abc");
    await expect(page.getByRole("heading", { name: "Thông tin" })).toBeVisible();
    await expect(page.getByText(NAME.schoolPhoto)).toBeVisible();
    await expect(page).toHaveURL(`${STUDENT}/`);
  });

  test("A3, A5, B13 trường đã đóng và trường tên dài có ký tự đặc biệt: chữ nguyên văn, không alert, không cuộn ngang", async ({
    page,
  }) => {
    const dialogs = watchDialogs(page);
    await page.goto(`/t/${SCHOOL.closed}`);
    await expect(page.getByRole("heading", { name: "Trường đã đóng" })).toBeVisible();
    await expect(page.getByText(NAME.schoolClosed)).toBeVisible();

    await page.goto(`/t/${SCHOOL.long}`);
    await expect(page.getByRole("heading", { name: "Thông tin" })).toBeVisible();
    await expect(page.getByText(NAME.schoolLong, { exact: true })).toBeVisible();
    await expectNoSideScroll(page);
    await expectInsideScreen(page, page.getByRole("button", { name: "Tiếp tục" }));

    await dbOp("school", SCHOOL.long, "closed");
    try {
      await page.reload();
      await expect(page.getByRole("heading", { name: "Trường đã đóng" })).toBeVisible();
      await expect(page.getByText(NAME.schoolLong, { exact: true })).toBeVisible();
      await expectNoSideScroll(page);
    } finally {
      await dbOp("school", SCHOOL.long, "open");
    }
    expect(dialogs).toEqual([]);
  });

  test("A4, A5 máy có hồ sơ ở trường khác: QR trường mới mở B1 hồ sơ mới, hồ sơ cũ mở lại được từ họ tên ở đầu trang", async ({
    page,
    request,
  }) => {
    test.skip(!MULTI_PROFILE, "Nhiều hồ sơ trên một máy đang tắt");
    const dialogs = watchDialogs(page);
    const s = await apiCreate(request, SCHOOL.long, info("Nguyễn Văn Đổi"));
    await onDevice(page, device(SCHOOL.long, s));
    await page.goto(`/t/${SCHOOL.photo}`);
    await expect(page.getByRole("heading", { name: "Thông tin" })).toBeVisible();
    const bar = page.getByRole("button", { name: "Hồ sơ mới" });
    await expect(bar).toContainText(NAME.schoolPhoto);
    await expectNoSideScroll(page);

    await bar.click();
    await page
      .getByRole("dialog", { name: "Hồ sơ trên máy này" })
      .getByRole("button", { name: "Nguyễn Văn Đổi" })
      .click();
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
    await expect(page.locator("header button[aria-haspopup=dialog]")).toContainText(
      `10A1 - ${NAME.schoolLong}`,
    );
    await expectNoSideScroll(page);
    expect((await s.me()).customer.status).toBe("new");
    expect(dialogs).toEqual([]);
  });

  test("A4, A5 tắt nhiều hồ sơ, máy có hồ sơ ở trường khác: QR trường mới mở hồ sơ đang có, họ tên ở đầu trang không mở hộp hồ sơ", async ({
    page,
    request,
  }) => {
    test.skip(MULTI_PROFILE, "Nhiều hồ sơ trên một máy đang bật");
    const s = await apiCreate(request, SCHOOL.long, info("Nguyễn Văn Giữ"));
    await onDevice(page, device(SCHOOL.long, s));
    await page.goto(`/t/${SCHOOL.photo}`);
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
    await expect(page.locator("header")).toContainText("Nguyễn Văn Giữ");
    await expect(page.locator("header")).toContainText(`10A1 - ${NAME.schoolLong}`);
    await expect(page.locator("header [aria-haspopup=dialog]")).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
  });

  test("A6 máy giữ token theo khoá cũ của hồ sơ không còn: bỏ token, hiện B1 của trường đang lưu", async ({
    page,
  }) => {
    await onDevice(page, {
      "mgi.schoolId": SCHOOL.photo,
      "mgi.customerId": UNKNOWN,
      "mgi.token": "A".repeat(43),
    });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Thông tin" })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("mgi.token"))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem("mgi.profiles"))).toBe("[]");
  });

  test("A7 máy giữ id trường hỏng thì thấy Chưa có trường", async ({ page }) => {
    await onDevice(page, { "mgi.schoolId": "khong-phai-uuid" });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Chưa có trường" })).toBeVisible();
  });

  test("A8 máy chủ trả 502 lúc mở web: báo thử lại sau ít phút, không bảo kiểm tra mạng, không ghi Không lưu được; Thử lại vào đúng bước", async ({
    page,
    request,
  }) => {
    const s = await apiCreate(request, SCHOOL.photo, info("Trần Thị Năm Lẻ Hai"));
    await onDevice(page, device(SCHOOL.photo, s));
    await page.route("**/api/customers/me", (r) =>
      r.fulfill({
        status: 502,
        contentType: "text/html",
        body: "<html><body>502 Bad Gateway</body></html>",
      }),
    );
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Không tải được" })).toBeVisible();
    await expect(page.getByText(LATER, { exact: true })).toBeVisible();
    await expect(page.getByText(NETWORK)).toHaveCount(0);
    await expect(page.getByText(/Không lưu được/)).toHaveCount(0);
    await page.unroute("**/api/customers/me");
    await page.getByRole("button", { name: "Thử lại" }).click();
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
  });

  test("A9 mất mạng lúc mở web: báo không kết nối được, Thử lại khi có mạng", async ({ page }) => {
    await onDevice(page, device(SCHOOL.photo));
    await page.route("**/api/schools/**", (r) => r.abort("internetdisconnected"));
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Không tải được" })).toBeVisible();
    await expect(page.getByText(NETWORK)).toBeVisible();
    await page.unroute("**/api/schools/**");
    await page.getByRole("button", { name: "Thử lại" }).click();
    await expect(page.getByRole("heading", { name: "Thông tin" })).toBeVisible();
  });

  test("A19 bấm Thử lại khi mạng vẫn lỗi: nút ghi Đang thử lại và không gửi thêm request trong lúc chờ, lỗi thì về Thử lại, tiêu điểm giữ ở nút", async ({
    page,
  }) => {
    await onDevice(page, device(SCHOOL.photo));
    let calls = 0;
    let gate = Promise.resolve();
    await page.route("**/api/schools/**", async (route) => {
      calls += 1;
      await gate;
      await route.abort("internetdisconnected");
    });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Không tải được" })).toBeVisible();
    let release = () => {};
    gate = new Promise<void>((resolve) => (release = resolve));
    await page.getByRole("button", { name: "Thử lại" }).click();
    const busy = page.getByRole("button", { name: "Đang thử lại" });
    await expect(busy).toHaveAttribute("aria-disabled", "true");
    await busy.click({ force: true });
    expect(calls).toBe(2);
    release();
    const retry = page.getByRole("button", { name: "Thử lại", exact: true });
    await expect(retry).toBeVisible();
    await expect(retry).not.toHaveAttribute("aria-disabled");
    await expect(retry).toBeFocused();
    await expect(page.getByText(NETWORK)).toBeVisible();
    expect(calls).toBe(2);
  });

  test("A17 mất mạng lần đầu mở link trường: Thử lại vào B1 của trường đó; máy có hồ sơ trường khác thì Thử lại vào B1 hồ sơ mới, tắt nhiều hồ sơ thì vào hồ sơ đang có", async ({
    page,
    request,
  }) => {
    let calls = 0;
    await page.route("**/api/schools/**", (r) =>
      calls++ === 0 ? r.abort("internetdisconnected") : r.continue(),
    );
    await page.goto(`/t/${SCHOOL.photo}`);
    await expect(page.getByRole("heading", { level: 1, name: "Không tải được" })).toBeVisible();
    await page.getByRole("button", { name: "Thử lại" }).click();
    await expect(page.getByRole("heading", { name: "Thông tin" })).toBeVisible();
    await expect(page.getByText(NAME.schoolPhoto)).toBeVisible();

    const s = await apiCreate(request, SCHOOL.long, info("Mở Link Lúc Mất Mạng"));
    await onDevice(page, device(SCHOOL.long, s));
    calls = 0;
    await page.goto(`/t/${SCHOOL.photo}`);
    await expect(page.getByRole("heading", { level: 1, name: "Không tải được" })).toBeVisible();
    await page.getByRole("button", { name: "Thử lại" }).click();
    if (MULTI_PROFILE) {
      await expect(page.getByRole("heading", { name: "Thông tin" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Hồ sơ mới" })).toContainText(NAME.schoolPhoto);
    } else {
      await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
      await expect(page.locator("header")).toContainText("Mở Link Lúc Mất Mạng");
    }
  });

  test("A10 đường dẫn lạ ở tên miền học sinh trả 404, không 500", async ({ page, request }) => {
    for (const path of [`/t/${SCHOOL.photo}/thua`, "/abc", "/admin", "/student", "/t/"]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
    }
    for (const path of ["/api/admin/users", "/api/khong-co", `/api/schools/${SCHOOL.photo}/thua`]) {
      expect((await request.get(`${STUDENT}${path}`)).status(), path).toBe(404);
    }
  });

  test("A11 đang ở B2 bấm Quay lại của trình duyệt rồi Tới: web hiện lại B2", async ({ page }) => {
    await page.goto("about:blank");
    await page.goto(`${STUDENT}/t/${SCHOOL.photo}`);
    await fillInfo(page, info("Lê Văn Quay Lại"));
    await next(page).click();
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL("about:blank");
    await page.goForward();
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
  });

  test("A12 tải lại trang: B1 gõ dở thì trống, B2 chưa chọn, B3 giữ ảnh đã nộp", async ({
    page,
  }) => {
    await onDevice(page, device(SCHOOL.photo));
    await page.goto("/");
    await page.getByLabel("Họ và tên", { exact: true }).fill("Đang Gõ Dở");
    await page.reload();
    await expect(page.getByLabel("Họ và tên", { exact: true })).toHaveValue("");
    await expect(page.getByText(NAME.schoolPhoto)).toBeVisible();

    await fillInfo(page, info("Phạm Tải Lại"));
    await next(page).click();
    await page.getByRole("button", { name: NAME.p1 }).click();
    await expect(page.getByText("Đã chọn 1.")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Đã chọn 0.")).toBeVisible();

    await page.getByRole("button", { name: NAME.p1 }).click();
    await page.getByRole("button", { name: NAME.p3 }).click();
    await next(page).click();
    const panel = tabPanel(page);
    await guideStep(panel, "Gửi ảnh chụp màn hình");
    await panel.getByLabel("Ảnh màn hình chính: chọn ảnh").setInputFiles("public/brand/photo.jpg");
    await expect(panel.getByLabel("Ảnh màn hình chính: chọn lại")).toBeAttached({
      timeout: 30_000,
    });
    await page.reload();
    await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
    await expect(tabPanel(page).getByLabel("Ảnh màn hình chính: chọn lại")).toBeAttached();
  });

  test("A13 hai tab ở B3: tab kia nộp đủ ảnh, tab này nộp lại ảnh cuối thì sang màn kết quả, hộp chúc mừng mở", async ({
    page,
    request,
  }) => {
    const who = info("Hai Tab Gửi");
    const s = await apiCreate(request, SCHOOL.photo, who);
    await apiPick(request, s, [BANK.p1, BANK.p3]);
    await apiPhotos(request, s, [SLOT.p3]);
    await onDevice(page, device(SCHOOL.photo, s));
    await page.goto("/");
    await expect(page.getByRole("tab", { name: new RegExp(NAME.p3) })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await apiPhotos(request, s, [SLOT.p1Main, SLOT.p1Transfer]);
    const panel = tabPanel(page);
    await guideStep(panel, "Gửi ảnh chụp màn hình");
    await panel.getByLabel("Ảnh màn hình chính: chọn ảnh").setInputFiles("public/brand/photo.jpg");
    await closeDone(page, `Hoàn thành ${NAME.p3}!`);
    await expect(
      page.getByRole("heading", { name: `${who.fullName} - ${who.className}` }),
    ).toBeVisible();
    await expect(page.getByText("Chờ kiểm tra")).toHaveCount(2);
  });

  test("A14 máy không có camera: hộp thoại Quét mã QR báo không mở được camera, Đóng thì hết hộp thoại", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Quét mã QR" }).click();
    const dialog = page.getByRole("dialog", { name: "Quét mã QR" });
    await expect(dialog.getByRole("alert")).toHaveText(
      "Không mở được camera. Quét mã QR bằng camera của điện thoại.",
    );
    await dialog.getByRole("button", { name: "Đóng" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Chưa có trường" })).toBeVisible();
  });
});

test.describe("A. Trình duyệt trong app Zalo mở link đăng nhập", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Zalo iOS/650 ZaloTheme/light ZaloLanguage/vn",
  });
  const LINK = "/r/E2E-ZALO-LINK";
  const heading = "Mở bằng Chrome hoặc Safari";

  test("A20 trình duyệt chặn clipboard: bấm Sao chép link báo Không sao chép được, nút không đổi chữ, ô link chọn sẵn cả link", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      Object.defineProperty(Navigator.prototype, "clipboard", { get: () => undefined }),
    );
    await page.goto(LINK);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByText("Không sao chép được")).toHaveCount(0);
    await page.getByRole("button", { name: "Sao chép link" }).click();
    await expect(page.getByText("Không sao chép được")).toBeVisible();
    await expect(page.getByRole("button", { name: "Sao chép link" })).toBeVisible();
    const input = page.getByRole("textbox", { name: "Link của trang" });
    await expect(input).toBeFocused();
    const selected = await input.evaluate((el) => {
      const i = el as HTMLInputElement;
      return i.value.slice(i.selectionStart ?? 0, i.selectionEnd ?? 0);
    });
    expect(selected).toBe(`${STUDENT}${LINK}`);
  });

  test("A21 trình duyệt cho ghi clipboard: nút đổi thành Đã sao chép, clipboard có đúng link, không báo lỗi", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: STUDENT });
    await page.goto(LINK);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await page.getByRole("button", { name: "Sao chép link" }).click();
    await expect(page.getByRole("button", { name: "Đã sao chép" })).toBeVisible();
    await expect(page.getByText("Không sao chép được")).toHaveCount(0);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${STUDENT}${LINK}`);
  });

  test("A22 link QR của trường mở trong Zalo: hiện màn mở bằng trình duyệt, không có ô khai thông tin", async ({
    page,
  }) => {
    await page.goto(`/t/${SCHOOL.long}`);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Link của trang" })).toHaveValue(
      `${STUDENT}/t/${SCHOOL.long}`,
    );
    await expect(page.getByRole("button", { name: "Tiếp tục" })).toHaveCount(0);
  });
});

test.describe("A. Trình duyệt trong app Messenger", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.107 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/489.0.0.36.109;]",
  });

  test("A23 link QR của trường mở trong Messenger: hiện màn mở bằng trình duyệt", async ({
    page,
  }) => {
    await page.goto(`/t/${SCHOOL.long}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Mở bằng Chrome hoặc Safari" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Tiếp tục" })).toHaveCount(0);
  });
});

test.describe("B. B1 khai thông tin", () => {
  test.beforeEach(async ({ page }) => {
    await onDevice(page, device(SCHOOL.photo));
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Thông tin" })).toBeVisible();
  });

  test("B1, B2 bỏ trống hoặc chỉ khoảng trắng: lỗi hiện dưới đúng ô khi rời ô; bấm Tiếp tục thì mọi ô thiếu báo lỗi, con trỏ về ô Họ và tên, không gửi lên máy chủ", async ({
    page,
  }) => {
    let posts = 0;
    page.on("request", (r) => {
      if (r.method() === "POST" && new URL(r.url()).pathname === "/api/customers") posts += 1;
    });
    const fields = [
      ["Họ và tên", "Nhập họ và tên"],
      ["SĐT", PHONE_ERROR],
    ];
    for (const [label, error] of fields) {
      const box = page.getByLabel(label, { exact: true });
      await box.fill("   ");
      await box.blur();
      await expect(box).toHaveAccessibleDescription(error);
    }
    const dob = page.getByLabel("Ngày sinh", { exact: true });
    const consent = page.getByRole("checkbox", { name: "Đồng ý" });
    await expect(dob).toHaveAccessibleDescription("");
    await expect(next(page)).toBeEnabled();
    await next(page).click();
    await expect(page.getByLabel("Họ và tên", { exact: true })).toBeFocused();
    await expect(dob).toHaveAccessibleDescription("Nhập ngày sinh");
    await expect(consent).toHaveAccessibleDescription(
      /Chưa đồng ý điều khoản xử lý dữ liệu cá nhân\.$/,
    );
    await expect(consent).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("heading", { name: "Thông tin" })).toBeVisible();
    expect(posts).toBe(0);

    await consent.check();
    await expect(consent).not.toHaveAccessibleDescription(/Chưa đồng ý/);
  });

  test("B15 ô bắt buộc có dấu * và aria-required, không có ô Đơn vị, không có dòng chú thích dấu *; dưới 18 tuổi thì SĐT phụ huynh có dấu *", async ({
    page,
  }) => {
    const stars = page.getByRole("main").locator('[aria-hidden="true"]', { hasText: "*" });
    for (const label of ["Họ và tên", "Ngày sinh", "SĐT"])
      await expect(page.getByLabel(label, { exact: true }), label).toHaveAttribute(
        "aria-required",
        "true",
      );
    await expect(page.getByRole("checkbox", { name: "Đồng ý" })).toHaveAttribute(
      "aria-required",
      "true",
    );
    await expect(page.getByLabel("Đơn vị: Ấp | lớp", { exact: true })).toHaveCount(0);
    await expect(stars).toHaveCount(4);
    await expect(page.getByRole("main")).not.toContainText("là bắt buộc");

    await page
      .getByLabel("Ngày sinh", { exact: true })
      .fill(`20/05/${new Date().getFullYear() - 16}`);
    await expect(page.getByLabel("SĐT phụ huynh", { exact: true })).toHaveAttribute(
      "aria-required",
      "true",
    );
    await expect(stars).toHaveCount(5);
  });

  test("B3 họ tên đúng 100 ký tự thì qua, 101 ký tự báo Tối đa 100 ký tự", async ({ page }) => {
    const name100 = `Nguyễn ${"A".repeat(93)}`;
    expect(name100.length).toBe(100);
    await fillInfo(page, info(name100));
    const box = page.getByLabel("Họ và tên", { exact: true });
    await box.blur();
    await expect(box).toHaveAccessibleDescription("");
    await box.fill(`${name100}B`);
    await box.blur();
    await expect(box).toHaveAccessibleDescription("Tối đa 100 ký tự");
    await next(page).click();
    await expect(box).toBeFocused();
    await expect(page.getByRole("heading", { name: "Thông tin" })).toBeVisible();
  });

  test("B16 bước 1 mở theo trường không có ô Đơn vị: hồ sơ có Đơn vị trống, đầu màn không có dấu gạch thừa", async ({
    page,
  }) => {
    await fillInfo(page, info("Lý Không Ghi Lớp"));
    await expect(page.getByLabel("Đơn vị: Ấp | lớp")).toHaveCount(0);
    await next(page).click();
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
    const head = page.locator("header");
    await expect(head).toContainText(NAME.schoolPhoto);
    await expect(head).not.toContainText(`- ${NAME.schoolPhoto}`);
    expect((await (await fromDevice(page)).me()).customer.className).toBe("");
  });

  test("B17 quay lại sửa bước 1: hồ sơ không có Đơn vị thì không có ô Đơn vị, hồ sơ có Đơn vị thì ô hiện Đơn vị đã lưu", async ({
    page,
    request,
  }) => {
    await fillInfo(page, info("Tô Sửa Bước Một"));
    await next(page).click();
    await page.getByRole("button", { name: "Thông tin, đã xong" }).click();
    await expect(page.getByLabel("Họ và tên", { exact: true })).toHaveValue("Tô Sửa Bước Một");
    await expect(page.getByLabel("Đơn vị: Ấp | lớp")).toHaveCount(0);

    const s = await apiCreate(request, SCHOOL.photo, info("Tô Có Đơn Vị"));
    await onDevice(page, device(SCHOOL.photo, s));
    await page.goto("/");
    await page.getByRole("button", { name: "Thông tin, đã xong" }).click();
    await expect(page.getByLabel("Đơn vị: Ấp | lớp")).toHaveValue("10A1");
  });

  test("B7, B8 SĐT sai dạng, SĐT có dấu chấm", async ({ page }) => {
    await fillInfo(page, info("Võ Thị Số Điện Thoại"));

    const phone = page.getByLabel("SĐT", { exact: true });
    for (const bad of [
      "091234567",
      "09123456789",
      "1912345678",
      "+84912345678",
      "0912-345-678",
      "abcdefghij",
    ]) {
      await phone.fill(bad);
      await phone.blur();
      await expect(phone, bad).toHaveAccessibleDescription(PHONE_ERROR);
    }
    await phone.fill("0912.345.678");
    await expect(phone).not.toHaveAccessibleDescription(PHONE_ERROR);
  });

  test("B10 Enter gửi form; Enter hai lần liền và bấm đúp chỉ tạo một hồ sơ", async ({ page }) => {
    let posts = 0;
    page.on("request", (r) => {
      if (r.method() === "POST" && new URL(r.url()).pathname === "/api/customers") posts += 1;
    });
    await fillInfo(page, info("Đỗ Bấm Hai Lần"));
    await page.getByLabel("SĐT", { exact: true }).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
    expect(posts).toBe(1);

    // Máy mới mở B1 của cùng trường: không đi qua hộp hồ sơ, test chạy được cả khi tắt nhiều hồ sơ.
    await page.evaluate(() => {
      localStorage.removeItem("mgi.profiles");
      sessionStorage.removeItem("mgi.tab");
    });
    await page.context().clearCookies();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Thông tin" })).toBeVisible();
    await fillInfo(page, info("Đỗ Bấm Đúp"));
    await next(page).dblclick();
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
    expect(posts).toBe(2);
  });

  test("B11 mất mạng lúc bấm Tiếp tục: báo lỗi mạng, nút bật lại, gửi lại được", async ({
    page,
  }) => {
    await fillInfo(page, info("Hồ Mất Mạng"));
    await page.route("**/api/customers", (r) => r.abort("internetdisconnected"));
    await next(page).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(NETWORK);
    await expect(next(page)).toBeEnabled();
    await page.unroute("**/api/customers");
    await next(page).click();
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
  });

  test("B12 trường đóng sau khi mở form: bấm Tiếp tục báo Trường đã đóng., không tạo hồ sơ", async ({
    page,
  }) => {
    await onDevice(page, device(SCHOOL.closing));
    await page.goto("/");
    await expect(page.getByText(NAME.schoolClosing)).toBeVisible();
    await fillInfo(page, info("Trường Vừa Đóng"));
    await dbOp("school", SCHOOL.closing, "closed");
    try {
      await next(page).click();
      await expect(page.getByRole("main").getByRole("alert")).toHaveText("Trường đã đóng.");
      expect(await page.evaluate(() => localStorage.getItem("mgi.profiles"))).toBe("[]");
    } finally {
      await dbOp("school", SCHOOL.closing, "open");
    }
  });

  test("B4, B5 họ tên có khoảng trắng thừa và ký tự đặc biệt: màn kết quả hiện nguyên văn đã gọn, không có hộp alert", async ({
    page,
    request,
  }) => {
    const dialogs = watchDialogs(page);
    const raw = `  <img src=x onerror=alert(1)>   '"\\%_  😀 '; DROP TABLE customers;--  `;
    const name = raw.trim().replace(/\s+/g, " ");
    await fillInfo(page, info(raw));
    await next(page).click();
    await page.getByRole("button", { name: NAME.p1 }).click();
    await page.getByRole("button", { name: NAME.p3 }).click();
    await next(page).click();
    await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
    const s = await fromDevice(page);
    await apiPhotos(request, s);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    expect(dialogs).toEqual([]);
    expect(await page.locator("img[src='x']").count()).toBe(0);
  });

  test("B14 trường chưa có ngân hàng: gửi xong thấy hết lượt", async ({ page }) => {
    await onDevice(page, device(SCHOOL.empty));
    await page.goto("/");
    await expect(page.getByText(NAME.schoolEmpty)).toBeVisible();
    await fillInfo(page, info("Không Ngân Hàng"));
    await next(page).click();
    await expect(
      page.getByRole("heading", { name: "Ngân hàng đã hết lượt trong tháng này" }),
    ).toBeVisible();
  });
});
