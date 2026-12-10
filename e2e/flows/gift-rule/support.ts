import type { APIRequestContext, Page } from "@playwright/test";
import { VIDEO_SCHOOL } from "../../../scripts/video-data";
import { ADMIN, STUDENT, expect, type Student } from "../support";

export { MB, TPB, adminRequest, look, openCustomer, openTab, show } from "../hoi-dap/support";
export const SPP = "ShopeePay";

export const deviceOf = (s: Student) => ({
  "mgi.schoolId": VIDEO_SCHOOL.id,
  "mgi.profiles": JSON.stringify([{ id: s.id, schoolId: VIDEO_SCHOOL.id, token: s.token }]),
  "mgi.thanksSeen": s.id,
});

// Máy chủ gộp token của cookie với localStorage: bỏ cookie thì trang mở đúng hồ sơ vừa đặt.
export async function openStudent(page: Page, s: Student) {
  await page.context().clearCookies();
  if (page.url().startsWith(STUDENT))
    await page.evaluate((store) => {
      localStorage.clear();
      sessionStorage.clear();
      for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
    }, deviceOf(s));
  else
    await page.addInitScript(
      ({ origin, store }) => {
        if (location.origin === origin && !localStorage.getItem("mgi.profiles"))
          for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
      },
      { origin: STUDENT, store: deviceOf(s) },
    );
  await page.goto(STUDENT);
  await page.waitForLoadState("networkidle");
}

export async function review(
  request: APIRequestContext,
  customerBankId: string,
  result: "passed" | "failed",
  extra: { expected?: "pending" | "failed"; reason?: string } = {},
) {
  const res = await request.post(`${ADMIN}/api/admin/customer-banks/${customerBankId}/review`, {
    headers: { Origin: ADMIN },
    data: { result, expected: extra.expected ?? "pending", reason: extra.reason },
  });
  expect(res.ok(), await res.text()).toBe(true);
}

export async function markBankGiftPaid(
  request: APIRequestContext,
  s: Student,
  customerBankId: string,
) {
  const res = await request.patch(`${ADMIN}/api/admin/customers/${s.id}/gift`, {
    headers: { Origin: ADMIN },
    data: { customerBankId },
  });
  expect(res.ok(), await res.text()).toBe(true);
}

// Ngày theo giờ Việt Nam như máy chủ tính tuổi: năm trừ đi, ngày cộng thêm.
export function vietnamDayShift(years: number, days = 0) {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  const d = new Date(
    Date.UTC(now.getUTCFullYear() - years, now.getUTCMonth(), now.getUTCDate() + days),
  );
  return d.toISOString().slice(0, 10);
}

export const bankRow = (page: Page, name: string) =>
  page
    .getByRole("list", { name: "Ngân hàng đã gửi" })
    .getByRole("listitem")
    .filter({ hasText: name });
