import { inArray, sql } from "drizzle-orm";
import { db } from "./db/client";
import { settings } from "./db/schema";
import { writeAudit } from "./audit";
import { can } from "@/lib/permissions";
import {
  DEFAULT_CONFIRM_MESSAGE,
  DEFAULT_THANKS_TEXT,
  type SettingsValues,
} from "@/lib/settingsForm";
import type { SessionUser } from "@/lib/types";

export const KEY: Record<keyof SettingsValues, string> = {
  zaloTemplateId: "zalo_template_id",
  zaloOaUrl: "zalo_oa_url",
  confirmMessage: "confirm_message",
  zaloUrl: "zalo_url",
  thanksText: "thanks_text",
  voucherValidFor: "voucher_valid_for",
  voucherValidUnit: "voucher_valid_unit",
};
export const DEFAULTS: SettingsValues = {
  zaloTemplateId: "",
  zaloOaUrl: "",
  confirmMessage: DEFAULT_CONFIRM_MESSAGE,
  zaloUrl: "",
  thanksText: DEFAULT_THANKS_TEXT,
  voucherValidFor: "1",
  voucherValidUnit: "year",
};
const FIELDS = Object.keys(KEY) as (keyof SettingsValues)[];

export async function getSettings(): Promise<SettingsValues> {
  // Drizzle parse lại chuỗi jsonb: mã mẫu toàn chữ số đọc ra thành số, số dài bị làm tròn. Đọc chữ thẳng từ Postgres.
  const rows = await db
    .select({ key: settings.key, value: sql<string | null>`${settings.value} #>> '{}'` })
    .from(settings)
    .where(inArray(settings.key, Object.values(KEY)));
  const value = (k: keyof SettingsValues) =>
    rows.find((r) => r.key === KEY[k])?.value ?? DEFAULTS[k];
  return Object.fromEntries(FIELDS.map((k) => [k, value(k)])) as SettingsValues;
}

export async function saveSettings(
  actor: SessionUser,
  values: SettingsValues,
  ip?: string | null,
): Promise<{ ok: true } | { ok: false; message: string; status: 403 }> {
  if (!can(actor, "system"))
    return { ok: false, message: "Chỉ Quản trị sửa được cài đặt.", status: 403 };
  const before = await getSettings();
  await db.transaction(async (tx) => {
    for (const k of FIELDS) {
      await tx
        .insert(settings)
        .values({ key: KEY[k], value: values[k], updatedBy: actor.id, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: settings.key,
          set: { value: values[k], updatedBy: actor.id, updatedAt: new Date() },
        });
    }
    await writeAudit(tx, {
      userId: actor.id,
      action: "save_settings",
      targetType: "settings",
      targetId: "system",
      detail: { before, after: values },
      ip,
    });
  });
  return { ok: true };
}
