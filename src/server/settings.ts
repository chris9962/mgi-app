import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { db } from "./db/client";
import { insuranceOrderEvents, insuranceOrders, settings } from "./db/schema";
import { writeAudit } from "./audit";
import { notifyManualOrders } from "./workerNotices";
import type { Tx } from "./photoChecks";
import { INSURANCE_PRODUCTS, PRODUCT_SHORT, type InsuranceProduct } from "@/lib/insurance";
import type { OrderNotice } from "@/lib/notifications";
import { can } from "@/lib/permissions";
import {
  DEFAULT_CONFIRM_MESSAGE,
  DEFAULT_THANKS_TEXT,
  PVI_ROUTE_FIELD,
  PVI_ROUTES,
  type PviRoute,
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
  pviRouteMotorbike: "pvi_route_motorbike",
  pviRouteElectric: "pvi_route_electric",
  pviRouteStudent: "pvi_route_student",
};
export const DEFAULTS: SettingsValues = {
  zaloTemplateId: "",
  zaloOaUrl: "",
  confirmMessage: DEFAULT_CONFIRM_MESSAGE,
  zaloUrl: "",
  thanksText: DEFAULT_THANKS_TEXT,
  voucherValidFor: "1",
  voucherValidUnit: "year",
  pviRouteMotorbike: "api",
  pviRouteElectric: "api",
  pviRouteStudent: "manual",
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

export type PviRoutes = Record<InsuranceProduct, PviRoute>;

// Đọc trước khi mở transaction tạo đơn: xin thêm kết nối bên trong transaction thì nhiều lượt tạo đơn cùng lúc dùng hết pool.
export async function getPviRoutes(): Promise<PviRoutes> {
  const s = await getSettings();
  const read = (p: InsuranceProduct): PviRoute => {
    const v = s[PVI_ROUTE_FIELD[p]];
    return (PVI_ROUTES as readonly string[]).includes(v) ? v : DEFAULTS[PVI_ROUTE_FIELD[p]];
  };
  return Object.fromEntries(INSURANCE_PRODUCTS.map((p) => [p, read(p)])) as PviRoutes;
}

export const pviOffNote = (product: InsuranceProduct) =>
  `API PVI đang tắt cho ${PRODUCT_SHORT[product]}`;

// Chỉ lúc tắt: đơn Đang tạo để worker gửi xong; bật lại không tự gửi đơn làm tay vì nhân viên có thể đang lập đơn trên cổng PVI.
export async function moveQueuedToManual(
  tx: Tx,
  userId: string | null,
  product: InsuranceProduct,
  scope?: SQL,
): Promise<OrderNotice[]> {
  const moved = await tx
    .update(insuranceOrders)
    .set({ status: "manual_queued", handledBy: null, updatedAt: new Date() })
    .where(and(eq(insuranceOrders.status, "queued"), eq(insuranceOrders.product, product), scope))
    .returning({
      id: insuranceOrders.id,
      code: insuranceOrders.code,
      pviSentAt: insuranceOrders.pviSentAt,
    });
  const notices = moved.map((o) => ({
    id: o.id,
    code: o.code,
    note: `Tắt API PVI, chuyển sang làm tay${o.pviSentAt ? ". Đơn CÓ THỂ đã có trên PVI từ lượt gửi trước, tra PVI trước khi làm tay." : ""}`,
  }));
  if (notices.length)
    await tx.insert(insuranceOrderEvents).values(
      notices.map((o) => ({
        orderId: o.id,
        fromStatus: "queued" as const,
        toStatus: "manual_queued" as const,
        userId,
        note: o.note,
      })),
    );
  return notices;
}

export async function saveSettings(
  actor: SessionUser,
  values: SettingsValues,
  ip?: string | null,
): Promise<
  | { ok: true; moved: Partial<Record<InsuranceProduct, number>> }
  | { ok: false; message: string; status: 403 }
> {
  if (!can(actor, "system"))
    return { ok: false, message: "Chỉ Quản trị sửa được cài đặt.", status: 403 };
  const before = await getSettings();
  const turnedOff = INSURANCE_PRODUCTS.filter(
    (p) => before[PVI_ROUTE_FIELD[p]] === "api" && values[PVI_ROUTE_FIELD[p]] === "manual",
  );
  const moved: Partial<Record<InsuranceProduct, number>> = {};
  const notices: OrderNotice[] = [];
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
    for (const p of turnedOff) {
      const own = await moveQueuedToManual(tx, actor.id, p);
      if (own.length) moved[p] = own.length;
      notices.push(...own);
    }
    const codes = notices.map((o) => o.code);
    await writeAudit(tx, {
      userId: actor.id,
      action: "save_settings",
      targetType: "settings",
      targetId: "system",
      detail: { before, after: values, ...(codes.length ? { movedToManual: codes } : {}) },
      ip,
    });
  });
  if (notices.length) await notifyManualOrders(notices);
  return { ok: true, moved };
}
