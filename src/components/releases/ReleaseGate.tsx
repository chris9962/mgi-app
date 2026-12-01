"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { apiSend } from "@/lib/api";
import type { PendingRelease } from "@/lib/releases/types";

const REFRESH_MS = 60_000;

async function fetchPending(): Promise<PendingRelease | null | undefined> {
  try {
    const res = await fetch("/api/admin/releases/pending");
    if (!res.ok) return undefined;
    return ((await res.json()) as { release: PendingRelease | null }).release;
  } catch {
    return undefined;
  }
}

// Hộp che màn hình khi có bản cập nhật chưa đọc: không có nút Đóng, Esc không đóng, chỉ bấm Xem mới qua.
export function ReleaseGate() {
  const [release, setRelease] = useState<PendingRelease | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");

  // Tab mở sẵn từ trước lúc gửi phải tự thấy bản mới, nên hỏi lại máy chủ mỗi phút và mỗi lần quay lại tab.
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const next = await fetchPending();
      if (!stopped && next !== undefined) setRelease(next);
    };
    void check();
    const timer = setInterval(check, REFRESH_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  if (!release) return null;

  async function view(id: string) {
    setOpening(true);
    setError("");
    const r = await apiSend("POST", `/api/admin/releases/${id}/read`);
    // Tải lại trọn trang, không dùng router.push: tab mở từ trước lúc deploy còn chạy JS cũ.
    if (r.ok) return window.location.assign(`/releases/${id}`);
    setOpening(false);
    setError(r.message);
  }

  return (
    <Dialog
      open
      title={`${release.title}, bản v${release.version}`}
      onClose={() => undefined}
      dismissible={false}
      footer={
        <Button onClick={() => view(release.id)} disabled={opening}>
          {opening ? "Đang mở…" : "Xem"}
        </Button>
      }
    >
      <p className="whitespace-pre-line">{release.summary}</p>
      {error && (
        <p role="alert" className="text-[12.5px] text-danger">
          {error}
        </p>
      )}
    </Dialog>
  );
}
