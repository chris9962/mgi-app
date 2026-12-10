import {
  apiReview,
  apiStudent,
  bankOf,
  chapter,
  expect,
  logLines,
  loginAs,
  note,
  openMenu,
  search,
  test,
  zaloRefused,
  zaloSend,
} from "./support";

const VPB = "ZZE2E HS VPBank";
const TPB = "ZZE2E HS TPBank";
const SENT = { fullName: "Vũ Thị Gửi Được", className: "10a2", phone: "0977100200" };
const REFUSED = { fullName: "Đặng Văn Lỗi Số", className: "10a2", phone: "0977300400" };
const FIXED_PHONE = "0977300499";

test("Flow 6: worker gửi mã qua Zalo; tin lỗi 3 lần hiện ở Tin Zalo, sửa SĐT, Gửi lại", async ({
  page,
}) => {
  await loginAs(page, "zz_e2e_admin");
  const sent = await apiStudent(page, SENT, [VPB, TPB]);
  const refused = await apiStudent(page, REFUSED, [VPB, TPB]);

  await test.step("Ngân hàng thứ 2 Đạt: tin Zalo mã voucher đang chờ gửi", async () => {
    await apiReview(page, bankOf(sent, VPB).id, "passed");
    await apiReview(page, bankOf(sent, TPB).id, "passed");
    await page.goto(`/customers/${sent.id}`);
    const zalo = page.getByRole("region", { name: "Tin Zalo mã voucher" });
    await expect(zalo).toContainText("Đang gửi");
    await expect(zalo).toContainText("Lần gửi 0/3");
  });

  await test.step("Worker Zalo chạy một vòng: gửi tin, ghi log", async () => {
    await chapter(page, "Worker Zalo chạy một vòng");
    const out = zaloSend();
    const lines = logLines(out, "[zalo-e2e]");
    expect(lines.some((l) => l.includes(`tới ${SENT.phone}`))).toBe(true);
    await note(page, ["Log của worker Zalo:", ...lines.map((l) => l.slice(0, 160))], 4000);
    await page.reload();
    const zalo = page.getByRole("region", { name: "Tin Zalo mã voucher" });
    await expect(zalo).toContainText("Đã gửi");
    await expect(zalo).toContainText("0977 100 200");
  });

  await test.step("Học sinh thứ hai Đạt 2 ngân hàng; Zalo từ chối số nhận tin 3 lần", async () => {
    await apiReview(page, bankOf(refused, VPB).id, "passed");
    await apiReview(page, bankOf(refused, TPB).id, "passed");
    const out = zaloRefused(REFUSED.phone, 3);
    expect(out).toContain("vòng 3: gửi 0, chờ thử lại 0, lỗi 1");
    await note(page, ["Gửi tin cho Đặng Văn Lỗi Số:", ...logLines(out, "[zalo-e2e]")], 4000);
  });

  await test.step("Tin Zalo: sidebar không có số, bảng ghi lỗi và 3/3 lần gửi", async () => {
    await page.reload();
    await expect(page.getByRole("link", { name: /^Tin Zalo/ })).toHaveText("Tin Zalo");
    await openMenu(page, "Tin Zalo");
    await search(page, "Họ tên, SĐT…", "dang van loi so");
    const row = page.getByRole("row", { name: new RegExp(REFUSED.fullName) });
    await expect(row).toContainText("Zalo từ chối số này");
    await expect(row).toContainText("3/3");
    await expect(row).toContainText("0977 300 400");
  });

  await test.step("Sửa SĐT nhận, bấm Gửi lại", async () => {
    await page.getByRole("button", { name: `Gửi lại tin cho ${REFUSED.fullName}` }).click();
    const dialog = page.getByRole("dialog", { name: "Gửi lại tin Zalo" });
    await dialog.getByLabel("SĐT nhận").fill("0977 300 499");
    await dialog.getByRole("button", { name: "Gửi lại" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("row", { name: new RegExp(REFUSED.fullName) })).toContainText(
      "Đang gửi",
    );
  });

  await test.step("Worker gửi lại tới số mới: tin sang Đã gửi", async () => {
    const out = zaloSend();
    expect(out).toContain(`tới ${FIXED_PHONE}`);
    await note(
      page,
      ["Log của worker Zalo:", ...logLines(out, "[zalo-e2e]").map((l) => l.slice(0, 160))],
      4000,
    );
    await page.reload();
    const row = page.getByRole("row", { name: new RegExp(REFUSED.fullName) });
    await expect(row).toContainText("Đã gửi");
    await expect(row).toContainText("0977 300 499");
    await expect(row).toContainText("1/3");
  });
});
