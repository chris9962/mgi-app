"use client";

import { clsx } from "clsx";
import { ImagePlus, Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClass } from "@/components/ui/Field";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { apiSend } from "@/lib/api";
import { GuideForm } from "@/lib/bankForm";
import { STEP_TITLES } from "@/lib/guideSteps";
import { MAX_IMAGE_BYTES } from "@/lib/imageKey";
import { GuidePreview } from "./GuidePreview";
import {
  ClipField,
  GuideStepCard,
  STEP_NUMBER,
  StepNumberBadge,
  type StepKey,
  type StepsDraft,
} from "./GuideStepCard";

type Slot = {
  key: string;
  id?: string;
  name: string;
  sampleKey: string | null;
  checkName: boolean;
  checkCode: boolean;
};

// savedSteps: hướng dẫn đã lưu bước; chưa lưu mà người quản không sửa 3 bước mẫu thì Lưu không ghi các bước.
type Draft = {
  key: string;
  id?: string;
  name: string;
  steps: StepsDraft;
  savedSteps: boolean;
  slots: Slot[];
  seenSlotIds: string[];
  codeCount: number;
};

type LoadedGuide = {
  id: string;
  name: string;
  steps: StepsDraft | null;
  slots: (Omit<Slot, "key"> & { id: string })[];
  codeCount: number;
};

let counter = 0;
const localKey = () => `new-${++counter}`;
const TOO_LARGE = "Ảnh lớn hơn 20 MB.";
const photoErrorId = (key: string) => `guide-photo-${key}-error`;
const sampleSrc = (key: string) => `/api/admin/images?key=${encodeURIComponent(key)}`;
const thumbClass =
  "grid h-19 w-15 flex-none place-items-center overflow-hidden rounded-md border border-line bg-surface text-text-3 hover:border-accent disabled:cursor-not-allowed disabled:opacity-60";
const iconButtonClass =
  "mt-0.5 grid size-9 flex-none place-items-center rounded-lg border border-line text-text-2 hover:bg-surface disabled:cursor-not-allowed disabled:opacity-60";

const CLIP_TOO_LARGE = "Clip lớn hơn 20 MB.";

const LINK_KINDS = [
  { value: "one", label: "Một link" },
  { value: "two", label: "Hai link" },
] as const;
const GUIDE_TAB =
  "flex h-[38px] items-center gap-2 rounded-[10px] border px-3.5 text-sm font-semibold";

const LINK_KIND =
  "flex h-9 items-center gap-2 rounded-[10px] border border-field-border px-3 text-[13.5px] has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent-ink";

const defaultSteps = (appName: string | null): StepsDraft => ({
  download: {
    title: STEP_TITLES.download(appName),
    description: "",
    linkKind: "one",
    url: "",
    appStoreUrl: "",
    googlePlayUrl: "",
  },
  code: { title: STEP_TITLES.code, description: "", showCode: true },
  clip: { title: STEP_TITLES.clip, description: "", clipKey: null, clipName: null },
});

// Ngân hàng có 2 bước cố định nên chỉ nhập tên, video, ảnh cần nộp; ví giữ form 3 bước và cột Xem trước (chốt 2026-12-16).
export function GuideDialog({
  bankId,
  bankName,
  kind,
  appName,
  onClose,
}: {
  bankId: string;
  bankName: string;
  kind: "bank" | "wallet";
  appName: string | null;
  onClose: () => void;
}) {
  const isWallet = kind === "wallet";
  const [guides, setGuides] = useState<Draft[] | null>(null);
  const [currentKey, setCurrentKey] = useState("");
  const [previewHtml, setPreviewHtml] = useState<Partial<Record<StepKey, string>>>({});
  const [activeStep, setActiveStep] = useState<StepKey | null>(null);
  const [clipUploading, setClipUploading] = useState(false);
  const [clipError, setClipError] = useState<string | null>(null);
  const clipInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<{ key: string; message: string } | null>(null);
  const [zoomedKey, setZoomedKey] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadFor = useRef<string | null>(null);
  const seenGuideIds = useRef<string[]>([]);
  const current = guides?.find((g) => g.key === currentKey) ?? null;

  // Tải các hướng dẫn đang lưu của ngân hàng từ máy chủ khi mở hộp thoại.
  useEffect(() => {
    let stale = false;
    fetch(`/api/admin/banks/${bankId}/guide`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((g: { guides: LoadedGuide[] }) => {
        if (stale) return;
        seenGuideIds.current = g.guides.map((x) => x.id);
        const drafts = g.guides.map((x) => ({
          key: x.id,
          id: x.id,
          name: x.name,
          steps: x.steps ?? defaultSteps(appName),
          savedSteps: Boolean(x.steps),
          slots: x.slots.length
            ? x.slots.map((s) => ({ ...s, key: s.id }))
            : [{ key: localKey(), name: "", sampleKey: null, checkName: true, checkCode: true }],
          seenSlotIds: x.slots.map((s) => s.id),
          codeCount: x.codeCount,
        }));
        setGuides(drafts);
        setCurrentKey(drafts[0]?.key ?? "");
      })
      .catch(() => !stale && setError("Không tải được hướng dẫn."));
    return () => {
      stale = true;
    };
  }, [bankId, appName]);

  const patchGuide = (key: string, change: (g: Draft) => Partial<Draft>) =>
    setGuides((list) => list?.map((g) => (g.key === key ? { ...g, ...change(g) } : g)) ?? null);

  // Khoá khung là duy nhất trong mọi hướng dẫn: ảnh tải xong sau khi đổi hướng dẫn vẫn vào đúng khung.
  const patch = (key: string, change: Partial<Slot>) =>
    setGuides(
      (list) =>
        list?.map((g) => ({
          ...g,
          slots: g.slots.map((s) => (s.key === key ? { ...s, ...change } : s)),
        })) ?? null,
    );

  function select(key: string) {
    setCurrentKey(key);
    setPreviewHtml({});
    setActiveStep(null);
    setClipError(null);
  }

  function addGuide() {
    if (!guides || !current) return;
    const names = new Set(guides.map((g) => g.name.trim().toLocaleLowerCase("vi")));
    let n = guides.length + 1;
    while (names.has(`hướng dẫn ${n}`)) n += 1;
    const copy: Draft = {
      key: localKey(),
      name: `Hướng dẫn ${n}`,
      steps: structuredClone(current.steps),
      savedSteps: current.savedSteps,
      slots: current.slots.map((s) => ({
        key: localKey(),
        name: s.name,
        sampleKey: s.sampleKey,
        checkName: s.checkName,
        checkCode: s.checkCode,
      })),
      seenSlotIds: [],
      codeCount: 0,
    };
    setGuides([...guides, copy]);
    select(copy.key);
  }

  function removeGuide(key: string) {
    const rest = (guides ?? []).filter((g) => g.key !== key);
    setGuides(rest);
    select(rest[0].key);
  }

  async function upload(file: File) {
    const key = uploadFor.current;
    if (!key) return;
    setError("");
    // Kiểm ở cả hai đầu như imageProblem của mgst-app: Nginx chặn file trên 22 MB bằng trang HTML trước khi tới app.
    if (file.size > MAX_IMAGE_BYTES) return setPhotoError({ key, message: TOO_LARGE });
    setPhotoError(null);
    setUploading(key);
    const body = new FormData();
    body.set("file", file);
    const res = await fetch("/api/admin/uploads?folder=samples", { method: "POST", body }).catch(
      () => null,
    );
    const data = await res?.json().catch(() => null);
    setUploading(null);
    if (!res?.ok)
      return setPhotoError({
        key,
        message: res?.status === 413 ? TOO_LARGE : (data?.message ?? "Không tải được ảnh mẫu."),
      });
    patch(key, { sampleKey: data.key });
  }

  const patchStep = <K extends StepKey>(guideKey: string, key: K, change: Partial<StepsDraft[K]>) =>
    patchGuide(guideKey, (g) => ({ steps: { ...g.steps, [key]: { ...g.steps[key], ...change } } }));

  // CKEditor báo bản đầu tiên ngay khi tải xong: chỉ ghi vào bản nháp khi chữ khác bản đang có.
  function describeStep(key: StepKey, html: string) {
    if (!current) return;
    setPreviewHtml((all) => ({ ...all, [key]: html }));
    if (html !== current.steps[key].description) patchStep(current.key, key, { description: html });
  }

  async function uploadClip(file: File) {
    if (!current) return;
    const guideKey = current.key;
    setError("");
    if (file.size > MAX_IMAGE_BYTES) return setClipError(CLIP_TOO_LARGE);
    setClipError(null);
    setClipUploading(true);
    const body = new FormData();
    body.set("file", file);
    const res = await fetch("/api/admin/uploads?folder=guides", { method: "POST", body }).catch(
      () => null,
    );
    const data = await res?.json().catch(() => null);
    setClipUploading(false);
    if (!res?.ok)
      return setClipError(
        res?.status === 413 ? CLIP_TOO_LARGE : (data?.message ?? "Không tải được clip."),
      );
    patchStep(guideKey, "clip", { clipKey: data.key, clipName: file.name });
  }

  async function save() {
    if (!guides) return;
    const raw = {
      guides: guides.map((g) => ({
        ...(g.id ? { id: g.id } : {}),
        name: g.name,
        ...(!isWallet
          ? { video: { clipKey: g.steps.clip.clipKey, clipName: g.steps.clip.clipName } }
          : g.savedSteps || JSON.stringify(g.steps) !== JSON.stringify(defaultSteps(appName))
            ? { steps: g.steps }
            : {}),
        slots: g.slots.map(({ id, name, sampleKey, checkName, checkCode }) => ({
          ...(id ? { id } : {}),
          name,
          sampleKey,
          checkName,
          checkCode,
        })),
        seenSlotIds: g.seenSlotIds,
      })),
      seenGuideIds: seenGuideIds.current,
    };
    const parsed = GuideForm.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const [, index, part, step] = issue?.path ?? [];
      // Lỗi nằm ở hướng dẫn khác: mở hướng dẫn đó để người sửa thấy ô lỗi.
      if (typeof index === "number" && guides[index].key !== currentKey) select(guides[index].key);
      return setError(
        part === "steps"
          ? `Bước ${STEP_NUMBER[step as StepKey]}: ${issue.message}`
          : (issue?.message ?? "Dữ liệu không hợp lệ."),
      );
    }
    setPending(true);
    const r = await apiSend("PUT", `/api/admin/banks/${bankId}/guide`, raw);
    setPending(false);
    if (!r.ok) return setError(r.message);
    onClose();
  }

  const slots = current?.slots ?? null;
  const setStep = <K extends StepKey>(key: K, change: Partial<StepsDraft[K]>) =>
    current && patchStep(current.key, key, change);
  const setSlots = (change: (list: Slot[]) => Slot[]) =>
    current && patchGuide(current.key, (g) => ({ slots: change(g.slots) }));

  const samples = (slots ?? []).flatMap((s, i) =>
    s.sampleKey
      ? [
          {
            key: s.key,
            src: sampleSrc(s.sampleKey),
            alt: `Ảnh mẫu ${s.name || `ảnh ${i + 1}`}`,
            caption: `${i + 1}. ${s.name || `Ảnh ${i + 1}`}`,
          },
        ]
      : [],
  );

  const clipField = current && (
    <>
      <input
        ref={clipInput}
        type="file"
        accept="video/mp4"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void uploadClip(file);
        }}
      />
      <ClipField
        label={isWallet ? "Clip" : "Video hướng dẫn"}
        clipKey={current.steps.clip.clipKey}
        clipName={current.steps.clip.clipName}
        uploading={clipUploading}
        error={clipError}
        onPick={() => clipInput.current?.click()}
        onRemove={() => setStep("clip", { clipKey: null, clipName: null })}
      />
    </>
  );

  return (
    <>
      <Dialog
        open
        width={isWallet ? 1200 : 640}
        title={`Hướng dẫn mở tài khoản - ${bankName}`}
        onClose={onClose}
        dismissible={!pending}
        footer={
          <>
            {/* Hộp dài hơn màn hình: lỗi đặt cạnh nút Lưu để người sửa thấy ngay khi bấm. */}
            {error && (
              <p role="alert" className="mr-auto text-[12.5px] text-danger">
                {error}
              </p>
            )}
            <Button variant="secondary" disabled={pending} onClick={onClose}>
              Huỷ
            </Button>
            <Button
              onClick={save}
              disabled={pending || !guides || uploading !== null || clipUploading}
            >
              Lưu
            </Button>
          </>
        }
      >
        {!guides && !error && <p className="text-sm text-text-3">Đang tải…</p>}
        {/* Chỉ hiện ô nhập khi đã tải xong, không thì dữ liệu tải về sau ghi đè lên chữ người dùng vừa gõ. */}
        {guides && current && slots && (
          <div className="-mx-5 flex flex-wrap items-center gap-2 border-b border-line px-5 pb-3">
            <div role="tablist" aria-label="Hướng dẫn của ngân hàng" className="contents">
              {guides.map((g, i) => (
                <button
                  key={g.key}
                  id={`guide-tab-${g.key}`}
                  type="button"
                  role="tab"
                  aria-selected={g.key === current.key}
                  aria-controls="guide-panel"
                  tabIndex={g.key === current.key ? 0 : -1}
                  onClick={() => g.key !== current.key && select(g.key)}
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                    e.preventDefault();
                    const step = e.key === "ArrowRight" ? 1 : guides.length - 1;
                    const next = guides[(i + step) % guides.length].key;
                    select(next);
                    document.getElementById(`guide-tab-${next}`)?.focus();
                  }}
                  className={clsx(
                    GUIDE_TAB,
                    g.key === current.key
                      ? "border-accent bg-accent-soft ring-1 ring-accent"
                      : "border-field-border bg-card hover:bg-surface",
                  )}
                >
                  {g.name.trim() || `Hướng dẫn ${i + 1}`}
                  <span className="rounded-full bg-surface px-2 py-px text-xs font-semibold text-text-2 tabular-nums">
                    {g.codeCount} mã
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={addGuide}
              className={clsx(
                GUIDE_TAB,
                "border-dashed border-field-border text-text-2 hover:bg-surface",
              )}
            >
              <Plus size={16} aria-hidden />
              Thêm hướng dẫn
            </button>
          </div>
        )}
        {guides && current && slots && (
          <div
            id="guide-panel"
            role="tabpanel"
            aria-labelledby={`guide-tab-${current.key}`}
            className={clsx(isWallet && "grid grid-cols-[minmax(0,1fr)_392px] items-start gap-5")}
          >
            {/* key theo hướng dẫn: đổi hướng dẫn thì ô Mô tả CKEditor dựng lại với chữ của hướng dẫn mới. */}
            <div key={current.key} className="flex min-w-0 flex-col gap-3.5">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Field id="guide-name" label="Tên hướng dẫn" required>
                    <input
                      id="guide-name"
                      aria-required
                      value={current.name}
                      onChange={(e) => patchGuide(current.key, () => ({ name: e.target.value }))}
                      className={inputClass}
                    />
                  </Field>
                </div>
                {/* Mã giới thiệu phải chọn một hướng dẫn: hướng dẫn còn mã chọn và hướng dẫn cuối cùng không xoá được. */}
                <button
                  type="button"
                  aria-label={`Xoá hướng dẫn ${current.name.trim() || "này"}`}
                  disabled={current.codeCount > 0 || guides.length === 1}
                  onClick={() => removeGuide(current.key)}
                  className="mb-0.5 grid size-9 flex-none place-items-center rounded-lg border border-line text-text-2 hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Trash2 size={16} aria-hidden />
                </button>
              </div>
              {isWallet ? (
                <>
                  <GuideStepCard
                    n={1}
                    name="Tải app"
                    title={current.steps.download.title}
                    description={current.steps.download.description}
                    active={activeStep === "download"}
                    onActive={() => setActiveStep("download")}
                    onTitle={(title) => setStep("download", { title })}
                    onDescription={(html) => describeStep("download", html)}
                  >
                    <fieldset className="flex flex-col gap-1.5">
                      <legend className="sr-only">Số link tải app</legend>
                      <div className="flex gap-2">
                        {LINK_KINDS.map((k) => (
                          <label key={k.value} className={LINK_KIND}>
                            <input
                              type="radio"
                              name="guide-link-kind"
                              checked={current.steps.download.linkKind === k.value}
                              onChange={() => setStep("download", { linkKind: k.value })}
                              className="accent-accent"
                            />
                            {k.label}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    {current.steps.download.linkKind === "one" ? (
                      <Field id="guide-app-link" label="Link tải app" required>
                        <input
                          id="guide-app-link"
                          aria-required
                          value={current.steps.download.url}
                          inputMode="url"
                          onChange={(e) => setStep("download", { url: e.target.value })}
                          className={inputClass}
                        />
                      </Field>
                    ) : (
                      <div className="grid grid-cols-2 gap-3">
                        <Field id="guide-app-store" label="Link App Store" required>
                          <input
                            id="guide-app-store"
                            aria-required
                            value={current.steps.download.appStoreUrl}
                            inputMode="url"
                            onChange={(e) => setStep("download", { appStoreUrl: e.target.value })}
                            className={inputClass}
                          />
                        </Field>
                        <Field id="guide-google-play" label="Link Google Play" required>
                          <input
                            id="guide-google-play"
                            aria-required
                            value={current.steps.download.googlePlayUrl}
                            inputMode="url"
                            onChange={(e) => setStep("download", { googlePlayUrl: e.target.value })}
                            className={inputClass}
                          />
                        </Field>
                      </div>
                    )}
                  </GuideStepCard>
                  <GuideStepCard
                    n={2}
                    name="Mã giới thiệu"
                    title={current.steps.code.title}
                    description={current.steps.code.description}
                    active={activeStep === "code"}
                    onActive={() => setActiveStep("code")}
                    onTitle={(title) => setStep("code", { title })}
                    onDescription={(html) => describeStep("code", html)}
                  >
                    <Checkbox
                      label="Hiện mã giới thiệu"
                      checked={current.steps.code.showCode}
                      onChange={(e) => setStep("code", { showCode: e.target.checked })}
                    />
                  </GuideStepCard>
                  <GuideStepCard
                    n={3}
                    name="Clip"
                    title={current.steps.clip.title}
                    description={current.steps.clip.description}
                    active={activeStep === "clip"}
                    onActive={() => setActiveStep("clip")}
                    onTitle={(title) => setStep("clip", { title })}
                    onDescription={(html) => describeStep("clip", html)}
                  >
                    {clipField}
                  </GuideStepCard>
                  <div className="flex items-center gap-2.5 rounded-2xl border border-dashed border-field-border px-3.5 py-3 text-sm text-text-2">
                    <StepNumberBadge n={4} muted />
                    Gửi ảnh chụp màn hình: lấy từ mục Ảnh cần nộp bên dưới
                  </div>
                </>
              ) : (
                clipField
              )}
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-1.5 text-[13px] text-text-2">
                  Ảnh cần nộp
                  <span aria-hidden="true" className="text-danger">
                    {" *"}
                  </span>
                </legend>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void upload(file);
                  }}
                />
                {slots?.map((s, i) => {
                  const label = s.name || `ảnh ${i + 1}`;
                  const describedBy = photoError?.key === s.key ? photoErrorId(s.key) : undefined;
                  const pickSample = () => {
                    uploadFor.current = s.key;
                    fileInput.current?.click();
                  };
                  // Mỗi lần chỉ tải một ảnh: uploading chỉ giữ một khung, ảnh thứ hai đang tải mà Lưu đã mở thì khung đó mất ảnh.
                  const changeButton = (className: string, content: ReactNode) => (
                    <button
                      type="button"
                      aria-label={`Đổi ảnh mẫu của ${label}`}
                      aria-describedby={describedBy}
                      title="Đổi ảnh mẫu"
                      disabled={uploading !== null}
                      onClick={pickSample}
                      className={className}
                    >
                      {content}
                    </button>
                  );
                  return (
                    <div key={s.key} className="flex items-start gap-2.5">
                      {s.sampleKey ? (
                        <button
                          type="button"
                          aria-label={`Xem ảnh mẫu của ${label} cỡ lớn`}
                          disabled={uploading === s.key}
                          onClick={() => setZoomedKey(s.key)}
                          className={`${thumbClass} cursor-zoom-in`}
                        >
                          {uploading === s.key ? (
                            "…"
                          ) : (
                            <img
                              src={sampleSrc(s.sampleKey)}
                              alt=""
                              className="size-full object-contain"
                            />
                          )}
                        </button>
                      ) : (
                        changeButton(
                          thumbClass,
                          uploading === s.key ? "…" : <ImagePlus size={20} aria-hidden />,
                        )
                      )}
                      <div className="flex flex-1 flex-col gap-1">
                        <input
                          aria-label={`Tên ảnh ${i + 1}`}
                          aria-required
                          value={s.name}
                          placeholder="Ví dụ: Ảnh màn hình chính"
                          onChange={(e) => patch(s.key, { name: e.target.value })}
                          className={inputClass}
                        />
                        <div className="flex flex-wrap items-center gap-x-3 text-[13px] text-text-2">
                          <span>Kiểm trên ảnh</span>
                          <Checkbox
                            label="Họ tên"
                            checked={s.checkName}
                            onChange={(e) => patch(s.key, { checkName: e.target.checked })}
                          />
                          <Checkbox
                            label="Mã giới thiệu"
                            checked={s.checkCode}
                            onChange={(e) => patch(s.key, { checkCode: e.target.checked })}
                          />
                        </div>
                        {photoError?.key === s.key && (
                          <span
                            id={photoErrorId(s.key)}
                            role="alert"
                            className="text-[12.5px] text-danger"
                          >
                            {photoError.message}
                          </span>
                        )}
                      </div>
                      {s.sampleKey &&
                        changeButton(iconButtonClass, <ImagePlus size={16} aria-hidden />)}
                      <button
                        type="button"
                        aria-label={`Bỏ ${s.name || `ảnh ${i + 1}`}`}
                        onClick={() => setSlots((list) => list.filter((x) => x.key !== s.key))}
                        className="mt-0.5 grid size-9 flex-none place-items-center rounded-lg border border-line text-text-2 hover:bg-surface"
                      >
                        <X size={16} aria-hidden />
                      </button>
                    </div>
                  );
                })}
                <Button
                  variant="secondary"
                  className="self-start"
                  onClick={() =>
                    setSlots((list) => [
                      ...list,
                      {
                        key: localKey(),
                        name: "",
                        sampleKey: null,
                        checkName: false,
                        checkCode: false,
                      },
                    ])
                  }
                >
                  <Plus size={16} aria-hidden />
                  Thêm ảnh
                </Button>
              </fieldset>
            </div>
            {isWallet && (
              <div className="sticky top-0">
                <GuidePreview
                  steps={current.steps}
                  previewHtml={previewHtml}
                  activeKey={activeStep}
                  slotCount={slots.length}
                  appName={appName}
                />
              </div>
            )}
          </div>
        )}
      </Dialog>
      {/* Đặt ngoài Dialog: sự kiện close của trình xem ảnh nổi theo cây React lên tới Dialog và đóng luôn hộp Hướng dẫn. */}
      {zoomedKey !== null && (
        <ImageLightbox
          photos={samples}
          startIndex={samples.findIndex((p) => p.key === zoomedKey)}
          onClose={() => setZoomedKey(null)}
        />
      )}
    </>
  );
}
