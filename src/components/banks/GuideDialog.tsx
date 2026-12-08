"use client";

import { ImagePlus, Plus, X } from "lucide-react";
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

export function GuideDialog({
  bankId,
  bankName,
  appName,
  onClose,
}: {
  bankId: string;
  bankName: string;
  appName: string | null;
  onClose: () => void;
}) {
  // Hướng dẫn CKEditor cũ không sửa ở đây nữa: gửi lại nguyên bản để ngân hàng chưa nhập bước vẫn hiện bản cũ.
  const [steps, setSteps] = useState<StepsDraft>(() => defaultSteps(appName));
  // Ngân hàng chưa lưu bước nào mà người quản không sửa 3 bước mẫu: Lưu không ghi các bước, học sinh vẫn thấy hướng dẫn cũ.
  const savedSteps = useRef(false);
  const [previewHtml, setPreviewHtml] = useState<Partial<Record<StepKey, string>>>({});
  const [activeStep, setActiveStep] = useState<StepKey | null>(null);
  const [clipUploading, setClipUploading] = useState(false);
  const [clipError, setClipError] = useState<string | null>(null);
  const clipInput = useRef<HTMLInputElement>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<{ key: string; message: string } | null>(null);
  const [zoomedKey, setZoomedKey] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadFor = useRef<string | null>(null);
  const seenSlotIds = useRef<string[]>([]);

  // Tải hướng dẫn đang lưu của ngân hàng từ máy chủ khi mở hộp thoại.
  useEffect(() => {
    let stale = false;
    fetch(`/api/admin/banks/${bankId}/guide`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((g: { steps: StepsDraft | null; slots: Omit<Slot, "key">[] }) => {
        if (stale) return;
        seenSlotIds.current = g.slots.flatMap((s) => (s.id ? [s.id] : []));
        if (g.steps) {
          savedSteps.current = true;
          setSteps(g.steps);
        }
        setSlots(
          g.slots.length
            ? g.slots.map((s) => ({ ...s, key: s.id ?? localKey() }))
            : [{ key: localKey(), name: "", sampleKey: null, checkName: true, checkCode: true }],
        );
      })
      .catch(() => !stale && setError("Không tải được hướng dẫn."));
    return () => {
      stale = true;
    };
  }, [bankId]);

  const patch = (key: string, change: Partial<Slot>) =>
    setSlots((list) => list?.map((s) => (s.key === key ? { ...s, ...change } : s)) ?? null);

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

  const patchStep = <K extends StepKey>(key: K, change: Partial<StepsDraft[K]>) =>
    setSteps((all) => ({ ...all, [key]: { ...all[key], ...change } }));

  // CKEditor báo bản đầu tiên ngay khi tải xong: chỉ ghi vào bản nháp khi chữ khác bản đang có.
  function describeStep(key: StepKey, html: string) {
    setPreviewHtml((all) => ({ ...all, [key]: html }));
    if (html !== steps[key].description) patchStep(key, { description: html });
  }

  async function uploadClip(file: File) {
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
    patchStep("clip", { clipKey: data.key, clipName: file.name });
  }

  async function save() {
    if (!slots) return;
    const raw = {
      ...(savedSteps.current || JSON.stringify(steps) !== JSON.stringify(defaultSteps(appName))
        ? { steps }
        : {}),
      slots: slots.map(({ id, name, sampleKey, checkName, checkCode }) => ({
        ...(id ? { id } : {}),
        name,
        sampleKey,
        checkName,
        checkCode,
      })),
      seenSlotIds: seenSlotIds.current,
    };
    const parsed = GuideForm.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const step = issue?.path[0] === "steps" ? (issue.path[1] as StepKey) : undefined;
      return setError(
        step
          ? `Bước ${STEP_NUMBER[step]}: ${issue.message}`
          : (issue?.message ?? "Dữ liệu không hợp lệ."),
      );
    }
    setPending(true);
    const r = await apiSend("PUT", `/api/admin/banks/${bankId}/guide`, raw);
    setPending(false);
    if (!r.ok) return setError(r.message);
    onClose();
  }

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

  return (
    <>
      <Dialog
        open
        width={1200}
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
              disabled={pending || !slots || uploading !== null || clipUploading}
            >
              Lưu
            </Button>
          </>
        }
      >
        {!slots && !error && <p className="text-sm text-text-3">Đang tải…</p>}
        {/* Chỉ hiện ô nhập khi đã tải xong, không thì dữ liệu tải về sau ghi đè lên chữ người dùng vừa gõ. */}
        {slots && (
          <div className="grid grid-cols-[minmax(0,1fr)_392px] items-start gap-5">
            <div className="flex min-w-0 flex-col gap-3.5">
              <GuideStepCard
                n={1}
                name="Tải app"
                title={steps.download.title}
                description={steps.download.description}
                active={activeStep === "download"}
                onActive={() => setActiveStep("download")}
                onTitle={(title) => patchStep("download", { title })}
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
                          checked={steps.download.linkKind === k.value}
                          onChange={() => patchStep("download", { linkKind: k.value })}
                          className="accent-accent"
                        />
                        {k.label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                {steps.download.linkKind === "one" ? (
                  <Field id="guide-app-link" label="Link tải app">
                    <input
                      id="guide-app-link"
                      value={steps.download.url}
                      inputMode="url"
                      onChange={(e) => patchStep("download", { url: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <Field id="guide-app-store" label="Link App Store">
                      <input
                        id="guide-app-store"
                        value={steps.download.appStoreUrl}
                        inputMode="url"
                        onChange={(e) => patchStep("download", { appStoreUrl: e.target.value })}
                        className={inputClass}
                      />
                    </Field>
                    <Field id="guide-google-play" label="Link Google Play">
                      <input
                        id="guide-google-play"
                        value={steps.download.googlePlayUrl}
                        inputMode="url"
                        onChange={(e) => patchStep("download", { googlePlayUrl: e.target.value })}
                        className={inputClass}
                      />
                    </Field>
                  </div>
                )}
              </GuideStepCard>
              <GuideStepCard
                n={2}
                name="Mã giới thiệu"
                title={steps.code.title}
                description={steps.code.description}
                active={activeStep === "code"}
                onActive={() => setActiveStep("code")}
                onTitle={(title) => patchStep("code", { title })}
                onDescription={(html) => describeStep("code", html)}
              >
                <Checkbox
                  label="Hiện mã giới thiệu"
                  checked={steps.code.showCode}
                  onChange={(e) => patchStep("code", { showCode: e.target.checked })}
                />
              </GuideStepCard>
              <GuideStepCard
                n={3}
                name="Clip"
                title={steps.clip.title}
                description={steps.clip.description}
                active={activeStep === "clip"}
                onActive={() => setActiveStep("clip")}
                onTitle={(title) => patchStep("clip", { title })}
                onDescription={(html) => describeStep("clip", html)}
              >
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
                  clipKey={steps.clip.clipKey}
                  clipName={steps.clip.clipName}
                  uploading={clipUploading}
                  error={clipError}
                  onPick={() => clipInput.current?.click()}
                  onRemove={() => patchStep("clip", { clipKey: null, clipName: null })}
                />
              </GuideStepCard>
              <div className="flex items-center gap-2.5 rounded-2xl border border-dashed border-field-border px-3.5 py-3 text-sm text-text-2">
                <StepNumberBadge n={4} muted />
                Nộp ảnh: lấy từ mục Ảnh cần nộp bên dưới
              </div>
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-1.5 text-[13px] text-text-2">Ảnh cần nộp</legend>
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
                        onClick={() =>
                          setSlots((list) => list?.filter((x) => x.key !== s.key) ?? null)
                        }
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
                      ...(list ?? []),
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
            <div className="sticky top-0">
              <GuidePreview
                steps={steps}
                previewHtml={previewHtml}
                activeKey={activeStep}
                slotCount={slots.length}
                appName={appName}
              />
            </div>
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
