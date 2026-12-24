"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";

// Chép BackLink của mgst-app: đứng đầu phần nội dung, đệm dọc 12 px bù bằng lề âm để vùng bấm cao 44 px. col-span-full cho trang xếp lưới.
// Bấm thường thì lùi một bước lịch sử để danh sách giữ bộ lọc và trang đang xem; href dùng khi tab chưa có trang trước và khi mở ở tab khác.
export function BackLink({ href, children }: { href: string; children: string }) {
  const router = useRouter();
  const goBack = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (window.history.length <= 1) return;
    e.preventDefault();
    router.back();
  };
  return (
    <Link
      href={href}
      onClick={goBack}
      className="col-span-full -my-3 inline-flex items-center gap-[3px] self-start justify-self-start px-1 py-3 text-[13px] leading-[1.55] text-text-2 hover:text-accent-hover hover:underline"
    >
      <ChevronLeft size={15} aria-hidden />
      {children}
    </Link>
  );
}
