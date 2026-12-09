"use client";

import { clsx } from "clsx";
import { Copy, ExternalLink, QrCode } from "lucide-react";
import type { ReactNode } from "react";
import { DownloadLink, StepClip } from "@/components/guide/GuideSteps";
import { appLinksOf } from "@/lib/guideSteps";
import { mediaSrc, type StepKey, type StepsDraft } from "./GuideStepCard";

// Màn điện thoại xem trước theo cách A của web học sinh. Viền cam đứt là bước đang sửa.
// previewHtml: bản CKEditor của chính hộp này dựng, có sau khi ô Mô tả tải xong; không hiện thẳng chuỗi đọc từ máy chủ.
export function GuidePreview({
  steps,
  previewHtml,
  activeKey,
  slotCount,
  appName,
}: {
  steps: StepsDraft;
  previewHtml: Partial<Record<StepKey, string>>;
  activeKey: StepKey | null;
  slotCount: number;
  appName: string | null;
}) {
  const { download, code, clip } = steps;
  const text = (key: StepKey) =>
    previewHtml[key] ? (
      <div className="guide-content guide-step">
        <div className="ck ck-content" dangerouslySetInnerHTML={{ __html: previewHtml[key] }} />
      </div>
    ) : null;
  return (
    <div className="flex flex-col items-center gap-2.5">
      <span className="text-[13px] text-text-2">Xem trước</span>
      <div
        data-student-colors
        className="flex w-[360px] flex-col gap-3 rounded-3xl border border-field-border bg-bg px-4 pt-3.5 pb-5 text-text"
      >
        <ol className="flex flex-col">
          <PreviewStep n={1} active={activeKey === "download"} title={download.title}>
            {text("download")}
            <DownloadLink newTab appName={appName} links={appLinksOf(download)} />
          </PreviewStep>
          <PreviewStep n={2} active={activeKey === "code"} title={code.title}>
            {text("code")}
            <SampleCode showCode={code.showCode} />
          </PreviewStep>
          <PreviewStep n={3} last={!slotCount} active={activeKey === "clip"} title={clip.title}>
            {text("clip")}
            {clip.clipKey && <StepClip width={110} alt={clip.title} url={mediaSrc(clip.clipKey)} />}
          </PreviewStep>
          {slotCount > 0 && (
            <PreviewStep n={4} last active={false} title={`Gửi ảnh chụp màn hình 0/${slotCount}`} />
          )}
        </ol>
      </div>
    </div>
  );
}

function PreviewStep({
  n,
  last = false,
  active,
  title,
  children,
}: {
  n: number;
  last?: boolean;
  active: boolean;
  title: string;
  children?: ReactNode;
}) {
  return (
    <li
      className={clsx(
        "relative grid grid-cols-[28px_1fr] gap-x-3 rounded-xl",
        last ? "pb-0" : "pb-5",
        active && "mb-3.5 p-1.5 pb-2.5 outline-2 outline-offset-4 outline-accent outline-dashed",
      )}
    >
      {!last && (
        <span aria-hidden className="absolute top-[30px] bottom-0.5 left-[13px] w-0.5 bg-line" />
      )}
      <span
        aria-hidden
        className="grid size-7 place-items-center rounded-full bg-accent text-sm font-bold text-on-accent"
      >
        {n}
      </span>
      <div className="flex min-w-0 flex-col gap-2.5 pt-[3px]">
        <span className="text-[15.5px] leading-snug font-bold">{title}</span>
        {children}
      </div>
    </li>
  );
}

// Ô mã mẫu theo phác thảo: hiện mã thì ghi MÃ MẪU; ẩn mã thì chỉ có QR và nút Mở link QR như học sinh thấy.
function SampleCode({ showCode }: { showCode: boolean }) {
  if (showCode)
    return (
      <div className="flex rounded-2xl border border-line bg-card p-3 shadow-sm">
        <div className="flex flex-col items-start gap-1.5">
          <span className="text-[13px] text-text-2">Mã giới thiệu</span>
          <div className="flex items-center gap-2">
            <strong className="font-mono text-lg">MÃ MẪU</strong>
            <span
              aria-hidden
              className="grid size-10 place-items-center rounded-[10px] border border-line text-text"
            >
              <Copy size={16} />
            </span>
          </div>
        </div>
      </div>
    );
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-3 shadow-sm">
      <span
        aria-hidden
        className="grid size-40 place-items-center self-center rounded-lg border border-line text-text-2"
      >
        <QrCode size={72} />
      </span>
      <span className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] border border-line px-3.5 text-sm font-semibold">
        <ExternalLink size={14} aria-hidden />
        Mở link QR
      </span>
    </div>
  );
}
