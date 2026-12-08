"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";

// Hộp xem clip theo khung của ImageLightbox. Không dùng chế độ toàn màn hình của trình duyệt (chủ dự án bỏ 2026-12-08): playsInline để iPhone phát trong hộp, nofullscreen bỏ nút toàn màn hình trên thanh điều khiển.
export function VideoLightbox({
  src,
  title,
  onClose,
}: {
  src: string;
  title: string;
  onClose: () => void;
}) {
  return (
    <RadixDialog.Root
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-100 bg-black/85" />
        <RadixDialog.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-100 flex flex-col overflow-hidden p-[env(safe-area-inset-top)_env(safe-area-inset-right)_env(safe-area-inset-bottom)_env(safe-area-inset-left)] text-text outline-none"
        >
          <RadixDialog.Title className="sr-only">{title}</RadixDialog.Title>
          <div className="flex flex-none justify-end px-[17.6px] py-[13.2px]">
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="grid size-11 place-items-center rounded-full bg-card text-text shadow-(--elev-sm) hover:text-accent-hover"
            >
              <X size={18} aria-hidden />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center px-[13.2px] pb-[13.2px]">
            <video
              src={src}
              controls
              autoPlay
              playsInline
              controlsList="nofullscreen"
              disablePictureInPicture
              aria-label={title}
              className="max-h-full max-w-full rounded-[10px] bg-black"
            />
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
