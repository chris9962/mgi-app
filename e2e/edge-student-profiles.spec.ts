import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { BANK, NAME, SCHOOL } from "../scripts/e2e-data-student";
import { MULTI_PROFILE } from "../src/lib/studentDevice";
import { ADMIN, closeContexts, loginAs } from "./edge-business-support";
import {
  PHONE,
  PHOTO,
  STUDENT,
  apiCreate,
  apiPick,
  info,
  onDevice,
  withEdgeData,
  type ApiStudent,
} from "./edge-student-support";

test.skip(!MULTI_PROFILE, "Nhiều hồ sơ trên một máy đang tắt");
test.use(PHONE);
withEdgeData();
test.afterEach(closeContexts);

const bar = (page: Page) => page.locator("header button[aria-haspopup=dialog]");
const sheet = (page: Page) => page.getByRole("dialog", { name: "Hồ sơ trên máy này" });
const rowOf = (page: Page, name: string) =>
  sheet(page).getByRole("listitem").filter({ hasText: name });

// Máy có sẵn ba hồ sơ: Anh đã chọn P1, P3 (đang ở B3); Huy chưa chọn ngân hàng; Hà ở trường khác.
async function threeProfiles(page: Page, request: APIRequestContext) {
  const a = await apiCreate(request, SCHOOL.photo, info("Trần Minh Anh"));
  await apiPick(request, a, [BANK.p1, BANK.p3]);
  const b = await apiCreate(request, SCHOOL.photo, info("Lê Gia Huy"));
  const c = await apiCreate(request, SCHOOL.long, info("Phạm Thu Hà"));
  const entry = (s: ApiStudent, schoolId: string) => ({ id: s.id, schoolId, token: s.token });
  await onDevice(page, {
    "mgi.schoolId": SCHOOL.photo,
    "mgi.profiles": JSON.stringify([
      entry(a, SCHOOL.photo),
      entry(b, SCHOOL.photo),
      entry(c, SCHOOL.long),
    ]),
  });
  return [a, b, c] as const;
}

test("ba hồ sơ trên một máy: họ tên ở đầu trang, hộp hồ sơ, đổi hồ sơ, tải lại giữ hồ sơ của tab, Thêm hồ sơ vào B1 trường đang mở", async ({
  page,
  request,
}) => {
  await threeProfiles(page, request);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
  await expect(bar(page)).toContainText("Trần Minh Anh");

  await bar(page).click();
  await expect(sheet(page).getByRole("listitem")).toHaveCount(3);
  await expect(rowOf(page, "Trần Minh Anh")).toContainText("Mở tài khoản");
  await expect(rowOf(page, "Lê Gia Huy")).toContainText("Chọn ngân hàng");
  await sheet(page).getByRole("button", { name: "Phạm Thu Hà" }).click();
  await expect(page.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
  await expect(bar(page)).toContainText("Phạm Thu Hà");

  await page.reload();
  await expect(bar(page)).toContainText("Phạm Thu Hà");
  await bar(page).click();
  await expect(sheet(page).getByRole("listitem").first()).toContainText("Phạm Thu Hà");
  await sheet(page).getByRole("button", { name: "Thêm hồ sơ" }).click();
  await expect(page.getByRole("heading", { name: "Thông tin" })).toBeVisible();
  await expect(bar(page)).toContainText("Hồ sơ mới");
  await expect(bar(page)).toContainText(NAME.schoolLong);
  await expect(page.getByLabel("Họ và tên", { exact: true })).toHaveValue("");
});

test("hai tab hai hồ sơ: chọn ngân hàng ở tab của Huy chỉ ghi vào hồ sơ Huy, tab của Anh giữ hồ sơ Anh", async ({
  page,
  request,
}) => {
  const [a, b] = await threeProfiles(page, request);
  await page.goto("/");
  await expect(bar(page)).toContainText("Trần Minh Anh");

  const other = await page.context().newPage();
  await other.goto("/");
  await bar(other).click();
  await sheet(other).getByRole("button", { name: "Lê Gia Huy" }).click();
  await expect(other.getByRole("heading", { name: "Chọn ngân hàng" })).toBeVisible();
  await other.getByRole("button", { name: NAME.p1 }).click();
  await other.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(other.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();

  expect((await b.me()).banks.map((x) => x.name)).toEqual([NAME.p1]);
  expect((await a.me()).banks.map((x) => x.name).sort()).toEqual([NAME.p1, NAME.p3].sort());
  await page.reload();
  await expect(bar(page)).toContainText("Trần Minh Anh");
  await expect(bar(other)).toContainText("Lê Gia Huy");
});

test("ảnh đang tải lên thì họ tên ở đầu trang bị khoá, tải xong thì mở lại", async ({
  page,
  request,
}) => {
  await threeProfiles(page, request);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Mở tài khoản" })).toBeVisible();
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/api/customers/me/photos", async (route) => {
    await held;
    await route.continue();
  });
  await page
    .getByRole("tabpanel")
    .getByLabel(/: chọn ảnh$/)
    .first()
    .setInputFiles(PHOTO);
  await expect(page.getByText("Đang tải ảnh")).toBeVisible();
  await expect(bar(page)).toBeDisabled();
  release();
  await expect(page.getByText("Đang tải ảnh")).toHaveCount(0);
  await expect(bar(page)).toBeEnabled();
});

test("nhân viên đăng xuất hồ sơ đang mở: web bỏ đúng hồ sơ đó và mở hộp hồ sơ", async ({
  page,
  request,
  browser,
}) => {
  const [a, b] = await threeProfiles(page, request);
  await page.goto("/");
  await expect(bar(page)).toContainText("Trần Minh Anh");

  const staff = await loginAs(browser, "zz_e2e_admin");
  const res = await staff.request.delete(`${ADMIN}/api/admin/customers/${a.id}/session`, {
    headers: { Origin: ADMIN },
  });
  expect(res.status(), await res.text()).toBe(204);

  await page.reload();
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).getByRole("listitem")).toHaveCount(2);
  await expect(rowOf(page, "Trần Minh Anh")).toHaveCount(0);
  await expect(bar(page)).toContainText("Lê Gia Huy");
  expect((await b.me()).customer.fullName).toBe("Lê Gia Huy");
});

test("Xoá khỏi máy: hỏi lại, bỏ hồ sơ khỏi máy, tải lại trang không hiện lại, token của hồ sơ đó hết hiệu lực", async ({
  page,
  request,
}) => {
  const [, b] = await threeProfiles(page, request);
  await page.goto("/");
  await bar(page).click();
  await rowOf(page, "Lê Gia Huy").getByRole("button", { name: "Xoá khỏi máy" }).click();
  const confirm = page.getByRole("dialog", { name: "Xoá khỏi máy" });
  await expect(confirm).toContainText("Xoá hồ sơ Lê Gia Huy khỏi máy này?");
  await confirm.getByRole("button", { name: "Xoá khỏi máy" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(rowOf(page, "Lê Gia Huy")).toHaveCount(0);
  await expect(sheet(page).getByRole("listitem")).toHaveCount(2);

  await page.reload();
  await bar(page).click();
  await expect(sheet(page).getByRole("listitem")).toHaveCount(2);
  await expect(rowOf(page, "Lê Gia Huy")).toHaveCount(0);
  const me = await request.get(`${STUDENT}/api/customers/me`, { headers: b.auth });
  expect(me.status()).toBe(401);
});
