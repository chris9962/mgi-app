"use client";

import { useState } from "react";
import { ImageLightbox } from "@/components/ui/ImageLightbox";

export function CertificateImage({ orderId, alt }: { orderId: string; alt: string }) {
  const [open, setOpen] = useState(false);
  const src = `/api/admin/insurance/${orderId}/certificate`;
  return (
    <>
      <button
        type="button"
        aria-label="Xem giấy chứng nhận cỡ lớn"
        onClick={() => setOpen(true)}
        className="block cursor-zoom-in self-start overflow-hidden rounded-xl border border-line bg-surface p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- ảnh đi qua route kiểm quyền rồi chuyển sang link S3 có hạn, next/image không tải được */}
        <img src={src} alt={alt} className="max-h-96 object-contain" />
      </button>
      {open && (
        <ImageLightbox photos={[{ src, alt }]} startIndex={0} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
