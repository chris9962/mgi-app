"use client";

import * as Popover from "@radix-ui/react-popover";
import { Bell } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiSend } from "@/lib/api";
import type { NotificationRow } from "@/lib/notifications";
import { NotificationItem } from "./NotificationItem";
import { badgeText, refreshUnread, useUnreadCount } from "./unread";

const PREVIEW = 8;

type List = { rows: NotificationRow[] } | "loading" | "failed";

export async function fetchNotifications(page: number) {
  const res = await fetch(`/api/admin/notifications?page=${page}`);
  if (!res.ok) throw new Error();
  return (await res.json()) as { rows: NotificationRow[]; total: number; unread: number };
}

// Chuông chép mgst-app: hộp xem nhanh 8 dòng mới nhất, tải lúc mở hộp để không hỏi danh sách trên mọi trang.
export function NotificationBell() {
  const router = useRouter();
  const unread = useUnreadCount();
  const [list, setList] = useState<List>("loading");
  const [open, setOpen] = useState(false);

  async function load() {
    setList("loading");
    try {
      setList({ rows: (await fetchNotifications(1)).rows.slice(0, PREVIEW) });
    } catch {
      setList("failed");
    }
  }

  async function markAll() {
    const r = await apiSend("POST", "/api/admin/notifications/read", {});
    if (!r.ok) return;
    if (typeof list === "object") setList({ rows: list.rows.map((x) => ({ ...x, read: true })) });
    void refreshUnread();
  }

  function go(row: NotificationRow) {
    setOpen(false);
    if (!row.read)
      void apiSend("POST", "/api/admin/notifications/read", { id: row.id }).then(refreshUnread);
    if (row.url) router.push(row.url);
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
      }}
    >
      <Popover.Trigger
        aria-label={unread ? `Thông báo, ${unread} chưa đọc` : "Thông báo"}
        className="relative grid size-11 place-items-center rounded-[10px] text-text-2 hover:bg-surface hover:text-text"
      >
        <Bell size={18} aria-hidden />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute top-1 right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-[5px] text-[11px] font-bold text-on-accent tabular-nums"
          >
            {badgeText(unread)}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="z-40 w-[min(380px,calc(100vw-24px))] overflow-hidden rounded-[14px] border border-line bg-card text-text shadow-(--elev-lg)"
        >
          <div className="flex items-center justify-between gap-3 border-b border-line px-3.5 py-2.5">
            <span className="text-sm font-semibold">Thông báo</span>
            <button
              type="button"
              onClick={markAll}
              disabled={unread === 0}
              className="text-[13px] text-link disabled:text-text-3"
            >
              Đánh dấu đã đọc
            </button>
          </div>
          <div className="max-h-[min(60vh,420px)] divide-y divide-line overflow-y-auto">
            {list === "loading" ? (
              <p className="px-3.5 py-6 text-center text-[13px] text-text-3">Đang tải…</p>
            ) : list === "failed" ? (
              <p role="alert" className="px-3.5 py-6 text-center text-[13px] text-danger">
                Không tải được thông báo.
              </p>
            ) : list.rows.length === 0 ? (
              <p className="px-3.5 py-6 text-center text-[13px] text-text-3">
                Chưa có thông báo nào.
              </p>
            ) : (
              list.rows.map((row) => (
                <NotificationItem key={row.id} row={row} onOpen={() => go(row)} />
              ))
            )}
          </div>
          <div className="border-t border-line px-3.5 py-2.5 text-center">
            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
              className="text-[13px] text-link"
            >
              Xem tất cả
            </Link>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
