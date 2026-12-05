import { eq, inArray } from "drizzle-orm";
import { orderMessage, zaloMessage, type OrderNotice, type ZaloNotice } from "@/lib/notifications";
import { db } from "./db/client";
import { customerBanks, customers, zaloMessages } from "./db/schema";
import { notifyUsers, recipientsFor, recipientUsers, seesBanks } from "./notifications";
import type { PviNotices } from "./pvi/worker";

// Gọi sau khi đơn đã ghi trạng thái mới: bấm vào thông báo thì đơn đã ở Chờ làm tay.
export const notifyManualOrders = async (orders: OrderNotice[]): Promise<number> =>
  notifyUsers(
    await recipientsFor("order_manual"),
    "order_manual",
    orderMessage("order_manual", orders, "/insurance?status=manual_queued"),
  );

export async function notifyPviRound(notices: PviNotices): Promise<string[]> {
  const lines: string[] = [];
  if (notices.manual.length) {
    const sent = await notifyManualOrders(notices.manual);
    lines.push(`báo ${notices.manual.length} đơn làm tay cho ${sent} người`);
  }
  if (notices.callFailed.length) {
    const sent = await notifyUsers(
      await recipientsFor("pvi_call_failed"),
      "pvi_call_failed",
      orderMessage("pvi_call_failed", notices.callFailed, "/insurance"),
    );
    lines.push(`báo ${notices.callFailed.length} đơn gọi PVI hỏng cho ${sent} người`);
  }
  return lines;
}

// Mỗi người chỉ nhận tin của hồ sơ mình xem được ở trang Tin Zalo, gộp thành một thông báo.
export async function notifyZaloFailed(ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const rows = await db
    .select({
      customerId: zaloMessages.customerId,
      fullName: customers.fullName,
      error: zaloMessages.error,
    })
    .from(zaloMessages)
    .innerJoin(customers, eq(customers.id, zaloMessages.customerId))
    .where(inArray(zaloMessages.id, ids));
  const banks = await db
    .select({ customerId: customerBanks.customerId, bankId: customerBanks.bankId })
    .from(customerBanks)
    .where(
      inArray(
        customerBanks.customerId,
        rows.map((r) => r.customerId),
      ),
    );
  const items = rows.map((r) => ({
    notice: { fullName: r.fullName, error: r.error } satisfies ZaloNotice,
    bankIds: banks.filter((b) => b.customerId === r.customerId).map((b) => b.bankId),
  }));
  let sent = 0;
  for (const user of await recipientUsers("zalo_failed")) {
    const mine = items.filter((i) => seesBanks(user, i.bankIds)).map((i) => i.notice);
    if (mine.length) sent += await notifyUsers([user.id], "zalo_failed", zaloMessage(mine));
  }
  return sent;
}
