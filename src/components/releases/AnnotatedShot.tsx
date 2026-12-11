"use client";

import { useState } from "react";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import type { ReleaseShot } from "@/lib/releases/types";

const BADGE =
  "grid place-items-center rounded-full bg-accent font-semibold leading-none text-on-accent";

// Chép AnnotatedShot của mgst-app. Số trên ảnh aria-hidden vì danh sách dưới ảnh đã có đủ nghĩa.
export function AnnotatedShot({ shot }: { shot: ReleaseShot }) {
  const [zoomed, setZoomed] = useState(false);
  const src = `/api/admin/images?key=${encodeURIComponent(shot.key)}`;
  return (
    <figure className="flex flex-col gap-2.5">
      <button
        type="button"
        onClick={() => setZoomed(true)}
        aria-label={`Phóng to ảnh: ${shot.alt}`}
        className="relative block w-fit max-w-full cursor-zoom-in overflow-hidden rounded-[10px] border border-line bg-card"
      >
        {/* Link S3 có hạn, không đi qua bộ tối ưu ảnh của Next. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={shot.alt}
          width={shot.width}
          height={shot.height}
          className="block h-auto max-w-full"
        />
        {shot.markers.map((m) => (
          <span
            key={m.n}
            aria-hidden
            style={{ left: `${m.x}%`, top: `${m.y}%` }}
            className={`${BADGE} pointer-events-none absolute size-6 -translate-x-1/2 -translate-y-1/2 text-[13px] ring-2 ring-card`}
          >
            {m.n}
          </span>
        ))}
      </button>
      {shot.markers.length > 0 && (
        <figcaption>
          <ol className="flex flex-col gap-1.5">
            {shot.markers.map((m) => (
              <li key={m.n} className="flex items-start gap-2.5 text-sm leading-5 text-text-2">
                <span aria-hidden className={`${BADGE} size-5 flex-none text-xs`}>
                  {m.n}
                </span>
                {m.label}
              </li>
            ))}
          </ol>
        </figcaption>
      )}
      {zoomed && (
        <ImageLightbox photos={[{ src, alt: shot.alt }]} onClose={() => setZoomed(false)} />
      )}
    </figure>
  );
}
