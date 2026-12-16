"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

// Hộp làm nhiều bước trên điện thoại: phủ gần kín màn hình, cuộn bên trong. Đệm px-4 pb-6 như khung trang học sinh để thanh nút dính đáy và thanh tab dính đầu của màn dùng chung được.
// head: phần đứng yên dưới tiêu đề (thanh bước). Esc, nút Đóng và lỡ chạm ra ngoài xử lý như Dialog.
export function Sheet({
  title,
  head,
  onClose,
  dismissible = true,
  children,
}: {
  title: string;
  head?: ReactNode;
  onClose: () => void;
  dismissible?: boolean;
  children: ReactNode;
}) {
  return (
    <RadixDialog.Root
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-100 flex justify-center bg-(--backdrop) pt-12">
          <RadixDialog.Content
            aria-describedby={undefined}
            onEscapeKeyDown={(e) => {
              const openList =
                e.target instanceof Element && e.target.closest("[aria-expanded='true']");
              if (!dismissible || openList) e.preventDefault();
            }}
            onInteractOutside={(e) => e.preventDefault()}
            className="anim-sheet flex w-full max-w-[480px] flex-col overflow-hidden rounded-t-[22px] bg-bg text-text shadow-(--elev-lg) outline-none [overflow-wrap:anywhere]"
          >
            <div className="flex flex-none flex-col gap-3 px-4 pt-4 pb-3">
              <div className="flex items-center gap-3">
                <RadixDialog.Title className="min-w-0 flex-1 text-[19px] leading-[1.12] font-semibold tracking-[-0.015em]">
                  {title}
                </RadixDialog.Title>
                {dismissible && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Đóng"
                    className="-my-2.5 -mr-2.5 grid size-11 flex-none place-items-center rounded-full text-text-2 hover:bg-surface hover:text-text"
                  >
                    <X size={18} aria-hidden />
                  </button>
                )}
              </div>
              {head}
            </div>
            <div
              data-sheet-body
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6"
            >
              {children}
            </div>
          </RadixDialog.Content>
        </RadixDialog.Overlay>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
