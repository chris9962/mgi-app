import type { Cookie } from "@playwright/test";
import { MB, adminRequest, look, show } from "../gift-rule/support";
import { ADMIN, expect, note, test } from "../support";
import { DISPLAY_FIELD, VPB } from "./support";

let adminCookies: Cookie[] = [];

// Clip không có cảnh đăng nhập (chốt 2026-12-06): đăng nhập trước khi quay, mở thẳng trang.
test.beforeAll(async ({ playwright }) => {
  const request = await adminRequest(playwright);
  adminCookies = (await request.storageState()).cookies;
  await request.dispose();
});

test("Form Hướng dẫn: chọn cách hiện mã giới thiệu trên web học sinh", async ({ page }) => {
  const opener = (bank: string) =>
    page.getByRole("button", { name: `Hướng dẫn mở tài khoản ${bank}`, exact: true });
  const dialogOf = (bank: string) =>
    page.getByRole("dialog", { name: `Hướng dẫn mở tài khoản - ${bank}` });
  const mb = dialogOf(MB);
  const vpb = dialogOf(VPB);
  const field = vpb.getByLabel(DISPLAY_FIELD);
  const reopen = async () => {
    await expect(vpb).toHaveCount(0);
    await opener(VPB).click();
    await expect(field).toBeVisible();
  };

  await page.context().addCookies(adminCookies);
  await page.goto(`${ADMIN}/banks`);
  await page.waitForLoadState("networkidle");

  await test.step("Ô mới nằm giữa Video hướng dẫn và Ảnh cần nộp, có 3 lựa chọn", async () => {
    await opener(MB).click();
    const mbField = mb.getByLabel(DISPLAY_FIELD);
    await expect(mbField).toHaveValue("hidden");
    expect(await mbField.locator("option").allTextContents()).toEqual([
      "Không hiện",
      "Hiện",
      "Hiện, bắt buộc sao chép",
    ]);
    const top = async (text: string) =>
      (await mb.getByText(text, { exact: true }).first().boundingBox())!.y;
    const order = [
      await top("Video hướng dẫn"),
      await top(DISPLAY_FIELD),
      (await mb.getByRole("group", { name: "Ảnh cần nộp" }).boundingBox())!.y,
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    await show(mbField);
    await note(
      page,
      ["Form Hướng dẫn có thêm ô Mã giới thiệu trên web học sinh.", "MB Bank: Không hiện."],
      4500,
    );
    await mb.getByRole("button", { name: "Huỷ", exact: true }).click();
    await expect(mb).toHaveCount(0);
  });

  await test.step("VPBank NEO: đổi lựa chọn, lưu, mở lại vẫn đúng", async () => {
    await opener(VPB).click();
    await expect(field).toHaveValue("required");
    await show(field);
    await note(page, ["VPBank NEO: Hiện, bắt buộc sao chép.", "Một ô áp cho cả 2 mã."], 4000);
    await field.selectOption({ label: "Hiện" });
    await look(page, 1200);
    await vpb.getByRole("button", { name: "Lưu" }).click();
    await reopen();
    await expect(field).toHaveValue("shown");
    await show(field);
    await note(page, ["Đã lưu lựa chọn Hiện."], 2500);
    await field.selectOption({ label: "Hiện, bắt buộc sao chép" });
    await look(page, 1200);
    await vpb.getByRole("button", { name: "Lưu" }).click();
    await reopen();
    await expect(field).toHaveValue("required");
    await show(field);
    await page.screenshot({ path: "test-results/code-copy-guide-form.png" });
    await note(page, ["Đổi lại Hiện, bắt buộc sao chép và lưu."], 3000);
  });

  await test.step("Hướng dẫn mới dùng lựa chọn Không hiện", async () => {
    await vpb.getByRole("button", { name: "Thêm hướng dẫn" }).click();
    await expect(vpb.getByRole("tab", { name: /^Hướng dẫn 2/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(field).toHaveValue("hidden");
    await show(field);
    await note(page, ["Hướng dẫn mới: Không hiện."], 3000);
    await vpb.getByRole("button", { name: "Huỷ", exact: true }).click();
    await expect(vpb).toHaveCount(0);
  });
});
