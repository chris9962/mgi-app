"use client";

import { ExternalLink, MessageCircle } from "lucide-react";
import Image from "next/image";
import { Dialog } from "@/components/ui/Dialog";
// Ảnh chụp màn voucher thật trong Zalo; chữ, QR và mã vạch đã đổi sang mã ví dụ ABC-NV-10A1-7KP3.
import zaloVoucherSample from "./zalo-voucher-sample.webp";

export function VoucherGuideDialog({
  zaloOaUrl,
  onClose,
}: {
  zaloOaUrl: string;
  onClose: () => void;
}) {
  return (
    <Dialog open title="Lấy mã voucher trong Zalo" onClose={onClose} width={420}>
      <div className="flex flex-col gap-4 pb-1">
        <Image
          src={zaloVoucherSample}
          alt="Màn voucher trong Zalo, mã voucher được khoanh đỏ"
          sizes="380px"
          className="h-auto w-full rounded-xl border border-line"
        />
        <p className="text-[15px] leading-relaxed">
          Chép mã voucher trong tin Zalo, quay lại thẻ Bảo hiểm PVI và bấm Nhận bảo hiểm.
        </p>
        {zaloOaUrl && (
          <a
            href={zaloOaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-12 items-center justify-center gap-2 rounded-[10px] border border-accent bg-card px-4 text-[15px] font-semibold text-accent-ink hover:bg-accent-soft/40"
          >
            <MessageCircle size={18} aria-hidden />
            Mở Zalo OA
            <ExternalLink size={15} aria-hidden className="opacity-85" />
          </a>
        )}
      </div>
    </Dialog>
  );
}
