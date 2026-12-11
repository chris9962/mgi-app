"use client";

import { useState } from "react";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { UserLink, type UserRef } from "@/components/users/UserLink";
import { formatDateTime } from "@/lib/dates";

export type GridSlot = {
  id: string;
  name: string;
  photo: { id: string; uploadedBy: UserRef | null; studentChangedAt: Date | null } | null;
};

export function BankPhotoGrid({
  slots,
  fullName,
  linkUsers,
}: {
  slots: GridSlot[];
  fullName: string;
  linkUsers: boolean;
}) {
  const [zoomedAt, setZoomedAt] = useState<number | null>(null);
  const photos = slots.flatMap((s) =>
    s.photo
      ? [
          {
            slotId: s.id,
            src: `/api/admin/photos/${s.photo.id}`,
            alt: `${s.name} của ${fullName}`,
            caption: s.name,
          },
        ]
      : [],
  );

  return (
    <>
      {/* Subgrid: tên ảnh cùng hàng chung chiều cao, tên dài xuống dòng không đẩy ô ảnh lệch khỏi ô bên cạnh. */}
      <ul className="grid gap-x-3 gap-y-1.5 sm:grid-cols-[repeat(auto-fill,minmax(180px,1fr))]">
        {slots.map((s) => (
          <li key={s.id} className="row-span-3 grid grid-rows-subgrid">
            <figure className="row-span-3 grid grid-rows-subgrid">
              <figcaption className="self-end text-[13px] text-text-2">{s.name}</figcaption>
              {s.photo ? (
                <button
                  type="button"
                  aria-label={`Xem ${s.name} cỡ lớn`}
                  onClick={() => setZoomedAt(photos.findIndex((p) => p.slotId === s.id))}
                  className="block cursor-zoom-in overflow-hidden rounded-xl border border-line bg-surface p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- ảnh đi qua route kiểm quyền rồi chuyển sang link S3 có hạn, next/image không tải được */}
                  <img
                    src={`/api/admin/photos/${s.photo.id}`}
                    alt={`${s.name} của ${fullName}`}
                    className="h-48 w-full object-contain"
                  />
                </button>
              ) : (
                <span className="grid h-48 place-items-center rounded-xl border border-dashed border-line text-sm text-text-3">
                  Chưa có ảnh
                </span>
              )}
              {s.photo?.uploadedBy ? (
                <span className="pb-1.5 text-xs text-text-3">
                  Ảnh thay thế của <UserLink user={s.photo.uploadedBy} linked={linkUsers} />
                </span>
              ) : (
                s.photo?.studentChangedAt && (
                  <span className="pb-1.5 text-xs text-text-3">
                    Học sinh đổi ảnh lúc {formatDateTime(s.photo.studentChangedAt)}
                  </span>
                )
              )}
            </figure>
          </li>
        ))}
      </ul>
      {zoomedAt !== null && (
        <ImageLightbox photos={photos} startIndex={zoomedAt} onClose={() => setZoomedAt(null)} />
      )}
    </>
  );
}
