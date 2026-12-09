"use client";

import { clsx } from "clsx";
import { ChevronLeft, ChevronRight, Download, Play } from "lucide-react";
import { useRef, useState, type ReactNode, type TouchEvent } from "react";
import { Button } from "@/components/ui/Button";
import { VideoLightbox } from "@/components/ui/VideoLightbox";
import { appLinkFor, type AppLinks, type StudentGuideSteps } from "@/lib/guideSteps";
import { GuideView } from "./GuideView";

// label: chữ thường của tiêu đề cho nút số.
export type GuideItem = { key: string; title: ReactNode; label: string; body: ReactNode };

// Chỉ còn cách xem từng bước, bỏ cách xếp dọc và nút đổi cách xem (chốt 2026-12-08).
export function GuideSteps({ items, storageKey }: { items: GuideItem[]; storageKey?: string }) {
  if (!items.length) return null;
  return <GuidePager items={items} storageKey={storageKey} />;
}

const stepStorage = (key: string) => `guide-step:${key}`;

function savedIndex(storageKey?: string): number {
  if (!storageKey) return 0;
  try {
    return Number(sessionStorage.getItem(stepStorage(storageKey))) || 0;
  } catch {
    return 0;
  }
}

// Vuốt ngang trên vùng nội dung đổi bước.
const SWIPE_PX = 60;

function GuidePager({ items, storageKey }: { items: GuideItem[]; storageKey?: string }) {
  const [index, setIndex] = useState(() => savedIndex(storageKey));
  const [back, setBack] = useState(false);
  const track = useRef<HTMLOListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const at = Math.min(Math.max(index, 0), items.length - 1);
  const item = items[at];

  function go(to: number) {
    if (to < 0 || to >= items.length || to === at) return;
    setBack(to < at);
    setIndex(to);
    if (storageKey)
      try {
        sessionStorage.setItem(stepStorage(storageKey), String(to));
      } catch {}
    // Bấm Tiếp tục ở cuối bước dài: kéo hàng số về trong màn hình, tiêu điểm sang tiêu đề bước mới.
    track.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }

  function onTouchStart(e: TouchEvent) {
    const target = e.target as Element;
    touch.current = target.closest("video, input, label, textarea")
      ? null
      : { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }

  function onTouchEnd(e: TouchEvent) {
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    go(dx < 0 ? at + 1 : at - 1);
  }

  return (
    <div className="flex flex-1 flex-col gap-3">
      <ol
        ref={track}
        aria-label="Các bước"
        className="flex scroll-mt-[calc(var(--steps-h)+4.5rem)] items-center"
      >
        {items.map((it, i) => (
          <li key={it.key} className={clsx("flex items-center", i > 0 && "flex-1")}>
            {i > 0 && <span aria-hidden className="-mx-1.5 h-0.5 flex-1 bg-line" />}
            <button
              type="button"
              aria-label={`Bước ${i + 1}: ${it.label}`}
              aria-current={i === at ? "step" : undefined}
              onClick={() => go(i)}
              className="grid size-11 flex-none place-items-center rounded-full"
            >
              <span
                aria-hidden
                className={clsx(
                  "grid size-8 place-items-center rounded-full border-[1.5px] text-sm font-bold transition-colors duration-200",
                  i === at
                    ? "border-accent bg-accent text-on-accent ring-3 ring-accent-soft"
                    : "border-field-border bg-card text-text-2",
                )}
              >
                {i + 1}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <div
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        className="flex flex-1 flex-col gap-3"
      >
        <div
          key={item.key}
          data-dir={back ? "back" : undefined}
          className="anim-step flex min-w-0 flex-1 flex-col gap-2.5"
        >
          <h3
            ref={heading}
            tabIndex={-1}
            className="text-[15.5px] leading-snug font-bold outline-none"
          >
            {item.title}
          </h3>
          {item.body}
        </div>
        {/* Nút nằm ở đáy vùng còn trống: đổi bước ngắn dài không làm nút nhảy lên xuống (chốt 2026-12-08). */}
        <div className="mt-auto grid grid-cols-2 gap-2.5">
          {at > 0 ? (
            <Button variant="secondary" onClick={() => go(at - 1)}>
              <ChevronLeft size={16} aria-hidden />
              Quay lại
            </Button>
          ) : (
            <span />
          )}
          {at < items.length - 1 && (
            <Button onClick={() => go(at + 1)}>
              Tiếp tục
              <ChevronRight size={16} aria-hidden />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

// code: ô mã của học sinh theo lựa chọn hiện hay ẩn mã; không truyền thì bước 2 chỉ có chữ.
// showText false: tab của ngân hàng khác vẫn nằm trong trang, chỉ dựng CKEditor cho ngân hàng đang xem.
export function guideItems(
  steps: StudentGuideSteps,
  appName: string | null,
  { code, showText = true }: { code?: (showCode: boolean) => ReactNode; showText?: boolean } = {},
): GuideItem[] {
  const { download, code: codeStep, clip } = steps;
  const text = (html: string) => (showText && html ? <GuideView html={html} /> : null);
  return [
    {
      key: "download",
      title: download.title,
      label: download.title,
      body: (
        <>
          {text(download.description)}
          {download.links && <DownloadLink links={download.links} appName={appName} />}
        </>
      ),
    },
    {
      key: "code",
      title: codeStep.title,
      label: codeStep.title,
      body: (
        <>
          {text(codeStep.description)}
          {code?.(codeStep.showCode)}
        </>
      ),
    },
    {
      key: "clip",
      title: clip.title,
      label: clip.title,
      body: (
        <>
          {text(clip.description)}
          {clip.clipUrl && <StepClip url={clip.clipUrl} alt={clip.title} />}
        </>
      ),
    },
  ];
}

// Ô clip chỉ là ảnh bìa: bấm thì mở hộp xem clip, không phát trong bước và không mở toàn màn hình của trình duyệt (chốt 2026-12-08).
// Không truyền width: ảnh bìa cao hết phần trống phía trên hàng nút, thấp nhất bằng bản rộng 150 px cũ (chốt 2026-12-08).
// Đặt absolute theo chiều cao khung: đơn vị cqh trong khung flex của Chromium ra 0 (đo 2026-12-08).
export function StepClip({ url, alt, width }: { url: string; alt: string; width?: number }) {
  const [open, setOpen] = useState(false);
  const cover = (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={`Xem clip: ${alt}`}
      style={width ? { width } : undefined}
      className={clsx(
        "aspect-[9/16] overflow-hidden rounded-[14px] border border-line bg-black",
        width
          ? "relative self-center"
          : "absolute top-0 left-1/2 h-full max-h-[640px] max-w-full -translate-x-1/2",
      )}
    >
      {/* #t=0.1: Safari trên iPhone chỉ vẽ khung đầu làm ảnh bìa khi có mốc thời gian. */}
      <video
        src={`${url}#t=0.1`}
        preload="metadata"
        muted
        playsInline
        aria-hidden
        tabIndex={-1}
        className="pointer-events-none size-full object-contain"
      />
      <span aria-hidden className="absolute inset-0 grid place-items-center">
        <span className="grid size-12 place-items-center rounded-full bg-black/55 text-on-accent">
          <Play size={22} className="fill-current" />
        </span>
      </span>
    </button>
  );
  return (
    <>
      {width ? cover : <div className="relative min-h-[267px] flex-1">{cover}</div>}
      {open && <VideoLightbox src={url} title={alt} onClose={() => setOpen(false)} />}
    </>
  );
}

// Web học sinh mở link ngay trong trang vì tab mới để lại trang trắng sau khi sang App Store (việc #94, 2026-12-09); Xem trước của admin giữ tab mới để không rời hộp chưa lưu.
export function DownloadLink({
  links,
  appName,
  newTab = false,
}: {
  links: AppLinks;
  appName: string | null;
  newTab?: boolean;
}) {
  const href =
    typeof navigator === "undefined"
      ? appLinkFor(links, "", 0)
      : appLinkFor(links, navigator.userAgent, navigator.maxTouchPoints);
  return (
    <a
      href={href}
      target={newTab ? "_blank" : undefined}
      rel="noopener noreferrer"
      className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-[10px] border border-transparent bg-accent p-3.5 text-[15px] leading-[1.2] font-semibold text-on-accent hover:bg-accent-hover active:bg-accent-ink"
    >
      <Download size={17} aria-hidden />
      {appName ? `Tải app ${appName}` : "Tải app"}
    </a>
  );
}
