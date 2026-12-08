"use client";

import { clsx } from "clsx";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  GalleryHorizontalEnd,
  Play,
  Rows3,
} from "lucide-react";
import { useRef, useState, useSyncExternalStore, type ReactNode, type TouchEvent } from "react";
import { Button } from "@/components/ui/Button";
import { VideoLightbox } from "@/components/ui/VideoLightbox";
import { appLinkFor, type AppLinks, type StudentGuideSteps } from "@/lib/guideSteps";
import { GuideView } from "./GuideView";

// list: các bước xếp dọc (cách A). pager: mỗi lần một bước (cách B). Dùng thử cả hai rồi chốt (2026-12-08).
export type GuideMode = "list" | "pager";

const MODE_KEY = "guide-mode";
const MODE_EVENT = "guide-mode-change";
// Trình duyệt chặn localStorage (chế độ riêng tư) thì vẫn đổi được cách xem trong lượt đang mở.
let memoryMode: GuideMode | null = null;

function readMode(): GuideMode {
  if (memoryMode) return memoryMode;
  try {
    return localStorage.getItem(MODE_KEY) === "pager" ? "pager" : "list";
  } catch {
    return "list";
  }
}

function subscribeMode(onChange: () => void) {
  window.addEventListener(MODE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(MODE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useGuideMode(): [GuideMode, (mode: GuideMode) => void] {
  const mode = useSyncExternalStore(subscribeMode, readMode, () => "list" as const);
  const setMode = (next: GuideMode) => {
    memoryMode = next;
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {}
    window.dispatchEvent(new Event(MODE_EVENT));
  };
  return [mode, setMode];
}

export function GuideModeToggle({
  mode,
  onChange,
}: {
  mode: GuideMode;
  onChange: (mode: GuideMode) => void;
}) {
  return (
    <Button
      variant="ghost"
      className="self-end text-[13.5px]"
      onClick={() => onChange(mode === "list" ? "pager" : "list")}
    >
      {mode === "list" ? (
        <>
          <GalleryHorizontalEnd size={16} aria-hidden />
          Xem từng bước
        </>
      ) : (
        <>
          <Rows3 size={16} aria-hidden />
          Xem tất cả bước
        </>
      )}
    </Button>
  );
}

// label: chữ thường của tiêu đề cho nút số ở cách B.
export type GuideItem = { key: string; title: ReactNode; label: string; body: ReactNode };

export function GuideSteps({
  items,
  mode,
  storageKey,
}: {
  items: GuideItem[];
  mode: GuideMode;
  storageKey?: string;
}) {
  if (!items.length) return null;
  return mode === "pager" ? (
    <GuidePager items={items} storageKey={storageKey} />
  ) : (
    <GuideList items={items} />
  );
}

function GuideList({ items }: { items: GuideItem[] }) {
  return (
    <ol aria-label="Các bước" className="flex flex-col">
      {items.map((item, i) => (
        <li key={item.key} className="relative grid grid-cols-[28px_1fr] gap-x-3 pb-5 last:pb-0">
          {i < items.length - 1 && (
            <span
              aria-hidden
              className="absolute top-[30px] bottom-0.5 left-[13px] w-0.5 bg-line"
            />
          )}
          <StepNumber n={i + 1} />
          <div className="flex min-w-0 flex-col gap-2.5 pt-[3px]">
            <h3 className="text-[15.5px] leading-snug font-bold">{item.title}</h3>
            {item.body}
          </div>
        </li>
      ))}
    </ol>
  );
}

function StepNumber({ n }: { n: number }) {
  return (
    <span
      aria-hidden
      className="grid size-7 place-items-center rounded-full bg-accent text-sm font-bold text-on-accent"
    >
      {n}
    </span>
  );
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
    <div className="flex flex-col gap-3">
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
      <div onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} className="flex flex-col gap-3">
        <div
          key={item.key}
          data-dir={back ? "back" : undefined}
          className="anim-step flex min-w-0 flex-col gap-2.5"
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
        <div className="grid grid-cols-2 gap-2.5">
          {at > 0 ? (
            <Button variant="secondary" onClick={() => go(at - 1)}>
              <ChevronLeft size={16} aria-hidden />
              Bước trước
            </Button>
          ) : (
            <span />
          )}
          {at < items.length - 1 && (
            <Button variant="secondary" onClick={() => go(at + 1)}>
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
export function StepClip({ url, alt, width = 150 }: { url: string; alt: string; width?: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Xem clip: ${alt}`}
        style={{ width }}
        className="relative aspect-[9/16] self-center overflow-hidden rounded-[14px] border border-line bg-black"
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
      {open && <VideoLightbox src={url} title={alt} onClose={() => setOpen(false)} />}
    </>
  );
}

export function DownloadLink({ links, appName }: { links: AppLinks; appName: string | null }) {
  const href =
    typeof navigator === "undefined"
      ? appLinkFor(links, "", 0)
      : appLinkFor(links, navigator.userAgent, navigator.maxTouchPoints);
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-[10px] border border-transparent bg-accent p-3.5 text-[15px] leading-[1.2] font-semibold text-on-accent hover:bg-accent-hover active:bg-accent-ink"
    >
      <Download size={17} aria-hidden />
      {appName ? `Tải app ${appName}` : "Tải app"}
    </a>
  );
}
