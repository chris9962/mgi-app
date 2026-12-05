"use client";

import { CheckCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { TopBar } from "@/components/shell/TopBar";
import { Button } from "@/components/ui/Button";
import { apiSend } from "@/lib/api";
import { NOTIFICATION_PAGE_SIZE, type NotificationRow } from "@/lib/notifications";
import { fetchNotifications } from "./NotificationBell";
import { NotificationItem } from "./NotificationItem";
import { refreshUnread } from "./unread";

type Page = { rows: NotificationRow[]; total: number; unread: number };

// Chép trang Thông báo của mgst-app: máy chủ cắt trang 15 dòng, trình duyệt nối trang bằng nút Xem thêm để không mất chỗ đang đọc.
export function NotificationsView({ first }: { first: Page }) {
  const router = useRouter();
  const [rows, setRows] = useState(first.rows);
  const [unread, setUnread] = useState(first.unread);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function more() {
    setLoading(true);
    setError("");
    try {
      const next = await fetchNotifications(Math.floor(rows.length / NOTIFICATION_PAGE_SIZE) + 1);
      const seen = new Set(rows.map((r) => r.id));
      setRows([...rows, ...next.rows.filter((r) => !seen.has(r.id))]);
    } catch {
      setError("Không tải được thông báo.");
    }
    setLoading(false);
  }

  async function markAll() {
    const r = await apiSend("POST", "/api/admin/notifications/read", {});
    if (!r.ok) return setError(r.message);
    setRows(rows.map((x) => ({ ...x, read: true })));
    setUnread(0);
    void refreshUnread();
  }

  function open(row: NotificationRow) {
    if (!row.read)
      void apiSend("POST", "/api/admin/notifications/read", { id: row.id }).then(refreshUnread);
    setRows(rows.map((x) => (x.id === row.id ? { ...x, read: true } : x)));
    if (!row.read) setUnread(Math.max(0, unread - 1));
    if (row.url) router.push(row.url);
  }

  return (
    <>
      <TopBar
        title="Thông báo"
        actions={
          <Button variant="secondary" onClick={markAll} disabled={unread === 0}>
            <CheckCheck size={16} aria-hidden />
            Đánh dấu đã đọc hết
          </Button>
        }
      />
      <main className="flex max-w-[720px] flex-col gap-4">
        {rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-text-3">Chưa có thông báo nào.</p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
            {rows.map((row) => (
              <li key={row.id}>
                <NotificationItem row={row} onOpen={() => open(row)} />
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert" className="text-[13px] text-danger">
            {error}
          </p>
        )}
        {rows.length < first.total && (
          <div className="flex justify-center">
            <Button variant="secondary" onClick={more} disabled={loading}>
              {loading ? "Đang tải…" : "Xem thêm"}
            </Button>
          </div>
        )}
      </main>
    </>
  );
}
