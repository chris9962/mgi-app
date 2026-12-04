import type { ReactNode } from "react";

// Khối thương hiệu Zalo: màu xanh #0068ff viết cứng như nút nổi Hỗ trợ qua Zalo.
export function ZaloButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex h-12 items-center justify-center rounded-[10px] bg-[#0068ff] px-4 text-[15px] font-semibold text-white hover:bg-[#0058d9] active:bg-[#004bb8]"
    >
      {children}
    </a>
  );
}
