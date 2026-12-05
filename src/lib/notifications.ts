import { z } from "zod";
import { formatDateTime } from "./dates";
import { can } from "./permissions";
import type { SessionUser } from "./types";

export const NOTIFICATION_KINDS = [
  "order_manual",
  "pvi_call_failed",
  "certificate_overdue",
  "worker_down",
  "zalo_failed",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export type NotificationGroup = "insurance" | "system";

export const NOTIFICATION_GROUP_LABEL: Record<NotificationGroup, string> = {
  insurance: "Bảo hiểm",
  system: "Hệ thống",
};

// Thứ tự trong bảng là thứ tự công tắc trên trang Cá nhân.
export const NOTIFICATION_KIND: Record<
  NotificationKind,
  { label: string; title: string; group: NotificationGroup; allow: (u: SessionUser) => boolean }
> = {
  order_manual: {
    label: "Đơn cần làm tay",
    title: "Đơn cần làm tay",
    group: "insurance",
    allow: (u) => can(u, "insurance"),
  },
  pvi_call_failed: {
    label: "Gọi PVI không được",
    title: "Gọi PVI không được",
    group: "system",
    allow: (u) => can(u, "system"),
  },
  certificate_overdue: {
    label: "Đơn chờ giấy chứng nhận quá lâu",
    title: "Đơn chờ giấy chứng nhận quá lâu",
    group: "system",
    allow: (u) => can(u, "system"),
  },
  worker_down: {
    label: "Worker không chạy",
    title: "Worker không chạy",
    group: "system",
    allow: (u) => can(u, "system"),
  },
  // Cùng quyền trang Tin Zalo; nơi gửi còn lọc theo phạm vi hồ sơ của từng người.
  zalo_failed: {
    label: "Tin Zalo cho phụ huynh lỗi",
    title: "Tin Zalo cho phụ huynh lỗi",
    group: "system",
    allow: (u) => can(u, "customers"),
  },
};

export const kindsFor = (user: SessionUser): NotificationKind[] =>
  NOTIFICATION_KINDS.filter((k) => NOTIFICATION_KIND[k].allow(user));

// Chép mgst-app: báo ở 10 phút, nhắc ở 15 phút.
export const CERT_WARN_MINUTES = 10;
export const CERT_REMIND_MINUTES = 15;
export const WORKER_COOLDOWN_MINUTES = 30;

export type NotifyMessage = { title: string; body: string; url: string };

export type NotificationRow = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  url: string;
  at: string;
  read: boolean;
};

export const NOTIFICATION_PAGE_SIZE = 15;

const SHOWN = 5;
export const listOf = (items: string[], unit: string): string =>
  items.slice(0, SHOWN).join(", ") +
  (items.length > SHOWN ? ` và ${items.length - SHOWN} ${unit} nữa` : "");

export type OrderNotice = { id: string; code: string; note: string };

// Một vòng worker nhiều đơn cùng loại thì gộp một thông báo: 20 đơn lỗi cùng lúc không gửi 20 tin.
export function orderMessage(
  kind: "order_manual" | "pvi_call_failed",
  orders: OrderNotice[],
  listUrl: string,
): NotifyMessage {
  const title = NOTIFICATION_KIND[kind].title;
  if (orders.length === 1) {
    const [o] = orders;
    return { title, body: `${o.code} - ${o.note}`, url: `/insurance/${o.id}` };
  }
  return {
    title,
    body: `${orders.length} đơn: ${listOf(
      orders.map((o) => o.code),
      "đơn",
    )}`,
    url: listUrl,
  };
}

export function certificateMessage(groups: { mark: number; codes: string[] }[]): NotifyMessage {
  return {
    title: NOTIFICATION_KIND.certificate_overdue.title,
    body: groups
      .map(
        (g) =>
          `${g.codes.length} đơn chờ giấy chứng nhận quá ${g.mark} phút: ${listOf(g.codes, "đơn")}`,
      )
      .join(". "),
    url: "/insurance?status=awaiting_certificate",
  };
}

export type WorkerState = {
  id: string;
  status: string;
  restarts: number;
  finishedAt: string;
} | null;

const WORKER_LABEL: Record<string, string> = {
  "mgi-bank-pvi": "Worker PVI",
  "mgi-bank-zalo": "Worker Zalo",
};

function since(finishedAt: string, now: Date): string {
  const at = new Date(finishedAt);
  // Docker ghi 0001-01-01 khi container chưa dừng lần nào.
  if (Number.isNaN(at.getTime()) || at.getFullYear() < 2000) return "";
  const full = formatDateTime(at);
  return ` từ ${full.slice(0, 10) === formatDateTime(now).slice(0, 10) ? full.slice(11) : full}`;
}

// Phải xét cả số lần khởi động lại: worker thoát ngay sau khi lên thì vòng đo có thể rơi đúng giây nó đang running.
export function workerProblem(
  name: string,
  state: WorkerState,
  restarted: number,
  now: Date,
): string | null {
  const label = WORKER_LABEL[name] ?? name;
  if (!state) return `${label} không có container`;
  if (state.status === "restarting") return `${label} đang khởi động lại liên tục`;
  if (state.status !== "running") return `${label} không chạy${since(state.finishedAt, now)}`;
  if (restarted > 0) return `${label} vừa khởi động lại ${restarted} lần`;
  return null;
}

export const workerMessage = (lines: string[]): NotifyMessage => ({
  title: NOTIFICATION_KIND.worker_down.title,
  body: lines.join(". "),
  url: "/ops",
});

export type ZaloNotice = { fullName: string; error: string };

export function zaloMessage(items: ZaloNotice[]): NotifyMessage {
  const title = NOTIFICATION_KIND.zalo_failed.title;
  const url = "/zalo?status=failed";
  if (items.length === 1)
    return { title, body: `${items[0].fullName} - Tin Zalo lỗi: ${items[0].error}`, url };
  return {
    title,
    body: `${items.length} tin Zalo lỗi: ${listOf(
      items.map((i) => i.fullName),
      "tin",
    )}`,
    url,
  };
}

export const PrefBody = z.object({ kind: z.enum(NOTIFICATION_KINDS), enabled: z.boolean() });
export const MarkReadBody = z.object({ id: z.uuid().optional() });

// Ba chuỗi do trình duyệt sinh ra; vẫn kiểm vì đây là đường ghi.
export const PushSubscriptionBody = z.object({
  endpoint: z.url().max(2000),
  p256dh: z.string().trim().min(1).max(500),
  auth: z.string().trim().min(1).max(500),
});
export const PushUnsubscribeBody = z.object({ endpoint: z.url().max(2000) });
