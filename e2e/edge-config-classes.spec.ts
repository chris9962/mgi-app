import { expect, test, type Page } from "@playwright/test";
import { api, apiLogin, asUser, createSchool, createUser, open } from "./edge-config-support";
import { ORIGIN, PHONE, STUDENT, apiCreate, fromDevice, info } from "./edge-student-support";

const rows = (page: Page) => page.locator("tbody tr");

async function createClass(admin: Page, schoolId: string, name: string): Promise<string> {
  const r = await api(admin, "POST", `/api/admin/schools/${schoolId}/classes`, { name });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return (r.body as { id: string }).id;
}

test("Lớp: tên trường mở trang lớp, cột Lớp đếm cả lớp đã đóng; bấm Tạo lớp hai lần chỉ tạo một lớp; tên trùng khác hoa thường báo ở ô Tên lớp", async ({
  page,
}) => {
  await apiLogin(page, "zz_e2e_admin");
  const id = await createSchool(page, "ZZE2E Lớp Nguyễn Du");
  await open(page, `/schools?${new URLSearchParams({ q: "ZZE2E Lớp Nguyễn Du" })}`);
  await expect(
    page
      .getByRole("row", { name: /ZZE2E Lớp Nguyễn Du/ })
      .getByRole("cell")
      .nth(3),
  ).toHaveText("0");
  await page.getByRole("link", { name: "ZZE2E Lớp Nguyễn Du" }).click();
  await expect(page).toHaveURL(new RegExp(`/schools/${id}$`));
  await expect(page.getByRole("heading", { name: "ZZE2E Lớp Nguyễn Du" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Chưa có lớp nào." })).toBeVisible();

  let posts = 0;
  await page.route(`**/api/admin/schools/${id}/classes`, async (route) => {
    if (route.request().method() === "POST") posts++;
    await new Promise((r) => setTimeout(r, 600));
    await route.continue();
  });
  await page.getByRole("button", { name: "Thêm lớp" }).click();
  const add = page.getByRole("dialog", { name: "Thêm lớp" });
  await add.getByLabel("Tên lớp").fill("  10A1  ");
  await add.getByRole("button", { name: "Tạo lớp" }).dblclick();
  await expect(add).toBeHidden();
  expect(posts).toBe(1);
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByRole("cell", { name: "10A1", exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: /10A1/ })).toContainText("Nhân viên");

  await page.getByRole("button", { name: "Thêm lớp" }).click();
  await add.getByLabel("Tên lớp").fill("10a1");
  await add.getByRole("button", { name: "Tạo lớp" }).click();
  await expect(add.getByText("Tên lớp đã có trong trường này.")).toBeVisible();
  await add.getByRole("button", { name: "Huỷ" }).click();
  await page.unroute(`**/api/admin/schools/${id}/classes`);

  await page
    .getByRole("row", { name: /10A1/ })
    .getByRole("button", { name: "Đóng", exact: true })
    .click();
  const confirm = page.getByRole("dialog", { name: "Đóng lớp" });
  await expect(confirm).toContainText("Đóng 10A1?");
  await confirm.getByRole("button", { name: "Đóng", exact: true }).last().click();
  await expect(page.getByRole("row", { name: /10A1/ })).toContainText("Đã đóng");

  await page.getByRole("link", { name: "Trường" }).click();
  await open(page, `/schools?${new URLSearchParams({ q: "ZZE2E Lớp Nguyễn Du" })}`);
  await expect(
    page
      .getByRole("row", { name: /ZZE2E Lớp Nguyễn Du/ })
      .getByRole("cell")
      .nth(3),
  ).toHaveText("1");
});

test("Lớp: 16 lớp chia 15 và 1; tìm theo tên lớp, tìm không ra; mã lớp sai dạng hay không có trả 404; không có quyền Trường thì API lớp 403", async ({
  browser,
}) => {
  const admin = await asUser(browser, "zz_e2e_admin");
  const id = await createSchool(admin, "ZZE2E Lớp phân trang");
  const classIds: string[] = [];
  for (let i = 1; i <= 16; i++)
    classIds.push(await createClass(admin, id, `Lớp ${String(i).padStart(2, "0")}`));
  await open(admin, `/schools/${id}`);
  await expect(rows(admin)).toHaveCount(15);
  await open(admin, `/schools/${id}?page=2`);
  await expect(rows(admin)).toHaveCount(1);
  await open(admin, `/schools/${id}?${new URLSearchParams({ q: "lop 07" })}`);
  await expect(rows(admin)).toHaveCount(1);
  await open(admin, `/schools/${id}?${new URLSearchParams({ q: "khongkhop" })}`);
  await expect(admin.getByRole("cell", { name: "Không có lớp khớp từ khoá." })).toBeVisible();

  const missing = "00000000-0000-4000-8000-00000000c0de";
  for (const bad of ["abc", missing]) {
    expect([bad, (await admin.goto(`/schools/${bad}`))?.status()]).toEqual([bad, 404]);
    for (const [method, url, body] of [
      ["POST", `/api/admin/schools/${bad}/classes`, { name: "10A1" }],
      ["POST", `/api/admin/classes/${bad}/active`, { active: false }],
      ["GET", `/api/admin/classes/${bad}/qr`, undefined],
      ["PATCH", `/api/admin/classes/${bad}`, { name: "10A1" }],
      ["DELETE", `/api/admin/classes/${bad}`, undefined],
    ] as const)
      expect([bad, url, (await api(admin, method, url, body)).status]).toEqual([bad, url, 404]);
  }

  const none = await asUser(browser, "zz_e2e_noperm");
  const [first] = classIds;
  expect((await api(none, "POST", `/api/admin/schools/${id}/classes`, { name: "X" })).status).toBe(
    403,
  );
  expect(
    (await api(none, "POST", `/api/admin/classes/${first}/active`, { active: false })).status,
  ).toBe(403);
  expect((await api(none, "GET", `/api/admin/classes/${first}/qr`)).status).toBe(403);
  expect((await api(none, "PATCH", `/api/admin/classes/${first}`, { name: "X" })).status).toBe(403);
  expect((await api(none, "DELETE", `/api/admin/classes/${first}`)).status).toBe(403);

  const u = await createUser(admin, {
    fullName: "E2E C Chỉ trường",
    username: "zz_e2e_c_chitruong",
    permissions: ["schools"],
  });
  const staff = await asUser(browser, "zz_e2e_c_chitruong", u.password);
  const res = await staff.request.get(`/api/admin/classes/${first}/qr`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/png");
  expect(res.headers()["content-disposition"]).toBe(
    'attachment; filename="qr-ZZE2E-Lop-phan-trang-Lop-01.png"',
  );
});

test("Lớp: học sinh mở QR lớp thì bước 1 không có ô Đơn vị, tải lại vẫn ẩn, hồ sơ có Đơn vị là tên lớp; QR trường cũng không có ô; lớp đã đóng hiện màn Lớp đã đóng", async ({
  browser,
}) => {
  const admin = await asUser(browser, "zz_e2e_admin");
  const schoolId = await createSchool(admin, "ZZE2E Lớp học sinh");
  const open10 = await createClass(admin, schoolId, "10A9");
  const closed = await createClass(admin, schoolId, "12A9");
  expect(
    (await api(admin, "POST", `/api/admin/classes/${closed}/active`, { active: false })).status,
  ).toBe(204);

  const student = await browser.newPage(PHONE);
  await student.goto(`/c/${open10}`);
  await expect(student.getByRole("heading", { name: "Thông tin" })).toBeVisible();
  await expect(student.getByLabel("Đơn vị: Ấp | lớp")).toHaveCount(0);
  await student.reload();
  await expect(student.getByRole("heading", { name: "Thông tin" })).toBeVisible();
  await expect(student.getByLabel("Đơn vị: Ấp | lớp")).toHaveCount(0);
  await student.getByLabel("Họ và tên", { exact: true }).fill("ZZE2E Học Sinh Lớp");
  await student.getByLabel("Ngày sinh").fill("01/01/2000");
  await student.getByLabel("SĐT", { exact: true }).fill(`0922${String(Date.now()).slice(-6)}`);
  await student.getByRole("checkbox", { name: "Đồng ý" }).check();
  await student.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(student.getByRole("heading", { name: "Thông tin" })).toBeHidden();
  expect((await (await fromDevice(student)).me()).customer.className).toBe("10A9");

  const other = await browser.newPage(PHONE);
  await other.goto(`/t/${schoolId}`);
  await expect(other.getByRole("heading", { name: "Thông tin" })).toBeVisible();
  await expect(other.getByLabel("Đơn vị: Ấp | lớp")).toHaveCount(0);
  await other.goto(`/c/${closed}`);
  await expect(other.getByRole("heading", { name: "Lớp đã đóng" })).toBeVisible();
});

test("Lớp: hồ sơ gửi Đơn vị thì vào lớp cùng tên hay lớp mới nguồn Hồ sơ, Đơn vị là lớp đã đóng thì máy chủ từ chối; hồ sơ khai ở QR trường đếm ở dòng Không có; lớp có hồ sơ không có nút Sửa, Xoá; xoá lớp trống; lọc Nguồn", async ({
  browser,
  request,
}) => {
  const admin = await asUser(browser, "zz_e2e_admin");
  const schoolId = await createSchool(admin, "ZZE2E Lớp tự tạo");
  const inUse = await createClass(admin, schoolId, "10A9");
  const closed = await createClass(admin, schoolId, "12A9");
  expect(
    (await api(admin, "POST", `/api/admin/classes/${closed}/active`, { active: false })).status,
  ).toBe(204);
  await createClass(admin, schoolId, "11A9");

  // Bước 1 không có ô Đơn vị (chốt 2026-12-24): Đơn vị của hồ sơ mới chỉ còn đi qua API.
  const unitOf = async (unit: string, name: string) =>
    (await (await apiCreate(request, schoolId, info(name, { className: unit }))).me()).customer
      .className;
  expect(await unitOf("  10a9 ", "ZZE2E Học Sinh Một")).toBe("10A9");
  expect(await unitOf("Ấp  3", "ZZE2E Học Sinh Hai")).toBe("Ấp 3");
  const refused = await request.post(`${STUDENT}/api/customers`, {
    headers: ORIGIN,
    data: { schoolId, ...info("ZZE2E Học Sinh Bốn", { className: "12a9" }), consent: true },
  });
  expect(refused.status()).toBe(409);
  expect(await refused.json()).toMatchObject({ message: "Lớp đã đóng.", field: "className" });

  const student = await browser.newPage(PHONE);
  await student.goto(`/t/${schoolId}`);
  await student.getByLabel("Họ và tên", { exact: true }).fill("ZZE2E Học Sinh Ba");
  await student.getByLabel("Ngày sinh").fill("01/01/2000");
  await student.getByLabel("SĐT", { exact: true }).fill(`0923${String(Date.now()).slice(-6)}`);
  await student.getByRole("checkbox", { name: "Đồng ý" }).check();
  await student.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(student.getByRole("heading", { name: "Thông tin" })).toBeHidden();
  expect((await (await fromDevice(student)).me()).customer.className).toBe("");

  await open(admin, `/schools/${schoolId}`);
  const row10 = admin.getByRole("row", { name: /10A9/ });
  await expect(row10).toContainText("Nhân viên");
  await expect(row10.getByRole("cell").nth(2)).toHaveText("1");
  await expect(row10.getByRole("button", { name: "Sửa lớp 10A9" })).toHaveCount(0);
  await expect(row10.getByRole("button", { name: "Xoá lớp 10A9" })).toHaveCount(0);
  await expect(admin.getByRole("row", { name: /Ấp 3/ })).toContainText("Hồ sơ");
  await expect(rows(admin).last().getByRole("cell").first()).toHaveText("Không có");
  await expect(rows(admin).last().getByRole("cell").nth(2)).toHaveText("1");

  await open(admin, `/schools/${schoolId}?source=profile`);
  await expect(rows(admin)).toHaveCount(1);
  await expect(admin.getByRole("row", { name: /Ấp 3/ })).toBeVisible();
  await open(admin, `/schools/${schoolId}`);

  await admin.getByRole("button", { name: "Xoá lớp 11A9" }).click();
  const confirm = admin.getByRole("dialog", { name: "Xoá lớp" });
  await expect(confirm).toContainText("Xoá 11A9?");
  await confirm.getByRole("button", { name: "Xoá lớp" }).click();
  await expect(admin.getByRole("row", { name: /11A9/ })).toHaveCount(0);

  for (const [method, body, message] of [
    ["DELETE", undefined, "Lớp đã có hồ sơ, không xoá được."],
    ["PATCH", { name: "10B9" }, "Lớp đã có hồ sơ, không sửa được tên."],
  ] as const)
    expect(await api(admin, method, `/api/admin/classes/${inUse}`, body)).toEqual({
      status: 409,
      body: { message },
    });
});
