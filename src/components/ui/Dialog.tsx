"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { clsx } from "clsx";
import { ChevronDown, X } from "lucide-react";
import { useCallback, useRef, useState, type ReactNode } from "react";

// Radix thay thẻ <dialog> của trình duyệt (2026-12-04): trình duyệt trong app Zalo hiện lớp tối mà không hiện khung hộp.
// Như mgst-app: dismissible={false} ẩn nút Đóng và bỏ qua Esc, cho hộp đang gửi vì request đã đi thì đóng hộp không huỷ được.
// fullscreen: hộp phủ kín màn hình điện thoại cho nội dung dài (thông tin ngân hàng). sheet: hộp trượt lên từ đáy màn hình.
type Props = {
  open: boolean;
  title: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
  width?: number;
  dismissible?: boolean;
  fullscreen?: boolean;
  sheet?: boolean;
  // bare: hộp tự trình bày toàn bộ nội dung (lời cảm ơn), không có hàng tiêu đề và nút X; title chỉ làm tên hộp cho trình đọc màn hình.
  bare?: boolean;
};

export function Dialog({
  open,
  title,
  onClose,
  footer,
  children,
  width = 560,
  dismissible = true,
  fullscreen = false,
  sheet = false,
  bare = false,
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [canScrollDown, setCanScrollDown] = useState(false);

  // So đáy khối nội dung với đáy vùng cuộn, không dùng scrollHeight: scrollHeight cộng cả phần tràn của lớp phủ absolute bên trong.
  const checkScroll = useCallback(() => {
    const body = bodyRef.current;
    const content = contentRef.current;
    if (body && content)
      setCanScrollDown(
        content.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom > 2,
      );
  }, []);

  // Nội dung đổi cao sau khi mở (hiện lỗi, thêm ô) nên phải đo DOM thật. Radix gắn hộp vào body sau lượt vẽ đầu, nên đo bằng ref callback chứ không bằng effect theo open.
  const watchScroll = useCallback(
    (body: HTMLDivElement | null) => {
      bodyRef.current = body;
      const content = contentRef.current;
      if (!body || !content) return;
      const observer = new ResizeObserver(checkScroll);
      observer.observe(body);
      observer.observe(content);
      return () => {
        observer.disconnect();
        bodyRef.current = null;
      };
    },
    [checkScroll],
  );

  return (
    <RadixDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <RadixDialog.Portal>
        <RadixDialog.Overlay
          className={clsx(
            "fixed inset-0 z-100 flex bg-(--backdrop)",
            sheet
              ? "items-end justify-center pt-8"
              : !fullscreen && "items-center justify-center px-4 py-8",
          )}
        >
          <RadixDialog.Content
            ref={panelRef}
            data-panel
            aria-describedby={undefined}
            onOpenAutoFocus={(e) => {
              const field = panelRef.current?.querySelector<HTMLElement>("[data-autofocus]");
              if (!field) return;
              e.preventDefault();
              field.focus();
            }}
            onEscapeKeyDown={(e) => {
              // Radix bắt Esc trước ô nhập: ô đang mở danh sách gợi ý thì Esc chỉ đóng danh sách. Danh sách thả của CKEditor nằm cạnh nút mở, không nằm trong nút.
              const openList =
                e.target instanceof Element &&
                e.target.closest("[aria-expanded='true'], [aria-expanded='true'] ~ *");
              if (!dismissible || openList) e.preventDefault();
            }}
            // Lỡ chạm ra ngoài thì giữ hộp: hộp có form đang nhập dở.
            onInteractOutside={(e) => e.preventDefault()}
            style={fullscreen || sheet ? undefined : { width }}
            // Tên trường, tên ngân hàng liền một chữ dài hơn hộp: cho xuống hàng ở bất kỳ ký tự nào, không đẩy nút Đóng ra ngoài.
            className={clsx(
              "flex flex-col overflow-hidden bg-bg text-text shadow-(--elev-lg) outline-none [overflow-wrap:anywhere]",
              fullscreen
                ? "h-full w-full rounded-none"
                : sheet
                  ? "max-h-full w-full max-w-[560px] rounded-t-[20px] pt-2.5"
                  : "max-h-full max-w-full rounded-[14px]",
            )}
          >
            {sheet && (
              <span
                aria-hidden
                className="h-1 w-10 flex-none self-center rounded-full bg-line-strong"
              />
            )}
            {bare ? (
              <RadixDialog.Title className="sr-only">{title}</RadixDialog.Title>
            ) : (
              <div className="flex flex-none items-center gap-3 px-5 pt-[18px] pb-3">
                <RadixDialog.Title className="min-w-0 flex-1 text-[19px] leading-[1.12] font-semibold tracking-[-0.015em] wrap-anywhere">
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
            )}
            <div className="relative flex min-h-0 flex-1 flex-col">
              {/* Hộp không có hàng nút thì nội dung tự chừa đáy bằng đệm của hàng nút. */}
              <div
                ref={watchScroll}
                onScroll={checkScroll}
                className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 ${footer ? "pb-1" : "pb-[18px]"}`}
              >
                <div ref={contentRef} className="flex flex-col gap-3.5 text-[15px] leading-[1.55]">
                  {children}
                </div>
              </div>
              {canScrollDown && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute bottom-1.5 left-1/2 grid size-[26px] -translate-x-1/2 place-items-center rounded-full border border-line bg-card text-text-2 shadow-(--elev-sm)"
                >
                  <ChevronDown size={16} />
                </div>
              )}
            </div>
            {footer && (
              <div className="flex flex-none items-center justify-end gap-2.5 px-5 pt-3.5 pb-[18px]">
                {footer}
              </div>
            )}
          </RadixDialog.Content>
        </RadixDialog.Overlay>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
