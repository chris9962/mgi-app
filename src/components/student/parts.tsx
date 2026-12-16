import { clsx } from "clsx";
import { Check, Gift, Landmark } from "lucide-react";
import { createContext, use, useImperativeHandle, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { bankGiftLabel } from "@/lib/giftForm";
import type { StudentBank } from "@/lib/studentState";

// plain: thẻ ở bước Chọn ngân hàng có nền trắng sẵn nên logo không cần khung viền.
export function BankLogo({ src, plain }: { src: string | null; plain?: boolean }) {
  if (!src)
    return (
      <span
        aria-hidden
        className={clsx(
          "grid aspect-[8/3] w-full place-items-center text-text-3",
          !plain && "rounded-lg bg-surface",
        )}
      >
        <Landmark size={26} />
      </span>
    );
  // Logo tải lên hay có nền trong suốt: nền trắng như ảnh QR để chữ tối của logo đọc được ở giao diện tối.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className={clsx(
        "aspect-[8/3] w-full object-contain",
        !plain && "rounded-lg bg-white ring-1 ring-line",
      )}
    />
  );
}

// Đầu trang đứng yên khi đổi bước: StudentApp giữ logo, thông tin học sinh, thanh bước và chỗ chứa nút ở cuối đầu trang.
// Ảnh đang tải lên báo về StudentApp để khoá thanh hồ sơ: đổi hồ sơ lúc này thì ảnh mất mà không báo.
export const UploadContext = createContext<((busy: boolean) => void) | null>(null);

export const HeadSlotContext = createContext<HTMLElement | null>(null);

// Màn thuộc 3 bước đã có tên bước trên thanh bước, màn Kết quả có họ tên ở đầu trang: tiêu đề chỉ dành cho trình đọc màn hình.
// shown: màn không thuộc 3 bước hiện tiêu đề ở đầu nội dung. action: nút ở cuối đầu trang.
export function AppHead({
  title,
  shown,
  action,
}: {
  title: string;
  shown?: boolean;
  action?: ReactNode;
}) {
  const slot = use(HeadSlotContext);
  return (
    <>
      <h1
        className={
          shown ? "anim-fade mb-3 text-lg leading-tight font-bold tracking-tight" : "sr-only"
        }
      >
        {title}
      </h1>
      {action && slot && createPortal(action, slot)}
    </>
  );
}

type BackStep = 1 | 2;
type StepNav = {
  pending: BackStep | null;
  setPending: (step: BackStep | null) => void;
  handle: RefObject<((step: BackStep) => void) | null>;
};

// Thanh bước nằm ở StudentApp để không dựng lại khi đổi màn; màn đang đứng giữ phần xử lý khi bấm bước đã xong.
export const StepNavContext = createContext<StepNav | null>(null);

export function useStepNav() {
  return use(StepNavContext)!;
}

export function useStepBack(nav: StepNav, onBack: (step: BackStep) => void) {
  useImperativeHandle(nav.handle, () => onBack);
}

const STEP_LABEL = ["Thông tin", "Chọn ngân hàng", "Mở tài khoản"];

// onBack: cho bấm các bước đã xong để quay lại; pendingStep là bước đang chờ máy chủ trước khi chuyển màn.
export function Steps({
  current,
  onBack,
  pendingStep,
}: {
  current: 1 | 2 | 3;
  onBack?: (step: BackStep) => void;
  pendingStep?: BackStep | null;
}) {
  return (
    // max-content: chữ bước không xuống dòng; ba chữ cần 271px, màn 320px còn 288px.
    <ol aria-label="Các bước" className="grid grid-cols-[repeat(3,minmax(max-content,1fr))] gap-3">
      {STEP_LABEL.map((label, i) => {
        const n = i + 1;
        const state = n < current ? "done" : n === current ? "on" : "todo";
        const pending = pendingStep === n;
        const look = (
          <>
            <span
              aria-hidden
              className={clsx(
                "h-1 rounded-full transition-colors duration-500",
                state === "done" && "bg-ok",
                state === "on" && "bg-accent",
                state === "todo" && "bg-line",
              )}
            />
            <span
              className={clsx(
                "flex items-center gap-[3px] text-xs whitespace-nowrap",
                state === "on" ? "font-bold text-text" : "text-text-2",
              )}
            >
              {pending ? (
                <span
                  aria-hidden
                  className="size-3 animate-spin rounded-full border-2 border-ok/30 border-t-ok-ink"
                />
              ) : (
                state === "done" && (
                  <Check aria-hidden size={12} strokeWidth={3} className="text-ok-ink" />
                )
              )}
              {label}
              {state === "done" && <span className="sr-only">, đã xong</span>}
            </span>
          </>
        );
        return (
          <li key={label} aria-current={state === "on" ? "step" : undefined}>
            {onBack && state === "done" ? (
              // Đệm trên dưới để vùng bấm cao hơn vạch và chữ mà dòng bước không cao thêm.
              // aria-label: tên tính từ chữ có thêm dấu cách trước phần ẩn ", đã xong".
              <button
                type="button"
                aria-label={`${label}, đã xong`}
                disabled={pendingStep != null}
                onClick={() => onBack(n as BackStep)}
                className="-my-2 grid w-full cursor-pointer gap-1.5 py-2 text-left disabled:cursor-default"
              >
                {look}
              </button>
            ) : (
              <div className="grid gap-1.5">{look}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function NumberedSteps({ steps }: { steps: string[] }) {
  return (
    <ol className="flex flex-col gap-2.5 text-sm">
      {steps.map((step, i) => (
        <li key={step} className="flex items-center gap-2.5">
          <span
            aria-hidden
            className="grid size-6 flex-none place-items-center rounded-full bg-accent-soft text-xs font-bold text-accent-ink"
          >
            {i + 1}
          </span>
          {step}
        </li>
      ))}
    </ol>
  );
}

// Màn chỉ có khối này (H0, lỗi tải) thì tiêu đề là h1; màn có AppHead thì là h2.
export function EndBlock({
  title,
  hint,
  mark,
  icon,
  main,
}: {
  title: string;
  hint?: string;
  mark?: boolean;
  icon?: ReactNode;
  main?: boolean;
}) {
  const Heading = main ? "h1" : "h2";
  return (
    <div className="anim-stagger flex flex-1 flex-col items-center justify-center gap-2 py-10 text-center">
      {(mark || icon) && (
        <span
          aria-hidden
          className="mb-1 grid size-14 place-items-center rounded-full bg-accent-soft text-xl font-bold text-accent-ink"
        >
          {icon ?? "!"}
        </span>
      )}
      <Heading className="text-lg font-semibold">{title}</Heading>
      {hint && <p className="text-sm text-text-2">{hint}</p>}
    </div>
  );
}

// sticky: nút chính luôn nằm ở mép dưới màn hình khi nội dung dài hơn màn hình; -mb-6 bù khoảng đệm dưới của khung trang.
export function Bottom({ children, sticky }: { children: ReactNode; sticky?: boolean }) {
  if (sticky)
    return (
      <div className="sticky bottom-0 z-10 -mx-4 mt-auto -mb-6 pt-6">
        <div className="flex flex-col gap-2 border-t border-line bg-bg/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          {children}
        </div>
      </div>
    );
  return <div className="mt-auto flex flex-col gap-2 pt-6">{children}</div>;
}

// Mã Ngân hàng tự chuyển: ngân hàng chuyển sau khi học sinh gửi kiểm tra, nên dòng hiện cả lúc Chờ kiểm tra và Không đạt (chốt 2026-12-10).
// Chủ dự án chốt 2026-12-11: ngân hàng chỉ một câu, không ghi tên vì thẻ ngân hàng đã có tên.
export function BankGiftLine({
  name,
  gift,
  className,
}: {
  name: string;
  gift: NonNullable<StudentBank["gift"]>;
  className?: string;
}) {
  const [Icon, title, line] = gift.coins
    ? [Gift, `${name} tặng ${bankGiftLabel(gift)}`, "Xem trong app Shopee"]
    : [Landmark, `Ngân hàng tặng ${bankGiftLabel(gift)} vào tài khoản`, null];
  return (
    <div
      className={clsx(
        "flex flex-col gap-0.5 rounded-[10px] bg-surface px-2.5 py-2 text-[13px] text-text-2",
        className,
      )}
    >
      <strong className="flex items-center gap-1.5 text-sm text-text">
        <Icon size={16} aria-hidden className="flex-none text-accent-ink" />
        <span className="wrap-anywhere">{title}</span>
      </strong>
      {line && <span>{line}</span>}
    </div>
  );
}
