"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { clsx } from "clsx";
import { Play, X } from "lucide-react";
import { useRef, useState } from "react";
import { clipClock } from "@/lib/guideSteps";
import { watchPageReturn } from "./pageReturn";

const focusNode = (el: HTMLElement | null) => el?.focus();

// Màn video tự mở ở bước 1 (chốt 2026-12-24), theo khung của VideoLightbox. Không có thanh tua; video chạy hết hoặc không tải được thì mới đóng được.
export function RequiredVideo({
  src,
  title,
  onWatched,
  onClose,
}: {
  src: string;
  title: string;
  onWatched: () => void;
  onClose: () => void;
}) {
  // Link ký đổi mỗi lần web tải lại hồ sơ (học sinh rời tab rồi quay lại): giữ link đầu để video đang xem không tải lại từ đầu.
  const [url] = useState(src);
  const [status, setStatus] = useState<"paused" | "playing" | "ended">("paused");
  const [closable, setClosable] = useState(false);
  const [failed, setFailed] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(NaN);
  const video = useRef<HTMLVideoElement>(null);
  const seen = useRef(0);

  function toggle() {
    const v = video.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  }

  return (
    <RadixDialog.Root
      open
      onOpenChange={(next) => {
        if (!next && closable) onClose();
      }}
    >
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-100 bg-black/85" />
        <RadixDialog.Content
          aria-describedby={undefined}
          data-video-screen
          className="fixed inset-0 z-100 flex flex-col overflow-hidden p-[env(safe-area-inset-top)_env(safe-area-inset-right)_env(safe-area-inset-bottom)_env(safe-area-inset-left)] text-text outline-none"
        >
          <RadixDialog.Title className="sr-only">{title}</RadixDialog.Title>
          <div ref={watchPageReturn} className="flex flex-none justify-end px-[17.6px] py-[13.2px]">
            {/* Nút vừa bấm được thì nhận tiêu điểm: người dùng bàn phím, trình đọc màn hình biết đã đóng được. */}
            <button
              ref={closable ? focusNode : undefined}
              type="button"
              disabled={!closable}
              onClick={onClose}
              aria-label="Đóng"
              className={clsx(
                "grid size-11 place-items-center rounded-full bg-card text-text shadow-(--elev-sm) transition-opacity duration-200 hover:text-accent-hover disabled:cursor-not-allowed disabled:opacity-45",
                closable && "anim-woke",
              )}
            >
              <X size={18} aria-hidden />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center px-[13.2px] pb-[13.2px]">
            {failed ? (
              <p role="alert" className="text-sm font-semibold text-white">
                Không tải được video.
              </p>
            ) : (
              <button
                type="button"
                onClick={toggle}
                aria-label={status === "playing" ? "Dừng video" : "Phát video"}
                className="relative flex overflow-hidden rounded-[10px] bg-black"
              >
                {/* Cỡ tối đa tính theo màn hình, không theo %: nút bọc ôm sát video nên % không có chiều cao để tính. 83.6px là hàng nút Đóng cộng đệm đáy. */}
                <video
                  ref={video}
                  // #t=0.1: Safari trên iPhone chỉ vẽ khung đầu khi có mốc thời gian.
                  src={`${url}#t=0.1`}
                  preload="metadata"
                  playsInline
                  disablePictureInPicture
                  onPlay={() => setStatus("playing")}
                  onPause={() => setStatus("paused")}
                  onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
                  onTimeUpdate={(e) => {
                    const v = e.currentTarget;
                    if (!v.seeking) seen.current = Math.max(seen.current, v.currentTime);
                    setTime(v.currentTime);
                  }}
                  // Thanh tua của hệ điều hành (màn khoá, thông báo đang phát) vẫn tua được: kéo về chỗ đã xem.
                  onSeeking={(e) => {
                    const v = e.currentTarget;
                    if (v.currentTime > seen.current + 0.5) v.currentTime = seen.current;
                  }}
                  onEnded={() => {
                    setStatus("ended");
                    if (closable) return;
                    setClosable(true);
                    onWatched();
                  }}
                  onError={() => {
                    setFailed(true);
                    setClosable(true);
                  }}
                  className="max-h-[calc(100dvh-83.6px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] max-w-[calc(100vw-26.4px-env(safe-area-inset-left)-env(safe-area-inset-right))]"
                />
                {status === "paused" && (
                  <span
                    aria-hidden
                    data-play
                    className="anim-need absolute inset-0 m-auto grid size-[68px] place-items-center rounded-full bg-black/78 pl-1 text-white"
                  >
                    <Play size={30} className="fill-current" />
                  </span>
                )}
                <span
                  aria-hidden
                  className="absolute inset-x-0 bottom-0 grid gap-1.5 bg-linear-to-b from-transparent to-black/62 px-3 pt-[22px] pb-3 text-left text-xs leading-tight font-semibold text-white"
                >
                  <span>
                    {clipClock(time)} / {clipClock(duration)}
                  </span>
                  <span className="block h-1 overflow-hidden rounded-full bg-white/35">
                    <span
                      className="block h-full bg-white"
                      style={{
                        width: `${duration > 0 ? Math.min(100, (time / duration) * 100) : 0}%`,
                      }}
                    />
                  </span>
                </span>
              </button>
            )}
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
