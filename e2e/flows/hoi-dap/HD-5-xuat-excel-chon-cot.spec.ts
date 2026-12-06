import ExcelJS from "exceljs";
import { VIDEO_PASSWORD, VIDEO_SCHOOL, VIDEO_USERS } from "../../../scripts/video-data";
import { apiStudent, expect, loginAs, note, openMenu, test } from "../support";
import { MB, look } from "./support";

const INFO = { fullName: "Phan Thị Mỹ Duyên", className: "10A2", parentPhone: "0978567890" };
const UNTICK = ["SĐT phụ huynh", "Gửi lúc"];

test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext();
  await apiStudent({ request }, INFO, [MB], { schoolId: VIDEO_SCHOOL.id });
  await request.dispose();
});

test("Làm sao xuất Excel chỉ một số cột?", async ({ page }, info) => {
  const trigger = page.getByRole("button", { name: "Xuất Excel" });
  const dialog = page.getByRole("dialog", { name: "Xuất Excel" });

  await test.step("Mở Hồ sơ học sinh, bấm Xuất Excel", async () => {
    await loginAs(page, VIDEO_USERS.manager.username, VIDEO_PASSWORD);
    await openMenu(page, "Hồ sơ học sinh");
    await look(page);
    await trigger.click();
    await expect(dialog).toBeVisible();
    await look(page);
  });

  await test.step("Bỏ tick cột không cần, bấm Xuất Excel", async () => {
    await note(page, ["Bỏ tick các cột không cần có trong file."], 2500);
    for (const label of UNTICK) {
      await dialog.getByLabel(label, { exact: true }).uncheck();
      await look(page, 800);
    }
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: "Xuất Excel" }).click(),
    ]);
    await expect(dialog).toHaveCount(0);
    const path = info.outputPath(download.suggestedFilename());
    await download.saveAs(path);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path);
    const headers = (wb.worksheets[0].getRow(3).values as ExcelJS.CellValue[])
      .slice(1)
      .map((v) => String(v ?? ""));
    for (const label of UNTICK) expect(headers).not.toContain(label.toUpperCase());
    await note(
      page,
      [
        `Đã tải ${download.suggestedFilename()}`,
        `Cột trong file: ${headers.slice(0, 6).join(", ")}…`,
      ],
      4000,
    );
  });

  await test.step("Mở lại hộp: cột đã bỏ tick vẫn bỏ", async () => {
    await trigger.click();
    for (const label of UNTICK)
      await expect(dialog.getByLabel(label, { exact: true })).not.toBeChecked();
    await note(page, ["Lần xuất sau, các cột đã bỏ tick vẫn bỏ."], 3000);
    await dialog.getByRole("button", { name: "Huỷ" }).click();
    await expect(dialog).toHaveCount(0);
    await look(page);
  });
});
