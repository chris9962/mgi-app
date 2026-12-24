import { VIDEO_SCHOOL } from "../../../scripts/video-data";
import { MB, look, openStudent } from "../gift-rule/support";
import { PHONE, STUDENT, apiStudent, expect, note, test, type Student } from "../support";
import { flowVideo } from "../video";

const NEW = { fullName: "Trần Minh Anh", phone: "0935112244" };
const NO_UNIT = { fullName: "Lê Hoàng Nam", className: "", phone: "0935112255" };
const WITH_UNIT = { fullName: "Phạm Thảo Vy", className: "10A1", phone: "0935112266" };
const UNIT = "Đơn vị: Ấp | lớp";

test.use({ ...PHONE, baseURL: STUDENT, video: flowVideo(390, 844) });

let noUnit: Student;
let withUnit: Student;

// Hai hồ sơ ở màn Kết quả dựng qua API trước khi trang mở để clip không có đoạn chờ.
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext();
  noUnit = await apiStudent({ request }, NO_UNIT, [MB], { schoolId: VIDEO_SCHOOL.id });
  withUnit = await apiStudent({ request }, WITH_UNIT, [MB], { schoolId: VIDEO_SCHOOL.id });
  await request.dispose();
});

test("Quét QR trường: bước 1 và hai chỗ sửa không có ô Đơn vị", async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Sửa thông tin" });

  await test.step("Quét QR trường: bước 1 không có ô Đơn vị", async () => {
    await page.goto(`/t/${VIDEO_SCHOOL.id}`);
    await expect(page.getByRole("heading", { level: 1, name: "Thông tin" })).toBeVisible();
    await expect(page.getByLabel(UNIT)).toHaveCount(0);
    await note(page, ["Quét QR trường.", "Bước 1 không có ô Đơn vị: Ấp | lớp."], 3500);
    await page
      .getByLabel("Họ và tên", { exact: true })
      .pressSequentially(NEW.fullName, { delay: 40 });
    await page.getByLabel("Ngày sinh").fill("01/01/2000");
    await page.getByLabel("SĐT", { exact: true }).pressSequentially(NEW.phone, { delay: 40 });
    await page.getByRole("checkbox", { name: "Đồng ý" }).check();
    await page.getByRole("button", { name: "Tiếp tục" }).click();
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
    await expect(page.locator("header")).toContainText(VIDEO_SCHOOL.name);
    await expect(page.locator("header")).not.toContainText(`- ${VIDEO_SCHOOL.name}`);
    await note(page, ["Đầu trang chỉ ghi tên trường.", "Hồ sơ không thuộc lớp nào."], 3500);
  });

  await test.step("Quay lại sửa bước 1: không có ô Đơn vị", async () => {
    await page.getByRole("button", { name: "Thông tin, đã xong" }).click();
    await expect(page.getByLabel("Họ và tên", { exact: true })).toHaveValue(NEW.fullName);
    await expect(page.getByLabel(UNIT)).toHaveCount(0);
    await note(page, ["Quay lại sửa bước 1.", "Hồ sơ không có Đơn vị: không có ô Đơn vị."], 3500);
  });

  await test.step("Màn Kết quả, hồ sơ không có Đơn vị: hộp Sửa thông tin không có ô Đơn vị", async () => {
    await openStudent(page, noUnit);
    await page.getByRole("button", { name: "Sửa thông tin" }).click();
    await expect(dialog.getByLabel("Họ và tên", { exact: true })).toHaveValue(NO_UNIT.fullName);
    await expect(dialog.getByLabel(UNIT)).toHaveCount(0);
    await note(page, ["Hồ sơ không có Đơn vị.", "Hộp Sửa thông tin không có ô Đơn vị."], 3500);
    await dialog.getByRole("button", { name: "Huỷ" }).click();
  });

  await test.step("Hồ sơ có Đơn vị: hộp Sửa thông tin giữ ô Đơn vị", async () => {
    await openStudent(page, withUnit);
    await page.getByRole("button", { name: "Sửa thông tin" }).click();
    await expect(dialog.getByLabel(UNIT)).toHaveValue(WITH_UNIT.className);
    await note(page, ["Hồ sơ có Đơn vị 10A1.", "Hộp Sửa thông tin giữ ô Đơn vị."], 3500);
    await look(page, 1000);
  });
});
