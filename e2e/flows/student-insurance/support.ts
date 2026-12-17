import type { APIRequestContext } from "@playwright/test";
import { VIDEO_SCHOOL } from "../../../scripts/video-data";
import { ADMIN, apiStudent, expect, videoWorkers } from "../support";
import { MB, TPB, review } from "../gift-rule/support";

export const PRODUCT = "Bảo hiểm tai nạn học sinh 1 năm";

// Mã voucher cấp khi ngân hàng thứ 2 Đạt.
export async function insuredStudent(
  staff: APIRequestContext,
  info: Parameters<typeof apiStudent>[1],
) {
  const student = await apiStudent({ request: staff }, info, [MB, TPB], {
    schoolId: VIDEO_SCHOOL.id,
  });
  for (const b of student.banks) await review(staff, b.id, "passed");
  videoWorkers();
  const list = await staff.get(
    `${ADMIN}/api/admin/vouchers?q=${encodeURIComponent(info.fullName)}`,
  );
  expect(list.ok()).toBe(true);
  return { student, code: (await list.json()).rows[0].code as string };
}
