import type { APIRequestContext, Page } from "@playwright/test";
import { VIDEO_SCHOOL } from "../../../scripts/video-data";
import { flowVideo } from "../video";
import {
  PHONE,
  STUDENT,
  apiStudent,
  bankOf,
  expect,
  note,
  test,
  videoWorkers,
  type Student,
} from "../support";
import {
  MB,
  TPB,
  SPP,
  adminRequest,
  bankRow,
  look,
  openStudent,
  review,
  show,
  vietnamDayShift,
} from "./support";

const INFO = {
  fullName: "Phan Gia Bảo",
  className: "10A2",
  phone: "0961223344",
  dob: vietnamDayShift(16),
  parentPhone: "0918776655",
};
const EARLY_INFO = { ...INFO, fullName: "Phan Gia Huy", phone: "0961223355" };
const INSURANCE = "Bảo hiểm PVI 1 năm";
const BANK_GIFT = "Ngân hàng tặng 30.000 đồng vào tài khoản";

test.use({ ...PHONE, baseURL: STUDENT, video: flowVideo(390, 844) });

let student: Student;
let early: Student;
let staff: APIRequestContext;

test.beforeAll(async ({ playwright }) => {
  staff = await adminRequest(playwright);
  student = await apiStudent({ request: staff }, INFO, [MB, TPB, SPP], {
    schoolId: VIDEO_SCHOOL.id,
  });
  early = await apiStudent({ request: staff }, EARLY_INFO, [MB, TPB], {
    schoolId: VIDEO_SCHOOL.id,
    sendOnly: MB,
  });
});
test.afterAll(() => staff.dispose());

const card = (page: Page, title: string, description: string) =>
  page.screencast.showChapter(title, { description, duration: 3000 });

test("Quà và bảo hiểm theo từng ngân hàng", async ({ page }) => {
  const insurance = page.getByRole("region", { name: /^Bảo hiểm PVI 1 năm - / });

  await test.step("Gửi MB Bank trước, TPBank chưa gửi: tab MB Bank ở màn Mở tài khoản có quà", async () => {
    await openStudent(page, early);
    await page.getByRole("tab", { name: /đã gửi$/ }).click();
    const gift = page.getByRole("tabpanel").getByText(BANK_GIFT, { exact: true });
    await expect(gift).toBeVisible();
    await show(gift);
    await note(page, ["Quà hiện ngay ở tab ngân hàng đã gửi."], 3500);
  });

  await test.step("Hai ngân hàng và ShopeePay Chờ kiểm tra: dòng nào cũng có quà", async () => {
    await openStudent(page, student);
    await expect(page.getByText(BANK_GIFT, { exact: true })).toHaveCount(2);
    await expect(page.getByText(`${SPP} tặng 80.000 xu và voucher`)).toBeVisible();
    await expect(page.getByText(INSURANCE, { exact: true })).toHaveCount(0);
    await expect(insurance).toHaveCount(0);
    await look(page, 2000);
    await note(
      page,
      ["Quà hiện từ lúc gửi kiểm tra.", "ShopeePay tặng xu và voucher.", "Chưa có bảo hiểm."],
      4000,
    );
  });

  await test.step("MB Bank Đạt đầu: có quà, không có bảo hiểm", async () => {
    await review(staff, bankOf(student, MB).id, "passed");
    await card(page, "Nhân viên kiểm tra ảnh", "MB Bank Đạt. Đây là ngân hàng Đạt đầu.");
    await page.reload();
    const mb = bankRow(page, MB);
    await expect(mb).toContainText("Đạt");
    await expect(mb.getByText(INSURANCE, { exact: true })).toHaveCount(0);
    await show(mb);
    await note(page, ["Ngân hàng Đạt đầu: có quà, không có bảo hiểm."], 3500);
  });

  await test.step("TPBank Không đạt: vẫn hiện quà và lý do", async () => {
    await review(staff, bankOf(student, TPB).id, "failed", { reason: "Ảnh chụp màn hình bị mờ" });
    await card(page, "Nhân viên kiểm tra ảnh", "TPBank Không đạt.");
    await page.reload();
    const tpb = bankRow(page, TPB);
    await expect(tpb).toContainText("Lý do");
    await expect(tpb.getByText(BANK_GIFT, { exact: true })).toBeVisible();
    await show(tpb);
    await note(page, ["Ngân hàng Không đạt vẫn hiện quà.", "Không có bảo hiểm."], 3500);
  });

  await test.step("ShopeePay Đạt thứ 2: thêm 1 năm bảo hiểm PVI", async () => {
    await review(staff, bankOf(student, SPP).id, "passed");
    videoWorkers();
    await card(page, "Nhân viên kiểm tra ảnh", "ShopeePay Đạt. ShopeePay tính như ngân hàng.");
    await page.reload();
    const spp = bankRow(page, SPP);
    await expect(spp.getByText(INSURANCE, { exact: true })).toBeVisible();
    await show(spp);
    await note(page, ["ShopeePay là ví Đạt thứ 2: thêm 1 năm bảo hiểm PVI."], 3000);
    await expect(insurance).toHaveCount(1);
    await expect(insurance).toContainText("Đã gửi mã voucher qua Zalo số 0918 776 655");
    await show(insurance);
    await note(
      page,
      ["Mỗi mã voucher một thẻ bảo hiểm.", "Mã gửi qua Zalo tới SĐT phụ huynh."],
      3500,
    );
  });

  await test.step("TPBank sửa thành Đạt: 3 ngân hàng Đạt, 2 thẻ bảo hiểm", async () => {
    await review(staff, bankOf(student, TPB).id, "passed", { expected: "failed" });
    videoWorkers();
    await card(page, "Nhân viên sửa kết quả", "TPBank từ Không đạt thành Đạt.");
    await page.reload();
    await expect(bankRow(page, TPB).getByText(INSURANCE, { exact: true })).toBeVisible();
    await expect(insurance).toHaveCount(2);
    await show(insurance.last());
    await note(page, ["3 ngân hàng Đạt: 2 mã voucher, 2 năm bảo hiểm."], 4000);
  });
});
