import type { Cookie } from "@playwright/test";
import { ADMIN, expect, note, test } from "../support";
import { GUIDE_WITH_CODE, MB, adminRequest, look, show } from "./support";

let adminCookies: Cookie[] = [];

// Clip không có cảnh đăng nhập (chốt 2026-12-06): đăng nhập trước khi quay, mở thẳng trang.
test.beforeAll(async ({ playwright }) => {
  const request = await adminRequest(playwright);
  adminCookies = (await request.storageState()).cookies;
  await request.dispose();
});

test("Làm sao thêm hướng dẫn mở tài khoản cho ngân hàng?", async ({ page }) => {
  const openGuides = page.getByRole("button", { name: `Hướng dẫn mở tài khoản ${MB}` });
  const dialog = page.getByRole("dialog", { name: `Hướng dẫn mở tài khoản - ${MB}` });
  const tabs = dialog.getByRole("tablist", { name: "Hướng dẫn của ngân hàng" });
  const codeStep = dialog.getByRole("region", { name: "Bước 2 - Mã giới thiệu" });

  await test.step("Mở Ngân hàng, bấm icon sách", async () => {
    await page.context().addCookies(adminCookies);
    await page.goto(`${ADMIN}/banks`);
    await page.waitForLoadState("networkidle");
    await look(page);
    await openGuides.click();
    await expect(tabs.getByRole("tab")).toHaveCount(1);
    await look(page);
    await note(
      page,
      [
        "Mỗi ngân hàng có một hoặc nhiều hướng dẫn.",
        "Số cạnh tên hướng dẫn là số mã giới thiệu đang chọn hướng dẫn đó.",
      ],
      4500,
    );
  });

  await test.step("Bấm Thêm hướng dẫn, đặt tên", async () => {
    await dialog.getByRole("button", { name: "Thêm hướng dẫn" }).click();
    await expect(tabs.getByRole("tab", { name: /^Hướng dẫn 2/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await note(page, ["Hướng dẫn mới chép các bước và Ảnh cần nộp của hướng dẫn đang xem."], 3500);
    const name = dialog.getByLabel("Tên hướng dẫn");
    await name.clear();
    await name.pressSequentially(GUIDE_WITH_CODE.name, { delay: 40 });
    await look(page);
  });

  await test.step("Bước 2: bật Hiện mã giới thiệu", async () => {
    await show(codeStep);
    const title = codeStep.getByLabel("Tiêu đề", { exact: true });
    await title.clear();
    await title.pressSequentially(GUIDE_WITH_CODE.codeTitle, { delay: 40 });
    await codeStep.getByLabel("Hiện mã giới thiệu").check();
    await expect(codeStep.getByLabel("Hiện mã giới thiệu")).toBeChecked();
    await look(page);
    await note(
      page,
      ["Bật: học sinh thấy mã và nút sao chép.", "Tắt: học sinh chỉ thấy QR và nút Mở link QR."],
      4500,
    );
  });

  await test.step("Bước 3, bước 4: clip và Ảnh cần nộp", async () => {
    await show(dialog.getByRole("region", { name: "Bước 3 - Clip" }));
    await show(dialog.getByRole("group", { name: "Ảnh cần nộp" }));
    await note(page, ["Mỗi hướng dẫn có clip và Ảnh cần nộp riêng."], 3000);
  });

  await test.step("Bấm Lưu", async () => {
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await look(page);
    await openGuides.click();
    await expect(tabs.getByRole("tab")).toHaveCount(2);
    await expect(
      tabs.getByRole("tab", { name: new RegExp(`^${GUIDE_WITH_CODE.name}`) }),
    ).toBeVisible();
    await note(page, ["Học sinh thấy bản mới ở lần mở trang sau."], 3000);
    await dialog.getByRole("button", { name: "Huỷ", exact: true }).click();
    await expect(dialog).toHaveCount(0);
  });
});
