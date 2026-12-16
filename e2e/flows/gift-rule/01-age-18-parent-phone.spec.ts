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
import { MB, TPB, adminRequest, look, openStudent, review, show, vietnamDayShift } from "./support";

const NEW = {
  fullName: "Lâm Bảo Ngọc",
  className: "12A2",
  phone: "0935112233",
  parent: "0908445566",
};
const ADULT = { fullName: "Huỳnh Đức Thịnh", className: "12A6", phone: "0977665544" };
const dmy = (iso: string) => iso.split("-").reverse().join("/");
const spaced = (p: string) => p.replace(/(\d{4})(\d{3})(\d{3})/, "$1 $2 $3");

test.use({ ...PHONE, baseURL: STUDENT, video: flowVideo(390, 844) });

let adult: Student;

// Học sinh đủ 18 tuổi đã có 2 ngân hàng Đạt: mã voucher của ngân hàng Đạt thứ 2 gửi tới SĐT của học sinh.
test.beforeAll(async ({ playwright }) => {
  const request = await adminRequest(playwright);
  adult = await apiStudent({ request }, { ...ADULT, dob: vietnamDayShift(19) }, [MB, TPB], {
    schoolId: VIDEO_SCHOOL.id,
  });
  await review(request, bankOf(adult, MB).id, "passed");
  await review(request, bankOf(adult, TPB).id, "passed");
  videoWorkers();
  await request.dispose();
});

test("Ngày sinh quyết định ô SĐT phụ huynh và số nhận mã voucher", async ({ page }) => {
  const parent = page.getByLabel("SĐT phụ huynh");
  const full18 = vietnamDayShift(18);
  const under18 = vietnamDayShift(18, 1);

  await test.step("Mở web của trường, khai họ tên, lớp", async () => {
    await page.addInitScript(
      ({ origin, school }) => {
        if (location.origin === origin && !localStorage.getItem("mgi.schoolId"))
          localStorage.setItem("mgi.schoolId", school);
      },
      { origin: STUDENT, school: VIDEO_SCHOOL.id },
    );
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Thông tin" })).toBeVisible();
    await page
      .getByLabel("Họ và tên", { exact: true })
      .pressSequentially(NEW.fullName, { delay: 40 });
    await page.getByLabel("Đơn vị: Ấp | lớp").pressSequentially(NEW.className, { delay: 40 });
  });

  await test.step("Sinh đúng ngày này 18 năm trước: không có ô SĐT phụ huynh", async () => {
    await page.getByLabel("Ngày sinh").fill(dmy(full18));
    await expect(parent).toHaveCount(0);
    await note(page, [`Sinh ${dmy(full18)}: đủ 18 tuổi.`, "Không có ô SĐT phụ huynh."], 3500);
  });

  await test.step("Sinh sau 1 ngày: hiện ô SĐT phụ huynh", async () => {
    await page.getByLabel("Ngày sinh").fill(dmy(under18));
    await expect(parent).toBeVisible();
    await show(parent);
    await note(
      page,
      [`Sinh ${dmy(under18)}: chưa tới sinh nhật lần thứ 18.`, "Ô SĐT phụ huynh hiện dưới ô SĐT."],
      3500,
    );
  });

  await test.step("Thiếu SĐT phụ huynh thì nút Tiếp tục khoá", async () => {
    await page.getByLabel("SĐT", { exact: true }).pressSequentially(NEW.phone, { delay: 40 });
    await page.getByRole("checkbox", { name: "Đồng ý" }).check();
    const next = page.getByRole("button", { name: "Tiếp tục" });
    await expect(next).toBeDisabled();
    await show(next);
    await note(page, ["Dưới 18 tuổi phải khai SĐT phụ huynh."], 3000);
  });

  await test.step("Khai SĐT phụ huynh, bấm Tiếp tục", async () => {
    await parent.pressSequentially(NEW.parent, { delay: 40 });
    await page.getByRole("button", { name: "Tiếp tục" }).click();
    await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
    await look(page, 2000);
  });

  await test.step("Học sinh đủ 18 tuổi: mã voucher gửi tới SĐT của học sinh", async () => {
    await openStudent(page, adult);
    const region = page.getByRole("region", { name: /^Bảo hiểm PVI 1 năm - / });
    await expect(region).toHaveCount(1);
    await expect(region).toContainText(`Đã gửi voucher qua Zalo số ${spaced(ADULT.phone)}`);
    await show(region);
    await note(
      page,
      ["Học sinh đủ 18 tuổi không khai SĐT phụ huynh.", "Tin Zalo gửi tới SĐT của học sinh."],
      4000,
    );
  });
});
