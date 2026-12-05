import { and, count, desc, eq, isNull } from "drizzle-orm";
import {
  NOTIFICATION_KIND,
  NOTIFICATION_KINDS,
  NOTIFICATION_PAGE_SIZE,
  type NotificationKind,
  type NotificationRow,
  type NotifyMessage,
} from "@/lib/notifications";
import { customerScope } from "@/lib/permissions";
import type { SessionUser } from "@/lib/types";
import { db } from "./db/client";
import {
  notificationPrefs,
  notifications,
  userManagedBanks,
  userPermissions,
  users,
} from "./db/schema";
import { sendPushToUser } from "./push";

// Người dùng đang hoạt động dựng thành SessionUser để hỏi quyền bằng đúng hàm can của permissions.ts.
async function activeUsers(): Promise<SessionUser[]> {
  const [rows, perms, banks] = await Promise.all([
    db.select().from(users).where(eq(users.active, true)),
    db.select().from(userPermissions),
    db.select().from(userManagedBanks),
  ]);
  return rows.map((u) => ({
    id: u.id,
    username: u.username,
    fullName: u.fullName,
    role: u.role,
    title: u.title,
    phone: u.phone,
    permissions: perms.filter((p) => p.userId === u.id).map((p) => p.permission),
    managedBankIds: banks.filter((b) => b.userId === u.id).map((b) => b.bankId),
  }));
}

// Người nhận một loại theo quyền, bỏ người đã tắt loại đó. Không có dòng trong notification_prefs là bật.
export async function recipientUsers(kind: NotificationKind): Promise<SessionUser[]> {
  const [people, off] = await Promise.all([
    activeUsers(),
    db
      .select({ userId: notificationPrefs.userId })
      .from(notificationPrefs)
      .where(and(eq(notificationPrefs.kind, kind), eq(notificationPrefs.enabled, false))),
  ]);
  const muted = new Set(off.map((r) => r.userId));
  return people.filter((u) => NOTIFICATION_KIND[kind].allow(u) && !muted.has(u.id));
}

export const recipientsFor = async (kind: NotificationKind): Promise<string[]> =>
  (await recipientUsers(kind)).map((u) => u.id);

// Người xem được hồ sơ có một trong các ngân hàng này, cùng luật phạm vi của trang Tin Zalo.
export const seesBanks = (user: SessionUser, bankIds: string[]): boolean => {
  const scope = customerScope(user);
  return scope.all || bankIds.some((id) => scope.bankIds.includes(id));
};

// Ghi dòng trước rồi mới đẩy: đẩy mất được (máy tắt, chưa cấp quyền, iOS huỷ đăng ký) mà mở app vẫn thấy.
// Đẩy hỏng không ném lỗi: dòng đã ghi, worker gọi hàm này không được tưởng cả lượt báo hỏng rồi ghi lần hai.
export async function notifyUsers(
  userIds: readonly string[],
  kind: NotificationKind,
  message: NotifyMessage,
): Promise<number> {
  if (!userIds.length) return 0;
  await db.insert(notifications).values(userIds.map((userId) => ({ userId, kind, ...message })));
  await Promise.all(
    userIds.map((userId) =>
      sendPushToUser(userId, { ...message, tag: `${kind}-${Date.now()}` }).catch(() => undefined),
    ),
  );
  return userIds.length;
}

export async function unreadCount(userId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return row?.value ?? 0;
}

export async function listNotifications(
  userId: string,
  page: number,
): Promise<{ rows: NotificationRow[]; total: number; unread: number }> {
  const mine = eq(notifications.userId, userId);
  const safePage = Math.max(1, Math.trunc(page) || 1);
  const [rows, [total], unread] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(mine)
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(NOTIFICATION_PAGE_SIZE)
      .offset((safePage - 1) * NOTIFICATION_PAGE_SIZE),
    db.select({ value: count() }).from(notifications).where(mine),
    unreadCount(userId),
  ]);
  return {
    rows: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      body: r.body,
      url: r.url,
      at: r.createdAt.toISOString(),
      read: r.readAt !== null,
    })),
    total: total?.value ?? 0,
    unread,
  };
}

// Bỏ trống id là đánh dấu tất cả. user_id luôn nằm trong điều kiện: biết mã dòng của người khác cũng không đọc hộ được.
export async function markRead(userId: string, id?: string) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.userId, userId),
        isNull(notifications.readAt),
        id ? eq(notifications.id, id) : undefined,
      ),
    );
}

export async function readPrefs(userId: string): Promise<Record<NotificationKind, boolean>> {
  const rows = await db
    .select({ kind: notificationPrefs.kind, enabled: notificationPrefs.enabled })
    .from(notificationPrefs)
    .where(eq(notificationPrefs.userId, userId));
  const prefs = Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k, true])) as Record<
    NotificationKind,
    boolean
  >;
  for (const r of rows) prefs[r.kind] = r.enabled;
  return prefs;
}

export async function setPref(userId: string, kind: NotificationKind, enabled: boolean) {
  const updatedAt = new Date();
  await db
    .insert(notificationPrefs)
    .values({ userId, kind, enabled, updatedAt })
    .onConflictDoUpdate({
      target: [notificationPrefs.userId, notificationPrefs.kind],
      set: { enabled, updatedAt },
    });
}
