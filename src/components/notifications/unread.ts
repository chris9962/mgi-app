"use client";

import { useSyncExternalStore } from "react";

const REFRESH_MS = 60_000;
let unread = 0;
const listeners = new Set<() => void>();
let stop: (() => void) | null = null;

export async function refreshUnread() {
  try {
    const res = await fetch("/api/admin/notifications/unread");
    if (!res.ok) return;
    const next = ((await res.json()) as { unread: number }).unread;
    if (next === unread) return;
    unread = next;
    listeners.forEach((l) => l());
  } catch {
    // Mất mạng thì giữ số cũ, lượt hỏi sau thử lại.
  }
}

// Chuông và thanh đáy dùng chung một lượt hỏi: hai chu kỳ riêng thì hai con số lệch nhau trên cùng màn hình.
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!stop) {
    const check = () => {
      if (document.visibilityState === "visible") void refreshUnread();
    };
    check();
    const timer = setInterval(check, REFRESH_MS);
    document.addEventListener("visibilitychange", check);
    stop = () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      stop?.();
      stop = null;
    }
  };
}

export const useUnreadCount = (): number =>
  useSyncExternalStore(
    subscribe,
    () => unread,
    () => 0,
  );

// Ô đếm chỉ đủ chỗ hai chữ số; số chính xác trên 99 không đổi việc người dùng làm.
export const badgeText = (n: number) => (n > 99 ? "99+" : String(n));
