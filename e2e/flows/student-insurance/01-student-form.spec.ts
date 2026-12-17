import type { APIRequestContext, Page } from "@playwright/test";
import { adminRequest, look, openStudent, show, vietnamDayShift } from "../gift-rule/support";
import { PHONE, STUDENT, expect, note, test, videoWorkers } from "../support";
import { flowVideo } from "../video";
import { PRODUCT, insuredStudent } from "./support";

const PARENT = "Trần Văn Hùng";
const YOUNG = {
  fullName: "Trần Minh Anh",
  className: "11A3",
  phone: "0987123456",
  dob: vietnamDayShift(16, -40),
  parentPhone: "0912345678",
};
const ADULT = {
  fullName: "Lê Thảo Vy",
  className: "12A1",
  phone: "0987123457",
  dob: vietnamDayShift(18, -40),
};

test.use({ ...PHONE, baseURL: STUDENT, video: flowVideo(390, 844) });

let staff: APIRequestContext;
let young: Awaited<ReturnType<typeof insuredStudent>>;
let adult: Awaited<ReturnType<typeof insuredStudent>>;

test.beforeAll(async ({ playwright }) => {
  staff = await adminRequest(playwright);
  young = await insuredStudent(staff, YOUNG);
  adult = await insuredStudent(staff, ADULT);
});
test.afterAll(() => staff.dispose());

const card = (page: Page, title: string, description: string) =>
  page.screencast.showChapter(title, { description, duration: 3000 });

const ID_NUMBER = "079210001234";

test("Học sinh tự nhận bảo hiểm tai nạn học sinh", async ({ page }) => {
  const region = page.getByRole("region", { name: /^Bảo hiểm PVI/ });
  const dialog = page.getByRole("dialog", { name: "Nhận bảo hiểm" });
  const submit = dialog.getByRole("button", { name: "Nhận bảo hiểm" });
  const dob = dialog.getByLabel("Ngày sinh", { exact: true });
  const gender = dialog.getByLabel("Giới tính");
  const idNumber = dialog.getByLabel("CCCD của học sinh");
  const parent = dialog.getByLabel("Họ tên phụ huynh");
  const voucher = dialog.getByLabel("Mã voucher");

  const openForm = async () => {
    await show(region);
    await region.getByRole("button", { name: "Nhận bảo hiểm" }).click();
    await dialog.getByLabel("Loại bảo hiểm").selectOption({ label: PRODUCT });
    await expect(gender).toBeVisible();
    await look(page);
  };

  await test.step("Học sinh 16 tuổi mở form", async () => {
    await openStudent(page, young.student);
    await card(page, "Học sinh dưới 18 tuổi", "Phụ huynh đứng tên người mua bảo hiểm.");
    await openForm();
    await expect(dob).toHaveValue(YOUNG.dob.split("-").reverse().join("/"));
    await show(dob);
    await note(page, ["Họ tên, ngày sinh, lớp, trường điền sẵn từ hồ sơ."], 3500);
  });

  await test.step("Bỏ trống ô bắt buộc thì báo lỗi dưới ô", async () => {
    await submit.click();
    await expect(gender).toHaveAccessibleDescription("Chọn giới tính");
    await expect(idNumber).toHaveAccessibleDescription("Nhập CCCD của học sinh");
    await expect(parent).toHaveAccessibleDescription("Nhập họ tên phụ huynh");
    await expect(voucher).toHaveAccessibleDescription("Nhập mã voucher");
    await show(gender);
    await look(page, 2500);
  });

  await test.step("Nhập đủ, gửi đơn", async () => {
    await gender.selectOption({ label: "Nữ" });
    await idNumber.pressSequentially(ID_NUMBER.slice(0, 10), { delay: 60 });
    await parent.pressSequentially(PARENT, { delay: 60 });
    await look(page);
    await show(voucher);
    await voucher.pressSequentially(young.code, { delay: 40 });
    await look(page);
    await submit.click();
    await expect(idNumber).toHaveAccessibleDescription("CCCD phải đủ 12 số");
    await show(idNumber);
    await look(page, 2000);
    await idNumber.fill(ID_NUMBER);
    await look(page);
    await submit.click();
    await expect(dialog).toHaveCount(0);
    await expect(
      region.getByText("Đang cấp bảo hiểm tai nạn học sinh", { exact: true }),
    ).toBeVisible();
    await show(region);
    await look(page, 2500);
  });

  await test.step("App gửi đơn sang PVI, web hiện giấy chứng nhận", async () => {
    videoWorkers();
    await card(page, "App tự gửi đơn sang PVI", "Nhân viên không phải bấm gì.");
    await page.reload();
    const image = page.getByRole("img", { name: /^Giấy chứng nhận/ });
    await expect(image).toHaveJSProperty("complete", true, { timeout: 20_000 });
    await show(image);
    await note(page, ["Clip dùng ảnh minh hoạ thay giấy thật của PVI."], 4000);
  });

  await test.step("Học sinh 18 tuổi: không có ô Họ tên phụ huynh", async () => {
    await openStudent(page, adult.student);
    await card(page, "Học sinh đủ 18 tuổi", "Học sinh tự đứng tên người mua bảo hiểm.");
    await openForm();
    await expect(parent).toHaveCount(0);
    await show(gender);
    await note(page, ["Không có ô Họ tên phụ huynh."], 3500);
    await gender.selectOption({ label: "Nữ" });
    await idNumber.pressSequentially(ID_NUMBER, { delay: 40 });
    await show(voucher);
    await voucher.pressSequentially(adult.code, { delay: 40 });
    await look(page);
    await submit.click();
    await expect(dialog).toHaveCount(0);
    await expect(
      region.getByText("Đang cấp bảo hiểm tai nạn học sinh", { exact: true }),
    ).toBeVisible();
    await show(region);
    await look(page, 2000);
  });
});
