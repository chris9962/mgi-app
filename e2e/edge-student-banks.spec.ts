import { closeDone, doneDialog, guideStep, tabPanel } from "./edge-student-support";
import { expect, test, type Page } from "@playwright/test";
import { BANK, CODE, LONG_CODE, NAME, SCHOOL, SLOT } from "../scripts/e2e-data-student";
import {
  NETWORK,
  PHONE,
  PHOTO,
  STUDENT,
  apiCreate,
  apiPhotos,
  apiPick,
  dbOp,
  device,
  expectBoxSize,
  expectInsideBox,
  expectInsideScreen,
  expectNoSideScroll,
  info,
  onDevice,
  withEdgeData,
  watchDialogs,
  type ApiStudent,
} from "./edge-student-support";

test.use(PHONE);
withEdgeData();

const next = (page: Page) => page.getByRole("button", { name: "Tiếp tục" });
const alertIn = (page: Page) => page.getByRole("main").getByRole("alert");
// Hộp chúc mừng mở thì Radix ẩn thanh tab khỏi cây trợ năng; tab không bao giờ bị ẩn bằng thuộc tính hidden.
const tab = (page: Page, name: string) =>
  page.getByRole("tab", {
    name: new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    includeHidden: true,
  });

async function openAt(page: Page, schoolId: string, s: ApiStudent) {
  await onDevice(page, device(schoolId, s));
  await page.goto("/");
}

async function uploadIn(page: Page, slot: string) {
  const panel = tabPanel(page);
  await guideStep(panel, "Gửi ảnh chụp màn hình");
  await panel.getByLabel(`${slot}: chọn ảnh`).setInputFiles(PHOTO);
  await expect(panel.getByLabel(`${slot}: chọn lại`)).toBeAttached({ timeout: 30_000 });
}

// Ảnh cuối lưu xong là ngân hàng Chờ kiểm tra: khung không còn nút chọn lại nên chờ hộp chúc mừng.
async function finishIn(page: Page, slot: string) {
  const panel = tabPanel(page);
  await guideStep(panel, "Gửi ảnh chụp màn hình");
  await panel.getByLabel(`${slot}: chọn ảnh`).setInputFiles(PHOTO);
  await expect(doneDialog(page)).toBeVisible({ timeout: 30_000 });
}

test.describe("C. B2 chọn ngân hàng", () => {
  test("C1 chọn được cả 3 ngân hàng, bỏ chọn một thì còn 2; chưa chọn thì nút Tiếp tục khoá", async ({
    page,
    request,
  }) => {
    await openAt(
      page,
      SCHOOL.photo,
      await apiCreate(request, SCHOOL.photo, info("Chọn Ba Ngân Hàng")),
    );
    await expect(next(page)).toBeDisabled();
    await page.getByRole("button", { name: NAME.p1 }).click();
    await page.getByRole("button", { name: NAME.p3 }).click();
    await page.getByRole("button", { name: NAME.p4 }).click();
    await expect(page.getByText("Đã chọn 3.")).toBeVisible();
    await expect(next(page)).toBeEnabled();
    await page.getByRole("button", { name: NAME.p1 }).click();
    await expect(page.getByRole("button", { name: NAME.p1 })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.getByText("Đã chọn 2.")).toBeVisible();
  });

  test("C2, C5 còn 1 ngân hàng thì chọn sẵn; lượt được trả lại cũng không bắt chọn thêm, bấm Tiếp tục vào B3 với ngân hàng đó", async ({
    page,
    request,
  }) => {
    dbOp("reset", SCHOOL.quota);
    const other = await apiCreate(request, SCHOOL.quota, info("Lấy Lượt Cuối"));
    await apiPick(request, other, [BANK.q1, BANK.q2]);
    const me = await apiCreate(request, SCHOOL.quota, info("Còn Một Ngân Hàng"));
    await openAt(page, SCHOOL.quota, me);
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng", exact: true })).toBeVisible();
    await expect(page.getByText("Chỉ còn 1 ngân hàng chưa có tài khoản.")).toBeVisible();
    await expect(page.getByText(NAME.q2)).toBeVisible();
    await expect(page.getByText(NAME.q1)).toHaveCount(0);

    expect(
      (await request.delete(`${STUDENT}/api/customers/me/banks`, { headers: other.auth })).status(),
    ).toBe(204);
    // Chọn 1 ngân hàng đã hợp lệ (chốt 2026-11-17): lượt trả lại không làm web bắt chọn lại.
    await next(page).click();
    await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
    await expect(page.getByRole("tab")).toHaveCount(1);
    await expect(alertIn(page)).toHaveCount(0);
  });

  test("C4 đang xem 2 ngân hàng thì học sinh khác lấy lượt cuối: báo vừa hết lượt, danh sách còn 1 chọn sẵn", async ({
    page,
    request,
  }) => {
    dbOp("reset", SCHOOL.quota);
    const me = await apiCreate(request, SCHOOL.quota, info("Chậm Một Bước"));
    await openAt(page, SCHOOL.quota, me);
    await page.getByRole("button", { name: NAME.q1 }).click();
    await page.getByRole("button", { name: NAME.q2 }).click();
    await apiPick(request, await apiCreate(request, SCHOOL.quota, info("Nhanh Một Bước")), [
      BANK.q1,
      BANK.q2,
    ]);
    await next(page).click();
    await expect(alertIn(page)).toHaveText("Ngân hàng vừa hết lượt. Chọn lại.");
    await expect(page.getByText("Chỉ còn 1 ngân hàng chưa có tài khoản.")).toBeVisible();
    await next(page).click();
    await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
    await expect(page.getByRole("tab")).toHaveCount(1);
  });

  test("C3 hết lượt cả hai ngân hàng thì thấy Ngân hàng đã hết lượt trong tháng này", async ({
    page,
    request,
  }) => {
    dbOp("reset", SCHOOL.quota);
    dbOp("quota", CODE.q2, "1");
    await apiPick(request, await apiCreate(request, SCHOOL.quota, info("Lấy Hết Lượt")), [
      BANK.q1,
      BANK.q2,
    ]);
    await openAt(page, SCHOOL.quota, await apiCreate(request, SCHOOL.quota, info("Tới Sau Cùng")));
    await expect(
      page.getByRole("heading", { name: "Ngân hàng đã hết lượt trong tháng này" }),
    ).toBeVisible();
    dbOp("reset", SCHOOL.quota);
  });

  test("C6 tên ngân hàng dài có và không có dấu cách: nút và dấu tích nằm trong màn hình, không cuộn ngang", async ({
    page,
    request,
  }) => {
    await openAt(
      page,
      SCHOOL.long,
      await apiCreate(request, SCHOOL.long, info("Tên Ngân Hàng Dài")),
    );
    // Mỗi thẻ có thêm nút Thông tin (nhỏ, góc dưới phải): chỉ đếm nút chọn mang tên ngân hàng.
    const buttons = page
      .getByRole("main")
      .getByRole("listitem")
      .getByRole("button", { name: /ZZE2E/ });
    await expect(buttons).toHaveCount(2);
    await buttons.nth(0).click();
    await buttons.nth(1).click();
    await expect(page.getByText("Đã chọn 2.")).toBeVisible();
    await expectNoSideScroll(page);
    await expectInsideScreen(page, buttons);
    await expectInsideBox(buttons, ":scope > span[aria-hidden], :scope > img");
    // Dấu tích của lưới 2 cột đè lên góc ô theo thiết kế: chỉ đòi nằm trong màn hình và không bị bóp.
    const marks = buttons.locator(":scope > span.anim-pop");
    await expect(marks).toHaveCount(2);
    await expectInsideScreen(page, marks);
    // anim-pop phóng dấu tích từ nhỏ lên: đo sau khi chuyển động xong.
    await page.waitForTimeout(600);
    await expectBoxSize(marks, 24, 24);
  });

  test("C7 bấm đúp Tiếp tục: giữ chỗ một lần, vào B3, không có câu lỗi", async ({
    page,
    request,
  }) => {
    await openAt(page, SCHOOL.photo, await apiCreate(request, SCHOOL.photo, info("Bấm Đúp Chọn")));
    let posts = 0;
    page.on("request", (r) => {
      if (r.method() === "POST" && new URL(r.url()).pathname === "/api/customers/me/banks")
        posts += 1;
    });
    await page.getByRole("button", { name: NAME.p1 }).click();
    await page.getByRole("button", { name: NAME.p3 }).click();
    await next(page).dblclick();
    await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
    await expect(alertIn(page)).toHaveCount(0);
    expect(posts).toBe(1);
  });

  test("C8 trường đóng lúc học sinh ở B2: bấm Tiếp tục thì thấy Trường đã đóng, không giữ chỗ", async ({
    page,
    request,
  }) => {
    const s = await apiCreate(request, SCHOOL.closing, info("Đóng Lúc Chọn Ngân Hàng"));
    await openAt(page, SCHOOL.closing, s);
    await page.getByRole("button", { name: NAME.p1 }).click();
    await page.getByRole("button", { name: NAME.p3 }).click();
    dbOp("school", SCHOOL.closing, "closed");
    try {
      await next(page).click();
      await expect(page.getByRole("heading", { level: 1, name: "Trường đã đóng" })).toBeVisible();
      await expect(page.getByText(NAME.schoolClosing)).toBeVisible();
      expect((await s.me()).banks).toEqual([]);
    } finally {
      dbOp("school", SCHOOL.closing, "open");
    }
  });

  test("C9 hai tab ở B2: tab kia đã giữ chỗ, bấm Tiếp tục thì sang B3 với ngân hàng tab kia đã chọn", async ({
    page,
    request,
  }) => {
    const s = await apiCreate(request, SCHOOL.photo, info("Hai Tab Chọn Ngân Hàng"));
    await openAt(page, SCHOOL.photo, s);
    await page.getByRole("button", { name: NAME.p3 }).click();
    await page.getByRole("button", { name: NAME.p4 }).click();
    await apiPick(request, s, [BANK.p1, BANK.p3]);
    await next(page).click();
    await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
    await expect(page.getByRole("tab")).toHaveCount(2);
    await expect(tab(page, NAME.p1)).toBeVisible();
    await expect(tab(page, NAME.p3)).toBeVisible();
    expect((await s.me()).banks.map((b) => b.bankId)).toEqual([BANK.p1, BANK.p3]);
  });
});

test.describe("D. B3 mở tài khoản", () => {
  test("D1, D2, D3, D6, D7 chữ dài ở tab, bước hướng dẫn, mã, khung ảnh, ảnh mẫu: nguyên văn, không cuộn ngang, tab dính đầu màn", async ({
    page,
    request,
  }) => {
    const dialogs = watchDialogs(page);
    const s = await apiCreate(request, SCHOOL.long, info("Xem Chữ Dài"));
    await apiPick(request, s, [BANK.longSpace, BANK.longWord]);
    await openAt(page, SCHOOL.long, s);
    await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
    await expectNoSideScroll(page);
    const tabs = page.getByRole("tablist", { name: "Ngân hàng đã chọn" });
    await expectInsideScreen(page, tabs.getByRole("tab"));
    await expectInsideBox(tabs.getByRole("tab"), ":scope > span[aria-hidden]");

    const panel = tabPanel(page);
    await expect(panel.locator('[contenteditable="true"]')).toHaveCount(0);
    await guideStep(panel, "Sao chép mã giới thiệu");
    await expect(panel.getByText(LONG_CODE, { exact: true })).toBeVisible();
    await expectInsideScreen(
      page,
      panel.getByRole("button", { name: "Sao chép mã giới thiệu", exact: true }),
    );
    const open = panel.getByRole("link", { name: "Mở link QR" });
    expect(await open.evaluate((a: HTMLAnchorElement) => a.href)).toBe(
      "https://example.com/mo%20tai%20khoan?ref=HSB%20LONG",
    );
    await expect(open).toHaveAttribute("target", "_blank");
    await guideStep(panel, "Gửi ảnh chụp màn hình");
    await expect(panel.getByText(`1. ${NAME.slotLongSpace}`)).toBeVisible();
    await expect(panel.getByText(`2. ${NAME.slotLongWord}`)).toBeVisible();
    await expect(panel.getByText("Chưa có ảnh mẫu")).toHaveCount(1);
    await expectInsideScreen(page, panel.locator("label"));

    await panel.getByRole("button", { name: `Xem ảnh mẫu ${NAME.slotLongSpace}` }).click();
    const viewer = page.getByRole("dialog", { name: `Ảnh mẫu ${NAME.slotLongSpace}` });
    await expect(viewer.getByRole("img")).toBeVisible();
    await expect(viewer.getByText(`1. ${NAME.slotLongSpace}`)).toBeVisible();
    await expectInsideScreen(page, viewer.getByText(`1. ${NAME.slotLongSpace}`));
    await viewer.getByRole("button", { name: "Đóng" }).click();
    await expect(viewer).toHaveCount(0);

    await tab(page, NAME.bankLongWord).click();
    await expect(tab(page, NAME.bankLongWord)).toHaveAttribute("aria-selected", "true");
    await guideStep(panel, "Sao chép mã giới thiệu");
    await expect(panel.getByRole("link", { name: "Mở link QR" })).toHaveCount(0);
    await expect(page.locator(".ck-toolbar:visible")).toHaveCount(0);
    await expectNoSideScroll(page);

    await tab(page, NAME.bankLongSpace).click();
    // Từ 2026-12-08 màn chỉ hiện một bước: thu chiều cao màn để trang đủ dài mà cuộn.
    await page.setViewportSize({ width: page.viewportSize()!.width, height: 320 });
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight }));
    // Từ 2026-12-06 thanh tab dính ngay dưới thanh 3 bước, không dính ở mép trên màn hình.
    await expect
      .poll(() =>
        tabs.evaluate((el) =>
          Math.round(el.getBoundingClientRect().top - parseFloat(getComputedStyle(el).top)),
        ),
      )
      .toBe(0);
    expect(dialogs).toEqual([]);
  });

  test("D19 tab tên dài cạnh tab tên ngắn, hai tab tên dài: tab là thẻ 104 px không bị bóp, chọn được từng tab, không cuộn ngang", async ({
    page,
    request,
  }) => {
    const mixed = await apiCreate(request, SCHOOL.mixed, info("Tab Dài Tab Ngắn"));
    await apiPick(request, mixed, [BANK.longSpace, BANK.p3]);
    await openAt(page, SCHOOL.mixed, mixed);
    await expect(page.getByRole("tab")).toHaveCount(2);
    for (const box of await page
      .getByRole("tab")
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width)))
      expect(box, "bề ngang tab").toBeCloseTo(104, 0);
    // Từ 2026-12-08 màn không còn dòng tên ngân hàng dưới thanh tab: tên đầy đủ nằm trong tên của tab.
    for (const name of [NAME.bankLongSpace, NAME.p3]) {
      await tab(page, name).click();
      await expect(tab(page, name)).toHaveAttribute("aria-selected", "true");
    }
    await expectNoSideScroll(page);

    const twoLong = await apiCreate(request, SCHOOL.long, info("Hai Tab Dài"));
    await apiPick(request, twoLong, [BANK.longSpace, BANK.longWord]);
    await openAt(page, SCHOOL.long, twoLong);
    await expect(page.getByRole("tab")).toHaveCount(2);
    await tab(page, NAME.bankLongWord).click();
    await expect(tab(page, NAME.bankLongWord)).toHaveAttribute("aria-selected", "true");
    await expectNoSideScroll(page);
  });

  test("D4 Sao chép khi trình duyệt cho ghi clipboard: báo Đã sao chép qua vùng aria-live, clipboard có đúng mã, 2 giây sau về như cũ", async ({
    page,
    request,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: STUDENT });
    const s = await apiCreate(request, SCHOOL.long, info("Sao Chép Được"));
    await apiPick(request, s, [BANK.longSpace, BANK.longWord]);
    await openAt(page, SCHOOL.long, s);
    const panel = tabPanel(page);
    await guideStep(panel, "Sao chép mã giới thiệu");
    const copy = panel.getByRole("button", { name: "Sao chép mã giới thiệu", exact: true });
    const status = panel.locator('[aria-live="polite"]');
    await expect(status).toHaveText("");
    // Vùng báo rỗng không được thêm một hàng trống giữa hàng mã và nút Mở link QR: chỉ còn khoảng cách 12 px giữa hai hàng.
    // Từ 2026-12-07 nút Sao chép nằm cùng hàng với mã, mã dài xuống dòng nên đo từ đáy hàng mã.
    const codeRow = copy.locator("xpath=..");
    const gap = async () =>
      (await panel.getByRole("link", { name: "Mở link QR" }).boundingBox())!.y -
      ((await codeRow.boundingBox())!.y + (await codeRow.boundingBox())!.height);
    expect(await gap()).toBeLessThanOrEqual(12);
    await copy.click();
    await expect(status).toHaveText("Đã sao chép");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(LONG_CODE);
    await expect(status).toHaveText("", { timeout: 5_000 });
    await expect(copy).toBeVisible();
  });

  test("D5 Sao chép khi trình duyệt không có clipboard: không báo Đã sao chép, báo Không sao chép được, 2 giây sau về như cũ", async ({
    page,
    request,
  }) => {
    await page.addInitScript(() =>
      Object.defineProperty(Navigator.prototype, "clipboard", { get: () => undefined }),
    );
    const s = await apiCreate(request, SCHOOL.long, info("Không Sao Chép Được"));
    await apiPick(request, s, [BANK.longSpace, BANK.longWord]);
    await openAt(page, SCHOOL.long, s);
    const panel = tabPanel(page);
    await guideStep(panel, "Sao chép mã giới thiệu");
    const status = panel.locator('[aria-live="polite"]');
    await panel.getByRole("button", { name: "Sao chép mã giới thiệu", exact: true }).click();
    await expect(status).toHaveText("Không sao chép được");
    await expect(panel.getByText("Đã sao chép")).toHaveCount(0);
    await expect(status).toHaveText("", { timeout: 5_000 });
    // Như CopyValue của mgst-app: chép tay thì một cú bấm chọn hết mã, không chỉ một đoạn giữa hai dấu "-".
    expect(
      await panel
        .getByText(LONG_CODE, { exact: true })
        .evaluate((el) => getComputedStyle(el).userSelect),
    ).toBe("all");
  });

  test("D8 ngân hàng chưa cài hướng dẫn: vào màn không có hộp nào, tab chỉ có mã, ghi đủ ảnh; ngân hàng kia nộp ảnh cuối thì hộp chúc mừng mở, Làm tiếp về tab ngân hàng này", async ({
    page,
    request,
  }) => {
    const s = await apiCreate(request, SCHOOL.noGuide, info("Chưa Có Hướng Dẫn"));
    await apiPick(request, s, [BANK.p2, BANK.p3]);
    await openAt(page, SCHOOL.noGuide, s);
    await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await tab(page, NAME.p2).click();
    const panel = tabPanel(page);
    await guideStep(panel, "Sao chép mã giới thiệu");
    await expect(panel.getByText("HSB-P2-01")).toBeVisible();
    // Không có khung ảnh nên không có bước Gửi ảnh chụp màn hình.
    await expect(panel.locator('input[type="file"]')).toHaveCount(0);
    await expect(
      panel.getByRole("button", { name: /^Bước \d+: Gửi ảnh chụp màn hình/ }),
    ).toHaveCount(0);
    await expect(tab(page, NAME.p2)).toContainText("đủ ảnh");
    await tab(page, NAME.p3).click();
    await finishIn(page, "Ảnh màn hình chính");
    const done = doneDialog(page, `Hoàn thành ${NAME.p3}!`);
    await done.getByRole("button", { name: `Làm tiếp ${NAME.p2}` }).click();
    await expect(done).toHaveCount(0);
    await expect(tab(page, NAME.p3)).toContainText("đã gửi");
    await expect(tab(page, NAME.p2)).toHaveAttribute("aria-selected", "true");
  });

  test("D9 Quay lại khi chưa có ảnh thì về B2 không hỏi; đã có ảnh thì hỏi, Huỷ giữ nguyên ảnh", async ({
    page,
    request,
  }) => {
    const s = await apiCreate(request, SCHOOL.photo, info("Quay Lại Chọn"));
    await apiPick(request, s, [BANK.p1, BANK.p3]);
    await openAt(page, SCHOOL.photo, s);
    await page.getByRole("button", { name: "Quay lại chọn ngân hàng" }).click();
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: NAME.p1 }).click();
    await page.getByRole("button", { name: NAME.p3 }).click();
    await next(page).click();
    await uploadIn(page, "Ảnh màn hình chính");
    await page.getByRole("button", { name: "Quay lại chọn ngân hàng" }).click();
    const confirm = page.getByRole("dialog", { name: "Quay lại chọn ngân hàng" });
    await confirm.getByRole("button", { name: "Huỷ" }).click();
    await expect(confirm).toHaveCount(0);
    await expect(tabPanel(page).getByLabel("Ảnh màn hình chính: chọn lại")).toBeAttached();
    expect((await s.me()).banks[0].slots[0].photo).not.toBeNull();
  });

  test("D10 trường đóng lúc học sinh ở B3: nút Quay lại ẩn, vẫn nộp ảnh cuối được, ngân hàng Chờ kiểm tra", async ({
    page,
    request,
  }) => {
    const s = await apiCreate(request, SCHOOL.closing, info("Trường Đóng Ở B3"));
    await apiPick(request, s, [BANK.p1, BANK.p3]);
    await apiPhotos(request, s, [SLOT.p1Transfer, SLOT.p3]);
    await openAt(page, SCHOOL.closing, s);
    await expect(page.getByRole("button", { name: "Quay lại chọn ngân hàng" })).toBeVisible();
    dbOp("school", SCHOOL.closing, "closed");
    try {
      await page.reload();
      await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Quay lại chọn ngân hàng" })).toHaveCount(0);
      await finishIn(page, "Ảnh chuyển khoản");
      const first = doneDialog(page, `Hoàn thành ${NAME.p1}!`);
      await first.getByRole("button", { name: `Làm tiếp ${NAME.p3}` }).click();
      await expect(first).toHaveCount(0);
      await expect(tab(page, NAME.p3)).toHaveAttribute("aria-selected", "true");
      await finishIn(page, "Ảnh màn hình chính");
      // Trường đóng thì không mở thêm được: hộp cuối tổng kết, chỉ có nút Xem quà.
      const last = doneDialog(page, "Hoàn thành cả 2 ngân hàng!");
      await expect(last.getByRole("button", { name: "Để sau" })).toHaveCount(0);
      await last.getByRole("button", { name: "Xem quà" }).click();
      await expect(last).toHaveCount(0);
      await expect(page.getByText("Chờ kiểm tra")).toHaveCount(2);
    } finally {
      dbOp("school", SCHOOL.closing, "open");
    }
  });

  test("D14 trường vừa đóng mà web chưa tải lại: bấm Quay lại, có ảnh hay chưa, thì web tải lại, nút Quay lại ẩn", async ({
    page,
    request,
  }) => {
    const noPhoto = await apiCreate(request, SCHOOL.closing, info("Quay Lại Trường Đóng"));
    await apiPick(request, noPhoto, [BANK.p1, BANK.p3]);
    const withPhoto = await apiCreate(request, SCHOOL.closing, info("Quay Lại Có Ảnh Trường Đóng"));
    await apiPick(request, withPhoto, [BANK.p1, BANK.p3]);
    await apiPhotos(request, withPhoto, [SLOT.p1Transfer, SLOT.p3]);
    const back = page.getByRole("button", { name: "Quay lại chọn ngân hàng" });
    await openAt(page, SCHOOL.closing, noPhoto);
    await expect(back).toBeVisible();
    dbOp("school", SCHOOL.closing, "closed");
    try {
      await back.click();
      await expect(alertIn(page)).toHaveText("Trường đã đóng.");
      await expect(back).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
      // Nút vừa bấm biến mất: tiêu điểm không được rơi về body, người dùng bàn phím phải Tab lại từ đầu trang.
      await expect(alertIn(page)).toBeFocused();

      dbOp("school", SCHOOL.closing, "open");
      await openAt(page, SCHOOL.closing, withPhoto);
      await expect(back).toBeVisible();
      dbOp("school", SCHOOL.closing, "closed");
      await back.click();
      const confirm = page.getByRole("dialog", { name: "Quay lại chọn ngân hàng" });
      await confirm.getByRole("button", { name: "Quay lại", exact: true }).click();
      await expect(confirm).toHaveCount(0);
      await expect(alertIn(page)).toHaveText("Trường đã đóng.");
      await expect(back).toHaveCount(0);
      await expect(alertIn(page)).toBeFocused();
      await guideStep(tabPanel(page), "Gửi ảnh chụp màn hình");
      await expect(tabPanel(page).getByLabel("Ảnh màn hình chính: chọn lại")).toBeAttached();
    } finally {
      dbOp("school", SCHOOL.closing, "open");
    }
  });

  test("D20 bấm Quay lại trong hộp hỏi trên mạng chậm: Huỷ khoá, X và Esc không đóng hộp, xong thì về B2", async ({
    page,
    request,
  }) => {
    const s = await apiCreate(request, SCHOOL.photo, info("Huỷ Lúc Đang Quay Lại"));
    await apiPick(request, s, [BANK.p1, BANK.p3]);
    await apiPhotos(request, s, [SLOT.p1Transfer, SLOT.p3]);
    await openAt(page, SCHOOL.photo, s);
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/customers/me/banks", async (route) => {
      if (route.request().method() === "DELETE") await gate;
      await route.continue();
    });
    await page.getByRole("button", { name: "Quay lại chọn ngân hàng" }).click();
    const confirm = page.getByRole("dialog", { name: "Quay lại chọn ngân hàng" });
    const deleting = page.waitForRequest(
      (r) => r.method() === "DELETE" && new URL(r.url()).pathname === "/api/customers/me/banks",
    );
    await confirm.getByRole("button", { name: "Quay lại", exact: true }).click();
    await deleting;
    await expect(confirm.getByRole("button", { name: "Huỷ" })).toBeDisabled();
    await expect(confirm.getByRole("button", { name: "Đóng" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(confirm).toBeVisible();
    release();
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
    await expect(confirm).toHaveCount(0);
  });

  test("D21 hộp hỏi Quay lại báo mất mạng, Huỷ rồi mở lại: hộp không còn câu lỗi cũ", async ({
    page,
    request,
  }) => {
    const s = await apiCreate(request, SCHOOL.photo, info("Mở Lại Hộp Hỏi"));
    await apiPick(request, s, [BANK.p1, BANK.p3]);
    await apiPhotos(request, s, [SLOT.p1Transfer, SLOT.p3]);
    await openAt(page, SCHOOL.photo, s);
    await page.route("**/api/customers/me/banks", (route) =>
      route.request().method() === "DELETE"
        ? route.abort("internetdisconnected")
        : route.continue(),
    );
    const back = page.getByRole("button", { name: "Quay lại chọn ngân hàng" });
    const confirm = page.getByRole("dialog", { name: "Quay lại chọn ngân hàng" });
    await back.click();
    await confirm.getByRole("button", { name: "Quay lại", exact: true }).click();
    await expect(confirm.getByRole("alert")).toHaveText(NETWORK);
    await confirm.getByRole("button", { name: "Huỷ" }).click();
    await expect(confirm).toHaveCount(0);
    await page.unroute("**/api/customers/me/banks");
    await back.click();
    await expect(confirm).toBeVisible();
    await expect(confirm.getByRole("alert")).toHaveCount(0);
    await confirm.getByRole("button", { name: "Quay lại", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
  });

  test("D22 tab kia bấm Quay lại nên hồ sơ về B2: tab này nộp ảnh thì web tải lại sang B2, không báo Hồ sơ đã gửi kiểm tra", async ({
    page,
    request,
  }) => {
    const s = await apiCreate(request, SCHOOL.photo, info("Tab Kia Quay Lại"));
    await apiPick(request, s, [BANK.p1, BANK.p3]);
    await openAt(page, SCHOOL.photo, s);
    await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
    expect(
      (await request.delete(`${STUDENT}/api/customers/me/banks`, { headers: s.auth })).status(),
    ).toBe(204);
    await guideStep(tabPanel(page), "Gửi ảnh chụp màn hình");
    await tabPanel(page).getByLabel("Ảnh màn hình chính: chọn ảnh").setInputFiles(PHOTO);
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText("Hồ sơ đã gửi kiểm tra.")).toHaveCount(0);
    await expect(alertIn(page)).toHaveCount(0);
    expect((await s.me()).banks).toEqual([]);
  });

  test("D15 hai tab ở B3: tab kia nộp đủ ảnh mọi ngân hàng, bấm Quay lại thì sang màn kết quả, hộp chúc mừng mở", async ({
    page,
    request,
  }) => {
    const who = info("Hai Tab Quay Lại");
    const s = await apiCreate(request, SCHOOL.photo, who);
    await apiPick(request, s, [BANK.p1, BANK.p3]);
    await apiPhotos(request, s, [SLOT.p1Transfer, SLOT.p3]);
    await openAt(page, SCHOOL.photo, s);
    await expect(page.getByRole("button", { name: "Quay lại chọn ngân hàng" })).toBeVisible();
    await apiPhotos(request, s, [SLOT.p1Main]);
    await page.getByRole("button", { name: "Quay lại chọn ngân hàng" }).click();
    await page
      .getByRole("dialog", { name: "Quay lại chọn ngân hàng" })
      .getByRole("button", { name: "Quay lại", exact: true })
      .click();
    await closeDone(page);
    await expect(
      page.getByRole("heading", { name: `${who.fullName} - ${who.className}` }),
    ).toBeVisible();
    await expect(page.getByText("Chờ kiểm tra")).toHaveCount(2);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("D16 bấm đúp Quay lại khi chưa có ảnh trên mạng chậm: nút khoá, chỉ một request, về B2", async ({
    page,
    request,
  }) => {
    const s = await apiCreate(request, SCHOOL.photo, info("Quay Lại Bấm Đúp"));
    await apiPick(request, s, [BANK.p1, BANK.p3]);
    await openAt(page, SCHOOL.photo, s);
    let deletes = 0;
    page.on("request", (r) => {
      if (r.method() === "DELETE" && new URL(r.url()).pathname === "/api/customers/me/banks")
        deletes += 1;
    });
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/customers/me/banks", async (route) => {
      if (route.request().method() === "DELETE") await gate;
      await route.continue();
    });
    const back = page.getByRole("button", { name: "Quay lại chọn ngân hàng" });
    await back.dblclick();
    await expect(back).toBeDisabled();
    release();
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
    await expect(alertIn(page)).toHaveCount(0);
    expect(deletes).toBe(1);
  });

  test("D17 trang ẩn rồi hiện lại lúc đang nộp ảnh: kết quả tải lại cũ về muộn không xoá ảnh vừa nộp", async ({
    page,
    request,
  }) => {
    const s = await apiCreate(request, SCHOOL.photo, info("Chụp Bằng Camera Android"));
    await apiPick(request, s, [BANK.p1, BANK.p3]);
    await openAt(page, SCHOOL.photo, s);
    await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let markFetched = () => {};
    const fetched = new Promise<void>((resolve) => (markFetched = resolve));
    let first = true;
    // Lần tải lại đầu lấy hồ sơ lúc chưa có ảnh rồi giữ lại, trả về sau lần tải lại của ảnh vừa nộp.
    await page.route("**/api/customers/me", async (route) => {
      if (!first) return route.continue();
      first = false;
      const old = await route.fetch();
      markFetched();
      await gate;
      await route.fulfill({ response: old });
    });
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await fetched;
    await uploadIn(page, "Ảnh màn hình chính");
    const late = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/customers/me");
    release();
    await late;
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const panel = tabPanel(page);
    await expect(panel.getByLabel("Ảnh màn hình chính: chọn lại")).toBeAttached();
    await expect(panel.getByLabel("Ảnh màn hình chính: chọn ảnh")).toHaveCount(0);
  });

  test("D18 link ảnh mẫu, ảnh đã nộp, ảnh QR hết hạn trả 403: khung vẫn ghi Đã gửi, khung giữ kích thước, trang không cuộn ngang", async ({
    page,
    request,
  }) => {
    const s = await apiCreate(request, SCHOOL.photo, info("Link Ảnh Hết Hạn"));
    await apiPick(request, s, [BANK.p1, BANK.p3]);
    await apiPhotos(request, s, [SLOT.p1Transfer]);
    const denied: string[] = [];
    // Link S3 ký sẵn hết hạn thì S3 trả 403 dạng XML.
    await page.route(
      (url) => url.origin !== STUDENT,
      (route) => {
        if (route.request().resourceType() !== "image") return route.continue();
        denied.push(route.request().url());
        return route.fulfill({
          status: 403,
          contentType: "application/xml",
          body: "<Error><Code>AccessDenied</Code></Error>",
        });
      },
    );
    await openAt(page, SCHOOL.photo, s);
    const panel = tabPanel(page);
    // Hướng dẫn hiện từng bước: QR ở bước Sao chép mã giới thiệu, khung ảnh ở bước Gửi ảnh chụp màn hình.
    await guideStep(panel, "Sao chép mã giới thiệu");
    const qr = panel.getByRole("img", { name: `QR mã giới thiệu ${NAME.p1}` });
    await expect(qr).toBeAttached();
    await expectBoxSize(qr, 160, 160);
    await expectInsideScreen(
      page,
      panel.getByRole("button", { name: "Sao chép mã giới thiệu", exact: true }),
    );
    await guideStep(panel, "Gửi ảnh chụp màn hình");
    await expect.poll(() => denied.length).toBeGreaterThanOrEqual(3);
    const main = panel.getByRole("listitem").filter({ hasText: "Ảnh màn hình chính" });
    await expect(main.getByText("Đã gửi")).toBeVisible();
    await expect(main.getByText("Chọn lại")).toBeVisible();
    await expect(main.getByText("Ảnh mẫu", { exact: true })).toBeVisible();
    for (const box of [
      main.locator("label"),
      main.getByRole("button", { name: "Xem ảnh mẫu Ảnh màn hình chính" }),
    ])
      expect((await box.boundingBox())!.height).toBeCloseTo(160, 0);
    await expectNoSideScroll(page);
  });

  test("D11 nộp ảnh cuối của ngân hàng: ngân hàng Chờ kiểm tra, hộp Hoàn thành có nút Làm tiếp ngân hàng kia, tab tự sang ngân hàng kia; nộp ảnh cuối ngân hàng kia thì vào màn kết quả, hộp mời mở thêm ngân hàng", async ({
    page,
    request,
  }) => {
    const s = await apiCreate(request, SCHOOL.photo, info("Ảnh Cuối Là Gửi"));
    await apiPick(request, s, [BANK.p1, BANK.p3]);
    await apiPhotos(request, s, [SLOT.p1Transfer, SLOT.p3]);
    await openAt(page, SCHOOL.photo, s);
    await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
    await expect(doneDialog(page)).toHaveCount(0);
    await finishIn(page, "Ảnh chuyển khoản");
    const first = doneDialog(page, `Hoàn thành ${NAME.p1}!`);
    // Trường còn P4 mở thêm được: số ngân hàng tính cả ngân hàng chưa chọn.
    await expect(first.getByText("Đã xong 1/3 ngân hàng")).toBeVisible();
    await expect(first.getByRole("button", { name: `Làm tiếp ${NAME.p3}` })).toBeVisible();
    await expect(tab(page, NAME.p1)).toContainText("đã gửi");
    await expect(tab(page, NAME.p3)).toHaveAttribute("aria-selected", "true");
    await first.getByRole("button", { name: "Để sau" }).click();
    await expect(first).toHaveCount(0);
    expect((await s.me()).banks.map((b) => b.status)).toEqual(["pending", "selected"]);
    await finishIn(page, "Ảnh màn hình chính");
    const last = doneDialog(page, `Hoàn thành ${NAME.p3}!`);
    await expect(last.getByText("Đã xong 2/3 ngân hàng")).toBeVisible();
    await expect(last.getByRole("button", { name: "Mở thêm ngân hàng" })).toBeVisible();
    await last.getByRole("button", { name: "Để sau" }).click();
    await expect(last).toHaveCount(0);
    await expect(page.getByText("Chờ kiểm tra")).toHaveCount(2);
    await expect(alertIn(page)).toHaveCount(0);
  });

  test("D13 người quản lý bỏ một khung trống lúc học sinh ở B3: nộp vào khung đó thì web tải lại, khung biến mất", async ({
    page,
    request,
  }) => {
    const s = await apiCreate(request, SCHOOL.stale, info("Khung Vừa Bỏ"));
    await apiPick(request, s, [BANK.stale, BANK.p3]);
    await apiPhotos(request, s, [SLOT.stale2]);
    await openAt(page, SCHOOL.stale, s);
    const panel = tabPanel(page);
    await guideStep(panel, "Gửi ảnh chụp màn hình");
    // Trang phải tải xong hồ sơ còn khung Ảnh 2 rồi mới bỏ khung.
    await expect(panel.getByLabel("Ảnh 2: chọn ảnh")).toBeAttached();
    dbOp("slot-remove", SLOT.stale2);
    try {
      await panel.getByLabel("Ảnh 2: chọn ảnh").setInputFiles(PHOTO);
      await expect(panel.getByText("2. Ảnh 2")).toHaveCount(0, { timeout: 30_000 });
    } finally {
      dbOp("slot-reset");
    }
  });

  test("D12 người quản lý thêm khung lúc học sinh đang nộp ảnh: nộp khung cũ cuối cùng thì ngân hàng chưa Chờ kiểm tra, web hiện khung mới; nộp khung mới thì hộp chúc mừng mở", async ({
    page,
    request,
  }) => {
    const s = await apiCreate(request, SCHOOL.stale, info("Khung Vừa Thêm"));
    await apiPick(request, s, [BANK.stale, BANK.p3]);
    await apiPhotos(request, s, [SLOT.stale2]);
    await openAt(page, SCHOOL.stale, s);
    await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
    dbOp("slot-add", BANK.stale, SLOT.staleAdded, "Ảnh mới");
    try {
      await uploadIn(page, "Ảnh 2");
      await expect(tabPanel(page).getByLabel("Ảnh mới: chọn ảnh")).toBeAttached();
      await expect(doneDialog(page)).toHaveCount(0);
      await finishIn(page, "Ảnh mới");
      // Trường chỉ có 2 ngân hàng và cả 2 đã đủ ảnh: hộp cuối tổng kết, chỉ có nút Xem quà.
      const last = doneDialog(page, "Hoàn thành cả 2 ngân hàng!");
      await last.getByRole("button", { name: "Xem quà" }).click();
      await expect(last).toHaveCount(0);
      await expect(page.getByText("Chờ kiểm tra")).toHaveCount(2);
    } finally {
      dbOp("slot-reset");
    }
  });
});
