import type { Locator, Page } from "@playwright/test";
import { VIDEO_SCHOOL } from "../../../scripts/video-data";
import { tabPanel, watchGuideVideo } from "../../edge-student-support";
import { MB, SPP, TPB, adminRequest, look, openStudent, show } from "../gift-rule/support";
import { PHONE, STUDENT, apiStudent, expect, note, test, type Student } from "../support";
import { flowVideo } from "../video";
import {
  CODE,
  VPB,
  bankIdOf,
  createTwoCodeReferral,
  setCodeDisplay,
  setFirstGuide,
} from "./support";

const FIRST = { fullName: "Trần Gia Bảo", className: "12A2", phone: "0935112401" };
const WALLET = { fullName: "Lê Ngọc Hân", className: "12A2", phone: "0935112402" };
const BLOCKED = { fullName: "Phạm Quốc Huy", className: "12A2", phone: "0935112403" };
const ADDING = { fullName: "Võ Thị Mai Anh", className: "12A2", phone: "0935112404" };
const LONG = {
  fullName: "Nguyễn Thị Thanh Hương Giang",
  className: "12A10",
  phone: "0935112405",
};
const ONE_CODE = { fullName: "Đặng Hoài Nam", className: "12A2", phone: "0935112406" };
const WALLET_REQUIRED = { fullName: "Huỳnh Bảo Trâm", className: "12A2", phone: "0935112407" };

test.use({
  ...PHONE,
  baseURL: STUDENT,
  video: flowVideo(390, 844),
  permissions: ["clipboard-read", "clipboard-write"],
});

let first: Student;
let wallet: Student;
let blocked: Student;
let adding: Student;
let long: Student;
let oneCode: Student;

// Mã và hướng dẫn dựng trước khi học sinh chọn ngân hàng: dòng ngân hàng của hồ sơ chép mã lúc chọn.
test.beforeAll(async ({ playwright }) => {
  const request = await adminRequest(playwright);
  const bankId = await bankIdOf(request, VPB, "0935112400");
  const guideId = await setFirstGuide(request, bankId, "required");
  const at = { schoolId: VIDEO_SCHOOL.id };
  // Tạo trước mã 2 mã: mã gán lúc chọn ngân hàng nên hồ sơ này nhận mã seed, mã đó không có Mã DAO SALE.
  oneCode = await apiStudent({ request }, ONE_CODE, [VPB], { ...at, submit: false });
  await createTwoCodeReferral(request, bankId, guideId);
  first = await apiStudent({ request }, FIRST, [VPB, MB], { ...at, submit: false });
  wallet = await apiStudent({ request }, WALLET, [SPP], { ...at, submit: false });
  blocked = await apiStudent({ request }, BLOCKED, [VPB], { ...at, submit: false });
  adding = await apiStudent({ request }, ADDING, [TPB], at);
  long = await apiStudent({ request }, LONG, [VPB], { ...at, submit: false });
  await request.dispose();
});

const animation = (target: Locator) => target.evaluate((el) => getComputedStyle(el).animationName);
const running = (target: Locator) => target.evaluate((el) => el.getAnimations().length);
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
// Link mở ngay trong trang: trả 204 để trình duyệt ở lại trang và lượt test không gọi ra ngoài.
const openLink = async (link: Locator) => {
  const href = await link.evaluate((a: HTMLAnchorElement) => a.href);
  await link.page().route(
    (url) => url.href === href,
    (route) => route.fulfill({ status: 204 }),
  );
  await link.click();
};
const copyButtons = (scope: Locator) => ({
  dao: scope.getByRole("button", { name: "Sao chép mã nhân viên tư vấn VPBank", exact: true }),
  partner: scope.getByRole("button", { name: "Sao chép mã đối tác", exact: true }),
  daoDone: scope.getByRole("button", {
    name: "Đã sao chép mã nhân viên tư vấn VPBank",
    exact: true,
  }),
  partnerDone: scope.getByRole("button", { name: "Đã sao chép mã đối tác", exact: true }),
});
const copiedOnServer = async (page: Page, s: Student) => {
  const res = await page.request.get(`${STUDENT}/api/customers/me`, {
    headers: { Origin: STUDENT, Authorization: `Bearer ${s.token}` },
  });
  const banks: {
    name: string;
    linkOpened: boolean;
    daoSaleCopied: boolean;
    referralCodeCopied: boolean;
  }[] = (await res.json()).banks;
  return banks.map((b) => [b.name, b.linkOpened, b.daoSaleCopied, b.referralCodeCopied]);
};

test("VPBank NEO: sao chép đủ 2 mã rồi mới sang bước Gửi ảnh, nút cần bấm có animation", async ({
  page,
}) => {
  const panel = tabPanel(page);
  const video = page.getByRole("dialog", { name: /^Video hướng dẫn mở tài khoản/ });
  const clip = video.locator("video");
  const close = video.getByRole("button", { name: "Đóng" });
  const playMark = video.locator("[data-play]");
  const next = panel.getByRole("button", { name: "Tiếp tục" });
  const photoStep = panel.getByRole("button", { name: /^Bước \d+: Gửi ảnh chụp màn hình/ });
  const photoStepMark = photoStep.locator("span");
  const link = panel.getByRole("link", { name: "Mở link QR" });
  // Màn video đang mở thì phần nền bị ẩn khỏi cây trợ năng: tìm 2 nút Sao chép và nút Mở link QR bằng CSS.
  const needUnderVideo = panel.locator("a, button").filter({ hasText: /^(Sao chép|Mở link QR)$/ });
  const { dao, partner, daoDone, partnerDone } = copyButtons(panel);

  await test.step("Màn video vừa mở: nút phát có vòng sáng, nút Đóng mờ", async () => {
    await openStudent(page, first);
    await expect(video).toBeVisible();
    await expect
      .poll(() => clip.evaluate((v: HTMLVideoElement) => v.readyState))
      .toBeGreaterThan(0);
    await expect(close).toBeDisabled();
    expect(await animation(playMark)).toBe("need-ring");
    await expect(needUnderVideo).toHaveCount(3);
    for (const target of await needUnderVideo.all()) expect(await animation(target)).toBe("none");
    await note(page, ["Màn video vừa mở: nút phát có vòng sáng.", "Nút Đóng mờ."], 4500);
  });

  await test.step("Video chạy hết: nút Đóng phóng to rồi có vòng sáng", async () => {
    await video.getByRole("button", { name: "Phát video" }).click();
    await expect(playMark).toHaveCount(0);
    await look(page, 2000);
    await note(page, ["Clip này tua nhanh đoạn giữa của video."], 2500);
    await clip.evaluate((v: HTMLVideoElement) => {
      v.playbackRate = 16;
    });
    await expect(close).toBeEnabled({ timeout: 120_000 });
    await expect(close).toHaveClass(/anim-woke/);
    expect(await animation(close)).toBe("need-pop, need-ring");
    await note(
      page,
      ["Video chạy hết: nút Đóng bấm được.", "Nút phóng to rồi có vòng sáng."],
      4500,
    );
    await close.click();
    await expect(video).toHaveCount(0);
  });

  await test.step("Bước 1: 2 nút Sao chép và nút Mở link QR có vòng sáng", async () => {
    await expect(panel.getByText("Mã nhân viên tư vấn VPBank", { exact: true })).toBeVisible();
    await expect(panel.getByText("Mã đối tác", { exact: true })).toBeVisible();
    await expect(panel.getByText(CODE.daoSale, { exact: true })).toBeVisible();
    await expect(panel.getByText(CODE.code, { exact: true })).toBeVisible();
    for (const target of [dao, partner, link]) expect(await animation(target)).toBe("need-ring");
    await expect(dao).toHaveText("Sao chép");
    await expect(next).toBeDisabled();
    await expect(photoStep).toBeDisabled();
    await show(dao);
    await page.screenshot({ path: "test-results/code-copy-1-390.png" });
    await note(
      page,
      ["3 nút cần bấm có vòng sáng: 2 nút Sao chép, nút Mở link QR.", "Nút Tiếp tục và số 2 mờ."],
      5000,
    );
  });

  await test.step("Bấm Mở link QR: nút hết vòng sáng, bước 2 vẫn khoá", async () => {
    await openLink(link);
    await expect.poll(() => animation(link)).toBe("none");
    await expect(next).toBeDisabled();
    await expect(photoStep).toBeDisabled();
    await expect.poll(() => copiedOnServer(page, first)).toContainEqual([VPB, true, false, false]);
    await note(page, ["Đã bấm Mở link QR.", "Chưa sao chép mã: nút Tiếp tục vẫn mờ."], 4000);
  });

  await test.step("Sao chép mã thứ nhất: nút đổi thành Đã sao chép", async () => {
    await dao.click();
    await expect(daoDone).toHaveText("Đã sao chép");
    expect(await clipboard(page)).toBe(CODE.daoSale);
    expect(await animation(daoDone)).toBe("none");
    await expect(next).toBeDisabled();
    await page.screenshot({ path: "test-results/code-copy-2-390.png" });
    await note(page, ["Đã sao chép 1 mã.", "Còn 1 mã: nút Tiếp tục vẫn mờ."], 4000);
  });

  await test.step("Học sinh quay lại trang từ app ngân hàng: vòng sáng chạy lại", async () => {
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect.poll(() => animation(partner)).toBe("need-ring-again");
    await note(page, ["Quay lại trang từ app: vòng sáng của nút chưa bấm chạy lại."], 4500);
  });

  await test.step("Sao chép mã thứ hai: nút Tiếp tục và số 2 phóng to, bấm được", async () => {
    await partner.click();
    await expect(partnerDone).toHaveText("Đã sao chép");
    expect(await clipboard(page)).toBe(CODE.code);
    await expect(next).toBeEnabled();
    await expect(photoStep).toBeEnabled();
    await expect(next).toHaveClass(/anim-woke/);
    await expect(photoStepMark).toHaveClass(/anim-woke/);
    await expect.poll(() => copiedOnServer(page, first)).toContainEqual([VPB, true, true, true]);
    await page.screenshot({ path: "test-results/code-copy-3-390.png" });
    await note(
      page,
      ["Đã sao chép đủ 2 mã.", "Nút Tiếp tục và số 2 phóng to rồi có vòng sáng."],
      5000,
    );
    // Vòng sáng chạy 3 nhịp rồi dừng hẳn, không chạy lại khi đổi lớp CSS.
    await expect(next).toHaveClass(/anim-need/, { timeout: 10_000 });
    await expect(photoStepMark).not.toHaveClass(/anim-woke/);
    expect(await running(next)).toBe(0);
  });

  await test.step("Bấm lại nút Đã sao chép: sao chép lần nữa", async () => {
    await daoDone.click();
    expect(await clipboard(page)).toBe(CODE.daoSale);
    await expect(daoDone).toHaveText("Đã sao chép");
    await look(page, 1200);
  });

  await test.step("Tải lại trang: máy chủ nhớ mã đã sao chép", async () => {
    await page.reload();
    await expect(daoDone).toBeVisible();
    await expect(partnerDone).toBeVisible();
    await expect(video).toHaveCount(0);
    await expect(next).toBeEnabled();
    await expect(next).toHaveClass(/anim-need/);
    await note(page, ["Tải lại trang: không phải sao chép lại."], 3500);
    await next.click();
    await expect(panel.getByRole("heading", { name: /^Gửi ảnh chụp màn hình/ })).toBeVisible();
    await look(page, 1500);
  });

  await test.step("MB Bank chọn Không hiện: không có mã, chỉ cần bấm Mở link QR", async () => {
    await page.getByRole("tab", { name: new RegExp("MB Bank") }).click();
    await watchGuideVideo(page);
    await expect(link).toBeVisible();
    await expect(panel.getByRole("button", { name: /Sao chép/ })).toHaveCount(0);
    await expect(panel.getByText("LQD-MB-01")).toHaveCount(0);
    await expect(next).toBeDisabled();
    await openLink(link);
    await expect(next).toBeEnabled();
    await note(page, ["MB Bank: Không hiện mã.", "Bấm Mở link QR là sang được bước 2."], 4000);
  });
});

test("Mã giới thiệu không có Mã DAO SALE: chỉ hiện Mã đối tác, sao chép 1 mã là đủ", async ({
  page,
}) => {
  const panel = tabPanel(page);
  const next = panel.getByRole("button", { name: "Tiếp tục" });
  const { partner, partnerDone } = copyButtons(panel);
  await openStudent(page, oneCode);
  await watchGuideVideo(page);
  await expect(panel.getByText("Mã đối tác", { exact: true })).toBeVisible();
  await expect(panel.getByText("LQD-VPB-01", { exact: true })).toBeVisible();
  await expect(panel.getByText("Mã nhân viên tư vấn VPBank", { exact: true })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: /^Sao chép / })).toHaveCount(1);
  await openLink(panel.getByRole("link", { name: "Mở link QR" }));
  await expect(next).toBeDisabled();
  await partner.click();
  await expect(partnerDone).toBeVisible();
  await expect(next).toBeEnabled();
  await note(
    page,
    ["Mã giới thiệu không có Mã DAO SALE: chỉ hiện Mã đối tác.", "Sao chép 1 mã là đủ."],
    4000,
  );
});

test("Màn 320 px, họ tên dài: không tràn ngang", async ({ page }) => {
  const panel = tabPanel(page);
  const { dao, partner, daoDone } = copyButtons(panel);
  await page.setViewportSize({ width: 320, height: 640 });
  await openStudent(page, long);
  await watchGuideVideo(page);
  await openLink(panel.getByRole("link", { name: "Mở link QR" }));
  await dao.click();
  await expect(daoDone).toBeVisible();
  await show(partner);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);
  for (const target of [daoDone, partner]) {
    const box = (await target.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: "test-results/code-copy-320.png" });
  await note(page, ["Màn 320 px, họ tên dài: không tràn ngang."], 3500);
});

test("ShopeePay chọn Hiện: mã có nút sao chép, không khoá theo mã", async ({ page }) => {
  const panel = tabPanel(page);
  const next = panel.getByRole("button", { name: "Tiếp tục" });
  const copy = panel.getByRole("button", { name: "Sao chép mã giới thiệu", exact: true });
  await openStudent(page, wallet);
  await expect(panel.getByText("Mã giới thiệu", { exact: true })).toBeVisible();
  await expect(panel.getByText("LQD-SPP-01", { exact: true })).toBeVisible();
  await expect(copy).toHaveText("");
  expect(await animation(copy)).toBe("none");
  await expect(next).toBeDisabled();
  await openLink(panel.getByRole("link", { name: "Mở link QR" }));
  await expect(next).toBeEnabled();
  await show(copy);
  await page.screenshot({ path: "test-results/code-copy-shopeepay-390.png" });
  await note(
    page,
    ["ShopeePay chọn Hiện: nút sao chép chỉ có icon.", "Chưa sao chép, nút Tiếp tục vẫn bấm được."],
    5000,
  );
});

test("ShopeePay đổi sang Hiện, bắt buộc sao chép: sao chép mã rồi mới sang bước 2", async ({
  page,
  playwright,
}) => {
  const panel = tabPanel(page);
  const next = panel.getByRole("button", { name: "Tiếp tục" });
  const copy = panel.getByRole("button", { name: "Sao chép mã giới thiệu", exact: true });
  const copyDone = panel.getByRole("button", { name: "Đã sao chép mã giới thiệu", exact: true });
  const request = await adminRequest(playwright);
  const bankId = await bankIdOf(request, SPP, "0935112408");
  await setCodeDisplay(request, bankId, "required");
  // Các bài sau trong cùng lượt quay dùng ShopeePay ở lựa chọn Hiện: trả lại dù bài này fail.
  try {
    const student = await apiStudent({ request }, WALLET_REQUIRED, [SPP], {
      schoolId: VIDEO_SCHOOL.id,
      submit: false,
    });
    await openStudent(page, student);
    await expect(panel.getByText("LQD-SPP-01", { exact: true })).toBeVisible();
    await expect(copy).toHaveText("Sao chép");
    expect(await animation(copy)).toBe("need-ring");
    await openLink(panel.getByRole("link", { name: "Mở link QR" }));
    await expect(next).toBeDisabled();
    await show(copy);
    await note(
      page,
      [
        "ShopeePay đổi sang Hiện, bắt buộc sao chép.",
        "Đã bấm Mở link QR, chưa sao chép: nút Tiếp tục mờ.",
      ],
      4500,
    );
    await copy.click();
    await expect(copyDone).toHaveText("Đã sao chép");
    expect(await clipboard(page)).toBe("LQD-SPP-01");
    await expect(next).toBeEnabled();
    await page.screenshot({ path: "test-results/code-copy-shopeepay-required-390.png" });
    await note(page, ["Sao chép xong: nút Tiếp tục bấm được."], 3500);
  } finally {
    await setCodeDisplay(request, bankId, "shown");
    await request.dispose();
  }
});

test("Trình duyệt không cho sao chép: nút báo lỗi, cú bấm vẫn được tính", async ({ page }) => {
  const panel = tabPanel(page);
  const next = panel.getByRole("button", { name: "Tiếp tục" });
  const { dao, partner, daoDone, partnerDone } = copyButtons(panel);
  await page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, "clipboard", { get: () => undefined }),
  );
  await openStudent(page, blocked);
  await watchGuideVideo(page);
  await openLink(panel.getByRole("link", { name: "Mở link QR" }));
  await dao.click();
  await expect(panel.getByText("Không sao chép được", { exact: true })).toHaveCount(1);
  await expect(dao).toHaveText("Sao chép");
  await note(page, ["Trình duyệt không cho sao chép: nút báo lỗi 2 giây."], 3000);
  await expect(daoDone).toBeVisible({ timeout: 5_000 });
  await partner.click();
  await expect(partnerDone).toBeVisible({ timeout: 5_000 });
  await expect(next).toBeEnabled();
  // Chép tay: một cú bấm chọn hết mã.
  expect(
    await panel
      .getByText(CODE.code, { exact: true })
      .evaluate((el) => getComputedStyle(el).userSelect),
  ).toBe("all");
  await note(page, ["Cú bấm vẫn được tính: học sinh sang được bước 2."], 3500);
});

test("Màn Mở thêm ngân hàng theo cùng luật", async ({ page }) => {
  await openStudent(page, adding);
  await page.getByRole("button", { name: "Mở thêm ngân hàng" }).click();
  const sheet = page.getByRole("dialog", { name: "Mở thêm ngân hàng" });
  await sheet.getByRole("button", { name: new RegExp("VPBank NEO"), pressed: false }).click();
  await sheet.getByRole("button", { name: "Tiếp tục" }).click();
  await watchGuideVideo(page);
  const next = sheet.getByRole("button", { name: "Tiếp tục" });
  const { dao, partner, partnerDone } = copyButtons(sheet);
  await expect(dao).toBeVisible();
  await expect(next).toBeDisabled();
  await openLink(sheet.getByRole("link", { name: "Mở link QR" }));
  await dao.click();
  await expect(next).toBeDisabled();
  await partner.click();
  await expect(partnerDone).toBeVisible();
  await expect(next).toBeEnabled();
  await note(page, ["Màn Mở thêm ngân hàng theo cùng luật."], 4000);
});
