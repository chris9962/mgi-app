"use client";

import { Play, Plus } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import type { CodeDisplay } from "@/lib/guideSteps";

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
  code: { title: string; description: string; showCode: boolean; display?: CodeDisplay };
  clip: { title: string; description: string; clipKey: string | null; clipName: string | null };
};

const mediaSrc = (key: string) => `/api/admin/images?key=${encodeURIComponent(key)}`;

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export function ClipField({
  clipKey,
  clipName,
  uploading,
  error,
  onPick,
  onRemove,
}: {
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
        Video hướng dẫn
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
