"use client";

import { clsx } from "clsx";
import { Check, ExternalLink, ImageUp, Send } from "lucide-react";
import { use, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { GuideSteps, GuideVideoButton, type GuideItem } from "@/components/guide/GuideSteps";
import { RequiredVideo } from "@/components/guide/RequiredVideo";
import {
  codeDisplayOf,
  guideCodes,
  openAppTitle,
  photoStepLocked,
  type GuideCode,
} from "@/lib/guideSteps";
import { Button } from "@/components/ui/Button";
import { ImageLightbox } from "@/components/ui/ImageLightbox";
import { StatusTag, type Tone } from "@/components/ui/StatusTag";
import { ConfirmDialog } from "@/components/users/ConfirmDialog";
import type { GuideProgressStep } from "@/lib/customerForm";
import { studentApi } from "@/lib/studentApi";
import {
  photosEditable,
  type CustomerBankStatus,
  type StudentBank,
  type StudentState,
} from "@/lib/studentState";
import { BankPhotosDialog } from "./BankPhotosDialog";
import { CopyButton, RequiredCopyButton } from "./CopyButton";
import {
  AppHead,
  BankGiftLine,
  BankLogo,
  Bottom,
  UploadContext,
  useStepBack,
  useStepNav,
} from "./parts";
import { PhotoSlot } from "./PhotoSlot";
import { SupportButton } from "./SupportButton";

const complete = (b: StudentBank) => b.slots.every((s) => s.photo);
const isOpen = (b: StudentBank) => b.status === "selected";

const SENT: Record<
  Exclude<CustomerBankStatus, "selected">,
  { label: string; tone: Tone; hint: string }
> = {
  pending: {
    label: "Chờ kiểm tra",
    tone: "progress",
    hint: "Đã gửi kiểm tra. Nhân viên kiểm tra trong giờ làm việc.",
  },
  passed: { label: "Đạt", tone: "ok", hint: "Đã kiểm tra xong." },
  failed: { label: "Không đạt", tone: "danger", hint: "Đã kiểm tra xong." },
};

const qrImage = (bank: StudentBank) =>
  bank.qrUrl && (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={bank.qrUrl}
      alt={`QR mã giới thiệu ${bank.name}`}
      width={160}
      height={160}
      className="size-40 self-center rounded-lg border border-line bg-white object-contain"
    />
  );

const BOX = "flex flex-col gap-3 rounded-2xl border border-line bg-card p-3 shadow-sm";

// Như CopyValue của mgst-app: không chép được bằng nút thì một cú bấm chọn hết mã để chép tay.
function CodeValue({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5">
      <span className="text-[13px] text-text-2">{label}</span>
      <div className="flex max-w-full items-center gap-2">
        <strong className="min-w-0 break-all font-mono text-lg select-all">{value}</strong>
        {children}
      </div>
    </div>
  );
}

// Bước 1 của ngân hàng: link của mã giới thiệu cũng là link tải app. Mở ngay trong trang như nút Tải app (việc #94): tab mới để lại trang trắng sau khi sang App Store.
// Mã hiện theo lựa chọn của hướng dẫn mà mã giới thiệu đang chọn (chốt 2026-12-25). required: mỗi mã có nút Sao chép có chữ, học sinh bấm đủ thì bước Gửi ảnh mới mở.
// Nút Mở link QR không khoá theo mã: điện thoại chỉ giữ một mã vừa sao chép, học sinh qua lại giữa app và web để dán từng mã.
function OpenAppBox({
  bank,
  codes,
  required,
  linkOpened,
  onCopied,
  onOpenLink,
}: {
  bank: StudentBank;
  codes: (GuideCode & { copied: boolean })[];
  required: boolean;
  linkOpened: boolean;
  onCopied: (step: GuideCode["step"]) => void;
  onOpenLink: () => void;
}) {
  if (!bank.qrUrl && !bank.openUrl && !codes.length) return null;
  return (
    <div className={BOX}>
      {qrImage(bank)}
      {codes.map((c) => (
        <CodeValue key={c.step} label={c.label} value={c.value}>
          {required ? (
            <RequiredCopyButton
              value={c.value}
              label={c.copyLabel}
              copied={c.copied}
              onCopied={() => onCopied(c.step)}
            />
          ) : (
            <CopyButton value={c.value} label={c.copyLabel} />
          )}
        </CodeValue>
      ))}
      {bank.openUrl && (
        <a
          href={bank.openUrl}
          rel="noopener noreferrer"
          onClick={onOpenLink}
          className={clsx(
            "inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-[10px] border border-transparent bg-accent p-3.5 text-[15px] leading-[1.2] font-semibold text-on-accent hover:bg-accent-hover active:bg-accent-ink",
            !linkOpened && "anim-need",
          )}
        >
          <ExternalLink size={17} aria-hidden />
          Mở link QR
        </a>
      )}
    </div>
  );
}

type PanelProps = {
  bank: StudentBank;
  // Thanh bước của trang, thanh tab ngân hàng: hàng số bước dính ngay dưới các thanh này.
  under: { steps: boolean; tabs: boolean };
  // Tab của ngân hàng đang hiện và không có hộp nào khác đang mở: màn video hướng dẫn được tự mở.
  autoVideo: boolean;
  onSaved: () => Promise<void>;
  onBusy: (slotId: string, busy: boolean) => void;
  onChangePhotos: () => void;
};

function BankPanel({ bank, under, autoVideo, onSaved, onBusy, onChangePhotos }: PanelProps) {
  const done = bank.slots.filter((s) => s.photo).length;
  const samples = bank.slots.flatMap((s, i) =>
    s.sampleUrl
      ? [
          {
            slotId: s.id,
            src: s.sampleUrl,
            alt: `Ảnh mẫu ${s.name}`,
            caption: `${i + 1}. ${s.name}`,
          },
        ]
      : [],
  );
  const [sampleAt, setSampleAt] = useState<number | null>(null);
  // Máy chủ nhớ các bước này theo hồ sơ và ngân hàng; state giữ kết quả của lần bấm trên màn này tới khi hồ sơ tải lại.
  const [videoClosed, setVideoClosed] = useState(false);
  const [linkTapped, setLinkTapped] = useState(false);
  const [copiedNow, setCopiedNow] = useState<GuideCode["step"][]>([]);
  if (!isOpen(bank)) {
    const sent = SENT[bank.status as Exclude<CustomerBankStatus, "selected">];
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <StatusTag size="md" tone={sent.tone}>
            {sent.label}
          </StatusTag>
          {bank.failReason ? (
            <p className="text-sm whitespace-pre-line text-text-2 wrap-anywhere">
              {"Lý do: "}
              <span className="text-text">{bank.failReason}</span>
            </p>
          ) : (
            <p className="text-sm text-text-2">{sent.hint}</p>
          )}
        </div>
        {bank.gift && <BankGiftLine name={bank.name} gift={bank.gift} />}
        {photosEditable(bank.status) && (
          <Button variant="secondary" block onClick={onChangePhotos}>
            <ImageUp size={16} aria-hidden />
            Đổi ảnh
          </Button>
        )}
      </div>
    );
  }
  const photoList = (
    <ul className="flex flex-col gap-4">
      {bank.slots.map((slot, i) => (
        <PhotoSlot
          key={slot.id}
          index={i + 1}
          customerBankId={bank.id}
          slot={slot}
          onSaved={onSaved}
          onBusy={onBusy}
          onViewSample={() => setSampleAt(samples.findIndex((s) => s.slotId === slot.id))}
        />
      ))}
    </ul>
  );
  const lightbox = sampleAt !== null && (
    <ImageLightbox photos={samples} startIndex={sampleAt} onClose={() => setSampleAt(null)} />
  );
  const openTitle = openAppTitle(bank.appName);
  const clipUrl = bank.steps?.clip.clipUrl;
  const videoTitle = `Video hướng dẫn mở tài khoản ${bank.name}`;
  // keepalive: nút Mở link QR rời trang ngay sau cú bấm.
  const mark = (step: GuideProgressStep) =>
    void studentApi(
      "POST",
      "/api/customers/me/guide",
      { customerBankId: bank.id, step },
      { keepalive: true },
    );
  const display = codeDisplayOf(bank.steps);
  const codes = guideCodes({ ...bank, display }).map((c) => ({
    ...c,
    copied:
      copiedNow.includes(c.step) ||
      (c.step === "daoSale" ? bank.daoSaleCopied : bank.referralCodeCopied),
  }));
  const linkOpened = bank.linkOpened || linkTapped;
  const items: GuideItem[] = [
    {
      key: "open",
      title: openTitle,
      label: openTitle,
      body: (
        <>
          <OpenAppBox
            bank={bank}
            codes={codes}
            required={display === "required"}
            linkOpened={linkOpened}
            onCopied={(step) => {
              if (copiedNow.includes(step)) return;
              setCopiedNow((list) => [...list, step]);
              mark(step);
            }}
            onOpenLink={() => {
              setLinkTapped(true);
              mark("link");
            }}
          />
          {/* Nằm trong bước 1: màn video chỉ tự mở khi học sinh đang ở bước này. */}
          {clipUrl && autoVideo && !bank.videoWatched && !videoClosed && (
            <RequiredVideo
              src={clipUrl}
              title={videoTitle}
              onWatched={() => mark("video")}
              onClose={() => setVideoClosed(true)}
            />
          )}
        </>
      ),
    },
  ];
  // Gửi ảnh là bước cuối, đánh số tiếp theo (phác thảo 2026-12-07).
  if (bank.slots.length)
    items.push({
      key: "photos",
      title: `Gửi ảnh chụp màn hình ${done}/${bank.slots.length}`,
      label: "Gửi ảnh chụp màn hình",
      body: photoList,
      locked: photoStepLocked({ hasLink: Boolean(bank.openUrl), linkOpened, display, codes }),
    });
  const tabsHeight = under.tabs ? "3.75rem" : "0rem";
  const pinned = {
    top: `calc(${under.steps ? "var(--steps-h)" : "0rem"} + ${tabsHeight})`,
    below: `calc(${tabsHeight} + 4.25rem)`,
    video: clipUrl && <GuideVideoButton url={clipUrl} title={videoTitle} />,
  };
  return (
    <div className="flex flex-1 flex-col gap-2">
      <GuideSteps items={items} storageKey={bank.id} pinned={pinned} />
      {lightbox}
    </div>
  );
}

// inDialog: trong hộp Mở thêm ngân hàng; thanh 2 bước và nút Đóng của hộp thay hai nút Quay lại chọn ngân hàng, Không mở thêm ngân hàng.
// holdVideo: hộp chúc mừng, hộp Nhận quà hoặc hộp Điều khoản đang mở thì màn video hướng dẫn chờ, mở sau khi hộp đó đóng.
// onBackToBanks: trong hộp, bỏ ngân hàng chưa gửi xong thì về bước chọn ngân hàng của hộp.
type Props = {
  state: StudentState;
  inDialog?: boolean;
  startBank?: string;
  holdVideo?: boolean;
  onChange: () => Promise<void>;
  onEdit: () => Promise<string | null>;
  onBackToBanks?: () => Promise<void>;
};

export function OpenAccount({
  state,
  inDialog,
  startBank,
  holdVideo,
  onChange,
  onEdit,
  onBackToBanks,
}: Props) {
  const banks = state.banks;
  const open = banks.filter(isOpen);
  const sent = banks.filter((b) => !isOpen(b));
  // Ngân hàng đang làm vừa đủ ảnh thì chuyển Chờ kiểm tra ở máy chủ: tab tự sang ngân hàng còn đang làm. Tab đã gửi học sinh tự bấm thì giữ.
  const [picked, setPicked] = useState(() => {
    const id = startBank ?? open[0]?.id ?? banks[0]?.id ?? "";
    return { id, wasOpen: open.some((b) => b.id === id) };
  });
  const setActive = (id: string) => setPicked({ id, wasOpen: open.some((b) => b.id === id) });
  const active =
    picked.wasOpen && !open.some((b) => b.id === picked.id) && open.length ? open[0].id : picked.id;
  const [confirmBack, setConfirmBack] = useState<1 | 2 | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);
  const [error, setError] = useState("");
  const nav = useStepNav();
  const leaving = nav.pending;
  const setLeaving = nav.setPending;
  // Ngân hàng đã gửi đổi ảnh ở bước 3 như ở màn Kết quả (chốt 2026-12-11); có kết quả kiểm tra thì hộp tự đóng.
  const [photosOf, setPhotosOf] = useState<string | null>(null);
  const photosBank = banks.find((b) => b.id === photosOf && b.status === "pending");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const focusError = useRef(false);
  const current = banks.find((b) => b.id === active) ?? banks[0];
  const hasPhoto = open.some((b) => b.slots.some((s) => s.photo));
  const reportUpload = use(UploadContext);
  const markBusy = (_slotId: string, busy: boolean) => reportUpload?.(busy);
  // Ảnh vừa nộp có thể lấp đúng khung mà câu lỗi đang nhắc: câu cũ không được ở lại tới lần bấm sau.
  const photoSaved = () => {
    setError("");
    return onChange();
  };

  // Bỏ các ngân hàng chưa gửi: quay lại bước 1, bước 2, hay dừng mở thêm sau khi đã gửi ít nhất một ngân hàng.
  async function dropOpen(target: 1 | 2 | "stop"): Promise<string | null> {
    if (target !== "stop") setLeaving(target);
    setError("");
    const r = await studentApi("DELETE", "/api/customers/me/banks");
    if (r.ok) {
      // Máy chủ xoá xong mới chuyển màn. Không mở được màn sửa thông tin thì về bước chọn ngân hàng.
      if (target === 2 && onBackToBanks) await onBackToBanks();
      else if (target !== 1 || (await onEdit())) await onChange();
      return null;
    }
    // Hồ sơ đã đổi ở máy chủ (trường vừa đóng, tab khác đã gửi kiểm tra): tải lại để màn khớp máy chủ, báo lỗi ở màn chứ không ở hộp hỏi.
    if (r.status === 409) {
      await onChange();
      // Nút vừa bấm đã ẩn sau khi tải lại: không chuyển tiêu điểm thì nó rơi về đầu trang.
      focusError.current = true;
      setConfirmBack(null);
      setConfirmStop(false);
      setError(r.message);
      setLeaving(null);
      return null;
    }
    setLeaving(null);
    return r.message;
  }

  useStepBack(nav, askBack);
  async function askBack(target: 1 | 2) {
    // Đã gửi một ngân hàng thì họ tên, lớp, SĐT phụ huynh khoá theo (chốt 2026-11-17).
    if (target === 1 && sent.length) return setError("Đã gửi kiểm tra, không sửa được thông tin.");
    if (hasPhoto) return setConfirmBack(target);
    const message = await dropOpen(target);
    if (message) setError(message);
  }

  // Bàn phím trong tablist: mũi tên trái phải chuyển tab theo mẫu tab của WAI-ARIA.
  function onTabKey(event: KeyboardEvent, i: number) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (i + step + banks.length) % banks.length;
    setActive(banks[next].id);
    tabs.current[next]?.focus();
  }

  // Trong hộp chỉ một ngân hàng thì không cần thanh tab, như phác thảo 2026-12-04.
  const tabbed = !inDialog || banks.length > 1;
  return (
    <>
      <AppHead title="Mở tài khoản" />
      {/* Tên đầy đủ dài và có thể nhiều ngân hàng: tab là thẻ logo cuộn ngang, tên hiện ở dòng dưới thanh tab; không có logo thì tab ghi tên. */}
      {tabbed && (
        <div
          role="tablist"
          aria-label="Ngân hàng đã chọn"
          className={clsx(
            "sticky z-10 -mx-4 flex gap-2 overflow-x-auto bg-bg px-4 pt-1 pb-2.5 [scrollbar-width:none]",
            inDialog ? "top-0" : "top-(--steps-h)",
          )}
        >
          {banks.map((b, i) => (
            <button
              key={b.id}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${b.id}`}
              aria-controls={`panel-${b.id}`}
              aria-selected={b.id === current.id}
              tabIndex={b.id === current.id ? 0 : -1}
              onClick={() => setActive(b.id)}
              onKeyDown={(e) => onTabKey(e, i)}
              className={clsx(
                "relative w-[104px] flex-none rounded-xl border p-1.5 transition-colors duration-200",
                b.id === current.id
                  ? "border-accent bg-accent-soft/40 ring-1 ring-accent"
                  : "border-field-border bg-card",
                !isOpen(b) && "opacity-80",
              )}
            >
              {b.logoUrl ? (
                <BankLogo src={b.logoUrl} />
              ) : (
                <span
                  aria-hidden
                  className="line-clamp-2 min-h-9 text-[12px] leading-tight font-semibold"
                >
                  {b.name}
                </span>
              )}
              <span className="sr-only">
                {b.name}
                {!isOpen(b) ? ", đã gửi" : complete(b) ? ", đủ ảnh" : ", chưa đủ ảnh"}
              </span>
              {(!isOpen(b) || complete(b)) && (
                <span
                  aria-hidden
                  className={clsx(
                    "anim-pop absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full text-on-accent ring-2 ring-bg",
                    isOpen(b) ? "bg-ok" : "bg-text-2",
                  )}
                >
                  {isOpen(b) ? (
                    <Check size={12} strokeWidth={3} />
                  ) : (
                    <Send size={10} strokeWidth={3} />
                  )}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {banks.map((b) => (
        <div
          key={b.id}
          role={tabbed ? "tabpanel" : undefined}
          id={`panel-${b.id}`}
          aria-labelledby={tabbed ? `tab-${b.id}` : undefined}
          hidden={b.id !== current.id}
          className="anim-rise flex flex-1 flex-col"
        >
          <BankPanel
            bank={b}
            under={{ steps: !inDialog, tabs: tabbed }}
            autoVideo={b.id === current.id && !holdVideo}
            onSaved={photoSaved}
            onBusy={markBusy}
            onChangePhotos={() => setPhotosOf(b.id)}
          />
        </div>
      ))}
      {error && (
        <p
          ref={(el) => {
            if (!el || !focusError.current) return;
            focusError.current = false;
            el.focus();
          }}
          tabIndex={-1}
          role="alert"
          className="mt-3 text-sm text-danger"
        >
          {error}
        </p>
      )}
      {/* Đã gửi một ngân hàng thì không quay lại chọn: bỏ ngân hàng chưa gửi để xem kết quả, mở thêm từ màn Kết quả. */}
      {!inDialog && open.length > 0 && (
        <Bottom>
          {state.school.active && !sent.length && (
            <Button
              variant="secondary"
              large
              block
              disabled={leaving !== null}
              onClick={() => askBack(2)}
            >
              Quay lại chọn ngân hàng
            </Button>
          )}
          {sent.length > 0 && (
            <Button
              variant="secondary"
              large
              block
              disabled={leaving !== null}
              onClick={() => setConfirmStop(true)}
            >
              Không mở thêm ngân hàng
            </Button>
          )}
        </Bottom>
      )}
      {photosBank && (
        <BankPhotosDialog bank={photosBank} onClose={() => setPhotosOf(null)} onChange={onChange} />
      )}
      {/* Chỉ dựng hộp khi mở, như các trang quản lý: mở lại thì không còn câu lỗi của lần trước. */}
      {confirmBack && (
        <ConfirmDialog
          open
          title={confirmBack === 1 ? "Quay lại thông tin" : "Quay lại chọn ngân hàng"}
          text={
            confirmBack === 1
              ? "Xoá ảnh đã nộp và quay lại sửa thông tin?"
              : "Xoá ảnh đã nộp của ngân hàng chưa gửi và quay lại chọn ngân hàng?"
          }
          confirmLabel="Quay lại"
          danger
          onConfirm={() => dropOpen(confirmBack)}
          onClose={() => setConfirmBack(null)}
        />
      )}
      {confirmStop && (
        <ConfirmDialog
          open
          title="Không mở thêm ngân hàng"
          text="Bỏ các ngân hàng chưa gửi và xem kết quả?"
          confirmLabel="Không mở thêm"
          danger
          onConfirm={() => dropOpen("stop")}
          onClose={() => setConfirmStop(false)}
        />
      )}
      {!inDialog && <SupportButton state={state} />}
    </>
  );
}
