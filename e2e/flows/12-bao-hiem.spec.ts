import {
  ADMIN,
  PHOTO,
  STUDENT,
  apiReview,
  apiStudent,
  bankOf,
  chapter,
  expect,
  loginAs,
  openMenu,
  search,
  test,
  useStudentDevice,
} from "./support";

const VPB = "ZZE2E HS VPBank";
const TPB = "ZZE2E HS TPBank";
const NAME = "Lý Thị Bảo Hiểm";
const FIXED = "Lý Thị Bảo Hiễm";
const POLICY = "26/09/05/0420";

// Worker PVI không chạy trong e2e nên đơn dừng ở Chờ tạo; nhân viên chuyển đơn sang làm tay.
test("Flow 12: tặng bảo hiểm, làm tay, học sinh thấy giấy chứng nhận", async ({ page }) => {
  await loginAs(page, "zz_e2e_admin");
  const student = await apiStudent(
    page,
    { fullName: NAME, className: "10a3", phone: "0977500600" },
    [VPB, TPB],
  );
  await useStudentDevice(page, student);
  await apiReview(page, bankOf(student, VPB).id, "passed");
  await apiReview(page, bankOf(student, TPB).id, "passed");
  const row = page.getByRole("row", { name: new RegExp(NAME) });
  const dialog = page.getByRole("dialog");

  await test.step("Học sinh thấy đã gửi voucher qua Zalo, chưa có bảo hiểm", async () => {
    await page.goto(`${STUDENT}/`);
    await expect(
      page.getByRole("region", { name: "Bảo hiểm PVI" }).getByText(/^Đã gửi voucher qua Zalo số /),
    ).toBeVisible();
    await page.goto(`${ADMIN}/vouchers`);
  });

  await test.step("Mã mới cấp có nút Tặng bảo hiểm, không có nút Xác nhận mua", async () => {
    await search(page, "Mã voucher, họ tên, SĐT…", "ly thi bao hiem");
    await expect(row.getByRole("button", { name: /^Xác nhận mua/ })).toHaveCount(0);
    await expect(row.getByRole("button", { name: `Tặng bảo hiểm cho ${NAME}` })).toBeVisible();
  });

  await test.step("Tặng bảo hiểm: ô có sẵn điền từ hồ sơ, ô thiếu bắt buộc nhập", async () => {
    await page.getByRole("button", { name: `Tặng bảo hiểm cho ${NAME}` }).click();
    await dialog
      .getByLabel("Loại bảo hiểm")
      .selectOption({ label: "Bảo hiểm tai nạn hộ sử dụng điện 1 năm" });
    await expect(dialog.getByLabel("Họ tên chủ hộ")).toHaveValue("");
    await dialog.getByLabel("Loại bảo hiểm").selectOption({ label: "Bảo hiểm xe máy 1 năm" });
    await expect(dialog.getByLabel("Họ tên chủ xe")).toHaveValue(NAME);
    await expect(dialog.getByLabel("SĐT", { exact: true })).toHaveValue("0977500600");
    await dialog.getByRole("button", { name: "Tạo đơn" }).click();
    await expect(dialog.getByLabel("Địa chỉ")).toHaveAccessibleDescription("Nhập địa chỉ");
    await expect(dialog.getByLabel("Biển số xe")).toHaveAccessibleDescription("Nhập biển số xe");
    await dialog
      .getByLabel("Loại bảo hiểm")
      .selectOption({ label: "Bảo hiểm tai nạn học sinh 1 năm" });
    await dialog.getByLabel("Họ tên học sinh").fill(FIXED);
    await dialog.getByLabel("Giới tính").selectOption({ label: "Nữ" });
    await dialog.getByLabel("CCCD của học sinh").fill("079210001234");
    await dialog.getByRole("button", { name: "Tạo đơn" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row).toContainText("Chờ tạo");
  });

  await test.step("Học sinh thấy Đang cấp bảo hiểm tai nạn học sinh, không còn nút Nhận bảo hiểm", async () => {
    await page.goto(`${STUDENT}/`);
    const card = page.getByRole("region", { name: "Bảo hiểm PVI" });
    await expect(
      card.getByText("Đang cấp bảo hiểm tai nạn học sinh", { exact: true }),
    ).toBeVisible();
    await expect(card.getByRole("button", { name: "Nhận bảo hiểm" })).toHaveCount(0);
    await page.goto(`${ADMIN}/vouchers`);
  });

  await test.step("Đơn ở trang Bảo hiểm: nhận làm tay, nhập giấy chứng nhận", async () => {
    await chapter(page, "Trang Bảo hiểm");
    await openMenu(page, "Bảo hiểm");
    await search(page, "Học sinh, mã đơn, số giấy chứng nhận…", "ly thi bao hiem");
    const order = page.getByRole("row", { name: new RegExp(FIXED) });
    await expect(order).toContainText("Chờ tạo");
    await order.getByRole("link").click();
    await page.waitForURL(/\/insurance\//);
    await page.getByRole("button", { name: "Chuyển làm tay" }).click();
    await dialog.getByRole("button", { name: "Chuyển làm tay" }).click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole("button", { name: "Nhận làm tay" }).click();
    await dialog.getByRole("button", { name: "Nhận làm tay" }).click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole("button", { name: "Hoàn thành" }).click();
    await dialog.getByLabel("Số giấy chứng nhận").fill(POLICY);
    await dialog.getByLabel("Ảnh giấy chứng nhận").setInputFiles(PHOTO);
    await dialog.getByRole("button", { name: "Hoàn thành" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("img", { name: `Giấy chứng nhận của ${FIXED}` })).toBeVisible();
    await expect(page.getByRole("link", { name: "Tải ảnh" })).toBeVisible();
  });

  await test.step("Học sinh thấy ảnh giấy chứng nhận thay hướng dẫn", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${STUDENT}/`);
    await expect(page.getByText("Đã có bảo hiểm")).toBeVisible();
    await expect(page.getByText(POLICY, { exact: true })).toBeVisible();
    await expect(page.getByRole("img", { name: `Giấy chứng nhận ${POLICY}` })).toBeVisible();
    await expect(page.getByRole("link", { name: "Tải ảnh" })).toBeVisible();
  });
});
