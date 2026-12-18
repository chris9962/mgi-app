import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import { cleanTestUsers, makeActor } from "./helpers";
import { db } from "../../src/server/db/client";
import { auditLog, settings } from "../../src/server/db/schema";
import { getSettings, KEY, saveSettings } from "../../src/server/settings";
import { DEFAULT_CONFIRM_MESSAGE, DEFAULT_THANKS_TEXT } from "../../src/lib/settingsForm";
import type { SessionUser } from "../../src/lib/types";

const KEYS = Object.values(KEY);
const EMPTY = {
  zaloTemplateId: "",
  zaloOaUrl: "",
  confirmMessage: DEFAULT_CONFIRM_MESSAGE,
  zaloUrl: "",
  thanksText: DEFAULT_THANKS_TEXT,
  voucherValidFor: "1",
  voucherValidUnit: "year" as const,
  pviRouteMotorbike: "api" as const,
  pviRouteElectric: "api" as const,
  pviRouteStudent: "manual" as const,
};
let admin: SessionUser;
let manager: SessionUser;
let saved: { key: string; value: unknown }[] = [];

beforeAll(async () => {
  await cleanTestUsers();
  // Giữ cài đặt thật của DB local, trả lại sau khi test.
  saved = await db
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(inArray(settings.key, KEYS));
  await db.delete(settings).where(inArray(settings.key, KEYS));
  admin = await makeActor("settings_admin", "admin");
  manager = await makeActor("settings_manager", "manager");
});
afterAll(async () => {
  await db.delete(settings).where(inArray(settings.key, KEYS));
  if (saved.length) await db.insert(settings).values(saved);
  await cleanTestUsers();
});

// Mỗi ca bắt đầu từ giá trị mặc định.
beforeEach(async () => {
  await db.delete(settings).where(inArray(settings.key, KEYS));
});

describe("cài đặt", () => {
  test("chưa lưu thì trả mặc định: tai nạn học sinh làm tay, hai loại kia gửi API", async () => {
    expect(await getSettings()).toEqual(EMPTY);
  });

  test("Quản trị lưu rồi đọc lại được, ghi audit_log", async () => {
    const values = {
      zaloTemplateId: "00123456789012345678",
      zaloOaUrl: "https://zalo.me/1234567890",
      confirmMessage: "Tôi mua bảo hiểm, mã {MA_VOUCHER}",
      zaloUrl: "https://zalo.me/0900000000",
      thanksText: "Cảm ơn",
      voucherValidFor: "6",
      voucherValidUnit: "month" as const,
      pviRouteMotorbike: "manual" as const,
      pviRouteElectric: "api" as const,
      pviRouteStudent: "api" as const,
    };
    // Bắt đầu từ Làm tay cả 3 loại: lưu không tắt API loại nào, nên không chuyển đơn Chờ tạo thật của DB local.
    await db.insert(settings).values(
      [KEY.pviRouteMotorbike, KEY.pviRouteElectric, KEY.pviRouteStudent].map((key) => ({
        key,
        value: "manual",
      })),
    );
    expect(await saveSettings(admin, values)).toEqual({ ok: true, moved: {} });
    expect(await getSettings()).toEqual(values);
    const rows = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.userId, admin.id), eq(auditLog.action, "save_settings")));
    expect(rows).toHaveLength(1);
  });

  test("Quản lý không lưu được", async () => {
    expect((await saveSettings(manager, EMPTY)).ok).toBe(false);
  });

  // Form đã chặn hai ký tự này; máy chủ vẫn phải lưu được nếu chúng lọt qua, vì Postgres từ chối cả hai trong jsonb và trả lỗi 500.
  test("giá trị có NUL hay nửa cặp surrogate lọt qua form vẫn lưu được, ký tự hỏng thành U+FFFD ở cài đặt và audit_log", async () => {
    const values = {
      ...EMPTY,
      confirmMessage: "Ma \ud83c {MA_VOUCHER}\u0000",
      zaloUrl: "https://zalo.me/\udf93",
    };
    const clean = {
      ...EMPTY,
      confirmMessage: "Ma \ufffd {MA_VOUCHER}\ufffd",
      zaloUrl: "https://zalo.me/\ufffd",
    };
    expect(await saveSettings(admin, values)).toEqual({ ok: true, moved: {} });
    expect(await getSettings()).toEqual(clean);
    const rows = await db
      .select({ detail: auditLog.detail })
      .from(auditLog)
      .where(and(eq(auditLog.userId, admin.id), eq(auditLog.action, "save_settings")));
    expect(rows.map((r) => (r.detail as { after: unknown }).after)).toContainEqual(clean);
  });
});
