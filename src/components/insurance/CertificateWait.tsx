"use client";

import { useEffect, useState } from "react";

// Chép từ mgst-app: mm:ss theo tổng số phút, không đổi sang giờ.
const formatElapsed = (ms: number): string => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

// Không dùng aria-live: chữ đổi mỗi giây thì trình đọc màn hình đọc lại liên tục.
export function CertificateWait({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <span className="tabular-nums">{formatElapsed(now - new Date(since).getTime())}</span>;
}
