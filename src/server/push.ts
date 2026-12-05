import { and, eq, inArray } from "drizzle-orm";
import webpush from "web-push";
import { db } from "./db/client";
import { pushSubscriptions } from "./db/schema";

// Web Push chép mgst-app: một bộ khoá VAPID cho iPhone, Android và máy tính. iPhone chỉ nhận khi đã thêm trang vào Màn hình chính.
const SUBJECT = process.env.VAPID_SUBJECT || "mailto:admin@mgst.com.vn";

export type PushMessage = { title: string; body: string; url?: string; tag?: string };

// Trả null khi chưa đặt khoá: máy chưa cấu hình vẫn chạy được mọi thứ khác.
function readVapid(): { publicKey: string; privateKey: string } | null {
  const publicKey = (process.env.VAPID_PUBLIC_KEY ?? "").trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY ?? "").trim();
  return publicKey && privateKey ? { publicKey, privateKey } : null;
}

export const pushConfigured = (): boolean => readVapid() !== null;

// Thiếu khoá riêng thì không trả khoá công khai: cho trình duyệt đăng ký chỉ thêm dòng không gửi được.
export const vapidPublicKey = (): string => readVapid()?.publicKey ?? "";

export type SubscriptionInput = {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string;
};

// Ghi đè theo endpoint: trình duyệt trả lại chuỗi cũ cho cùng máy. Máy dùng chung đổi người thì thông báo theo người mới.
export async function savePushSubscription(userId: string, input: SubscriptionInput) {
  const now = new Date();
  const values = {
    userId,
    p256dh: input.p256dh,
    auth: input.auth,
    userAgent: input.userAgent.slice(0, 300),
    lastSeenAt: now,
  };
  await db
    .insert(pushSubscriptions)
    .values({ ...values, endpoint: input.endpoint })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: values });
}

export async function removePushSubscription(userId: string, endpoint: string) {
  await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)));
}

export type PushResult = { sent: number; removed: number; failed: number };

// 404 và 410 là đăng ký đã chết nên xoá ngay; 429 và 5xx là sự cố tạm của dịch vụ đẩy nên giữ lại.
export async function sendPushToUser(userId: string, message: PushMessage): Promise<PushResult> {
  const vapid = readVapid();
  if (!vapid) return { sent: 0, removed: 0, failed: 0 };
  webpush.setVapidDetails(SUBJECT, vapid.publicKey, vapid.privateKey);

  const rows = await db
    .select({
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
    })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));

  const payload = JSON.stringify(message);
  const dead: string[] = [];
  let sent = 0;
  let failed = 0;
  await Promise.all(
    rows.map(async (row) => {
      try {
        await webpush.sendNotification(
          { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
          payload,
        );
        sent += 1;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) dead.push(row.endpoint);
        else failed += 1;
      }
    }),
  );
  if (dead.length)
    await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.endpoint, dead));
  return { sent, removed: dead.length, failed };
}
