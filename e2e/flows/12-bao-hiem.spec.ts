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

// Đơn tai nạn học sinh đi đường làm tay nên flow không gọi PVI. Đơn xe máy chỉ dừng ở Chờ tạo: worker PVI không chạy trong e2e.
test("Flow 12: xác nhận mua, tặng bảo hiểm, làm tay, học sinh thấy giấy chứng nhận", async ({
  page,
}) => {
  await loginAs(page, "zz_e2e_admin");
  const student = await apiStudent(
    page,
    { fullName: NAME, className: "10a3", parentPhone: "0977500600" },
    [VPB, TPB],
  );
  await useStudentDevice(page, student);
  await apiReview(page, bankOf(student, VPB).id, "passed");
  const row = page.getByRole("row", { name: new RegExp(NAME) });
  const dialog = page.getByRole("dialog");

  await test.step("Học sinh thấy mã, chưa có bảo hiểm", async () => {
    await page.goto(`${STUDENT}/`);
    await expect(page.getByRole("region", { name: "Bảo hiểm PVI" })).toBeVisible();
    await page.goto(`${ADMIN}/vouchers`);
  });

  await test.step("Mã mới cấp chưa có nút Tặng bảo hiểm; nhân viên xác nhận mua", async () => {
    await search(page, "Mã voucher, họ tên, SĐT phụ huynh…", "ly thi bao hiem");
    await expect(row).toContainText("Đã cấp");
    await expect(page.getByRole("button", { name: /^Tặng bảo hiểm/ })).toHaveCount(0);
    await page.getByRole("button", { name: `Xác nhận mua cho ${NAME}` }).click();
    await dialog.getByRole("button", { name: "Xác nhận mua" }).click();
    await expect(dialog.getByLabel("Giờ nhận tin")).toHaveAccessibleDescription(
      "Nhập giờ nhận tin",
    );
    await dialog
      .getByLabel("Giờ nhận tin")
      .fill(new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 16));
    await dialog.getByLabel("Tên Zalo người nhắn").fill("Nguyễn Lan");
    await dialog.getByLabel("Nội dung tin").fill("Tôi xác nhận mua bảo hiểm PVI");
    await dialog.getByRole("button", { name: "Xác nhận mua" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row).toContainText("Đã xác nhận mua");
  });

  await test.step("Học sinh thấy Đang tạo bảo hiểm, không còn bước nhắn tin", async () => {
    await page.goto(`${STUDENT}/`);
    await expect(page.getByText("Đang tạo bảo hiểm")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Sao chép tin nhắn, dán vào Zalo OA và gửi" }),
    ).toHaveCount(0);
    await page.goto(`${ADMIN}/vouchers`);
    await search(page, "Mã voucher, họ tên, SĐT phụ huynh…", "ly thi bao hiem");
  });

  await test.step("Tặng bảo hiểm: ô có sẵn điền từ hồ sơ, ô thiếu bắt buộc nhập", async () => {
    await page.getByRole("button", { name: `Tặng bảo hiểm cho ${NAME}` }).click();
    await dialog.getByLabel("Loại bảo hiểm").selectOption({ label: "Bảo hiểm xe máy 1 năm" });
    await expect(dialog.getByLabel("Họ tên học sinh")).toHaveValue(NAME);
    await expect(dialog.getByLabel("SĐT phụ huynh")).toHaveValue("0977500600");
    await dialog.getByRole("button", { name: "Tạo đơn" }).click();
    await expect(dialog.getByLabel("Địa chỉ")).toHaveAccessibleDescription("Nhập địa chỉ");
    await expect(dialog.getByLabel("Biển số xe")).toHaveAccessibleDescription("Nhập biển số xe");
    await dialog
      .getByLabel("Loại bảo hiểm")
      .selectOption({ label: "Bảo hiểm tai nạn học sinh 1 năm" });
    await dialog.getByLabel("Họ tên học sinh").fill(FIXED);
    await dialog.getByRole("button", { name: "Tạo đơn" }).click();
    await expect(dialog).toHaveCount(0);
  });

  await test.step("Đơn ở trang Bảo hiểm: nhận làm tay, nhập giấy chứng nhận", async () => {
    await chapter(page, "Trang Bảo hiểm");
    await openMenu(page, "Bảo hiểm");
    await search(page, "Học sinh, mã đơn, số giấy chứng nhận…", "ly thi bao hiem");
    const order = page.getByRole("row", { name: new RegExp(FIXED) });
    await expect(order).toContainText("Chờ làm tay");
    await order.getByRole("link").click();
    await page.waitForURL(/\/insurance\//);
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
