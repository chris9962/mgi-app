import { clsx } from "clsx";
import type { ReactNode } from "react";

// Khối thương hiệu Zalo: màu xanh #0068ff viết cứng như nút nổi Hỗ trợ qua Zalo.
export function ZaloButton({
  href,
  children,
  large,
  onClick,
}: {
  href: string;
  children: ReactNode;
  large?: boolean;
  onClick?: () => void;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onClick}
      className={clsx(
        "flex items-center justify-center gap-2 bg-[#0068ff] px-4 font-semibold text-white hover:bg-[#0058d9] active:bg-[#004bb8]",
        large ? "h-14 rounded-xl text-base" : "h-12 rounded-[10px] text-[15px]",
      )}
    >
      {children}
    </a>
  );
}
