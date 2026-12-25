import { VIDEO_SCHOOL } from "../../../scripts/video-data";
import { watchGuideVideo } from "../../edge-student-support";
import { MB, adminRequest, look, openStudent, show } from "../gift-rule/support";
import { PHONE, STUDENT, apiStudent, expect, note, test } from "../support";
import { flowVideo } from "../video";
import { CODE, VPBANK } from "./support";

test.use({
  ...PHONE,
  baseURL: STUDENT,
  video: flowVideo(390, 844),
  permissions: ["clipboard-read", "clipboard-write"],
});

test("Học sinh thấy Mã nhân viên tư vấn VPBank và Mã đối tác ở bước 1", async ({
  page,
  playwright,
}) => {
  const staff = await adminRequest(playwright);
  const student = await apiStudent(
    { request: staff },
    {
      fullName: "Nguyễn Thị Hoa",
      className: "11A3",
      phone: "0987123461",
      parentPhone: "0912345681",
    },
    [VPBANK, MB],
    { schoolId: VIDEO_SCHOOL.id, submit: false },
  );
  await staff.dispose();

  const panel = page.getByRole("tabpanel");
  const daoLabel = panel.getByText("Mã nhân viên tư vấn VPBank", { exact: true });
  const partnerLabel = panel.getByText("Mã đối tác", { exact: true });
  const copied = () => page.evaluate(() => navigator.clipboard.readText());

  await test.step("VPBank: hai mã nằm giữa ảnh QR và nút Mở link QR", async () => {
    await openStudent(page, student);
    await expect(daoLabel).toBeVisible();
    await expect(partnerLabel).toBeVisible();
    await expect(panel.getByText(CODE.daoSale, { exact: true })).toBeVisible();
    await expect(panel.getByText(CODE.code, { exact: true })).toBeVisible();
    await show(daoLabel);
    const top = async (target: typeof daoLabel) => (await target.boundingBox())!.y;
    const order = [
      await top(panel.getByRole("img", { name: /QR/ })),
      await top(daoLabel),
      await top(partnerLabel),
      await top(panel.getByRole("link", { name: /Mở link QR/ })),
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    await note(page, ["Tên hai mã ghi đúng chữ trên app VPBank NEO."], 3000);
    await look(page, 3000);
  });

  await test.step("Sao chép từng mã", async () => {
    await panel.getByRole("button", { name: "Sao chép mã nhân viên tư vấn VPBank" }).click();
    await look(page, 1200);
    expect(await copied()).toBe(CODE.daoSale);
    await panel.getByRole("button", { name: "Sao chép mã đối tác" }).click();
    await look(page, 1500);
    expect(await copied()).toBe(CODE.code);
    await page.screenshot({ path: "test-results/dao-sale-390.png" });
  });

  await test.step("Ngân hàng khác không hiện mã", async () => {
    await page.getByRole("tab", { name: new RegExp("MB Bank") }).click();
    await watchGuideVideo(page);
    await expect(panel.getByRole("link", { name: /Mở link QR/ })).toBeVisible();
    await expect(partnerLabel).toHaveCount(0);
    await expect(panel.getByText("LQD-MB-01")).toHaveCount(0);
    await note(page, ["MB Bank: giữ nguyên, không hiện mã."], 2500);
    await look(page, 2500);
  });

  await test.step("Màn 320 px không tràn ngang", async () => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.getByRole("tab", { name: /VPBank/ }).click();
    await show(daoLabel);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0);
    await page.screenshot({ path: "test-results/dao-sale-320.png" });
  });
});
