"use client";

import { clsx } from "clsx";
import { Play, Plus } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { GuideEditor } from "@/components/guide/GuideEditor";
import { Button } from "@/components/ui/Button";
import { Field, inputClass } from "@/components/ui/Field";

export type StepKey = "download" | "code" | "clip";

// Cùng dạng với GuideSteps của bankForm: gửi thẳng lên máy chủ.
export type StepsDraft = {
  download: {
    title: string;
    description: string;
    linkKind: "one" | "two";
    url: string;
    appStoreUrl: string;
    googlePlayUrl: string;
  };
  code: { title: string; description: string; showCode: boolean };
  clip: { title: string; description: string; clipKey: string | null; clipName: string | null };
};

export const STEP_NUMBER: Record<StepKey, number> = { download: 1, code: 2, clip: 3 };

export const mediaSrc = (key: string) => `/api/admin/images?key=${encodeURIComponent(key)}`;

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export function StepNumberBadge({ n, muted }: { n: number; muted?: boolean }) {
  return (
    <span
      aria-hidden
      className={clsx(
        "grid size-7 flex-none place-items-center rounded-full text-sm font-bold",
        muted ? "bg-text-3 text-bg" : "bg-accent text-on-accent",
      )}
    >
      {n}
    </span>
  );
}

export function GuideStepCard({
  n,
  name,
  title,
  description,
  active,
  onActive,
  onTitle,
  onDescription,
  children,
}: {
  n: number;
  name: string;
  title: string;
  description: string;
  active: boolean;
  onActive: () => void;
  onTitle: (title: string) => void;
  onDescription: (html: string) => void;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-label={`Bước ${n} - ${name}`}
      onFocusCapture={onActive}
      onPointerDownCapture={onActive}
      className={clsx(
        "flex flex-col gap-3 rounded-2xl border bg-card p-3.5",
        active ? "border-accent ring-1 ring-accent" : "border-line",
      )}
    >
      <div className="flex items-center gap-2.5">
        <StepNumberBadge n={n} />
        <span className="text-[14.5px] font-bold">
          Bước {n} - {name}
        </span>
      </div>
      <Field id={`${id}-title`} label="Tiêu đề" required>
        <input
          id={`${id}-title`}
          aria-required
          value={title}
          maxLength={200}
          onChange={(e) => onTitle(e.target.value)}
          className={inputClass}
        />
      </Field>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] text-text-2">Mô tả</span>
        <GuideEditor label="Mô tả" html={description} onChange={onDescription} />
      </div>
      {children}
    </section>
  );
}

// label: form của ngân hàng gọi là Video hướng dẫn, bước 3 của ví gọi là Clip.
export function ClipField({
  label = "Clip",
  clipKey,
  clipName,
  uploading,
  error,
  onPick,
  onRemove,
}: {
  label?: string;
  clipKey: string | null;
  clipName: string | null;
  uploading: boolean;
  error: string | null;
  onPick: () => void;
  onRemove: () => void;
}) {
  const id = useId();
  const [duration, setDuration] = useState<number | null>(null);
  return (
    <div className="flex flex-col gap-1.5">
      <span id={`${id}-label`} className="text-[13px] text-text-2">
        {label}
      </span>
      {clipKey ? (
        <div className="flex items-center gap-2.5">
          <span className="relative grid h-18 w-13.5 flex-none place-items-center overflow-hidden rounded-lg border border-line bg-surface">
            <video
              src={`${mediaSrc(clipKey)}#t=0.1`}
              preload="metadata"
              muted
              aria-hidden
              tabIndex={-1}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
              className="size-full object-cover"
            />
            <Play size={15} aria-hidden className="absolute fill-text text-text" />
          </span>
          <span className="min-w-0 flex-1 truncate text-[13px] text-text-2">
            {clipName || "Clip"}
            {duration !== null && Number.isFinite(duration) && ` - ${clock(duration)}`}
          </span>
          <Button variant="secondary" disabled={uploading} onClick={onPick}>
            Đổi
          </Button>
          <Button variant="secondary" disabled={uploading} onClick={onRemove}>
            Bỏ
          </Button>
        </div>
      ) : (
        <button
          type="button"
          aria-labelledby={`${id}-label`}
          aria-describedby={error ? `${id}-error` : undefined}
          disabled={uploading}
          onClick={onPick}
          className="flex h-18 items-center justify-center gap-2 rounded-[10px] border border-dashed border-field-border bg-card text-[13.5px] text-text-2 hover:border-accent disabled:cursor-not-allowed disabled:opacity-60"
        >
          {uploading ? (
            "Đang tải lên…"
          ) : (
            <>
              <Plus size={16} aria-hidden />
              Chọn clip MP4
            </>
          )}
        </button>
      )}
      {error && (
        <span id={`${id}-error`} role="alert" className="text-[12.5px] text-danger">
          {error}
        </span>
      )}
    </div>
  );
}
