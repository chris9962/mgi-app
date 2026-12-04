"use client";

import { clsx } from "clsx";
import { Check } from "lucide-react";
import { useRef, useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import type { StudentState } from "@/lib/studentState";
import { ChooseBanks } from "./ChooseBanks";
import { OpenAccount } from "./OpenAccount";
import { HeadSlotContext, StepNavContext } from "./parts";

export type AddStart = { step: 1 | 2; bankId?: string };

const noEdit = async () => null;

function SheetSteps({
  current,
  pending,
  onBack,
}: {
  current: 1 | 2;
  pending: boolean;
  onBack?: () => void;
}) {
  const done = current === 2;
  const mark = "grid size-6 flex-none place-items-center rounded-full border-2 text-xs font-bold";
  const first = (
    <>
      <span
        aria-hidden
        className={clsx(
          mark,
          done ? "border-ok bg-ok text-on-accent" : "border-accent bg-accent text-on-accent",
        )}
      >
        {pending ? (
          <span className="size-3 animate-spin rounded-full border-2 border-on-accent/40 border-t-on-accent" />
        ) : done ? (
          <Check size={13} strokeWidth={3} />
        ) : (
          1
        )}
      </span>
      Chọn ngân hàng
      {done && <span className="sr-only">, đã xong</span>}
    </>
  );
  return (
    <ol aria-label="Các bước" className="flex items-center gap-2 text-[13px] font-semibold">
      <li aria-current={done ? undefined : "step"} className="flex flex-1 items-center gap-2">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            disabled={pending}
            className="-m-1 flex items-center gap-2 rounded-lg p-1 hover:bg-surface"
          >
            {first}
          </button>
        ) : (
          <span className="flex items-center gap-2">{first}</span>
        )}
        <span aria-hidden className={clsx("h-0.5 flex-1 rounded", done ? "bg-ok" : "bg-line")} />
      </li>
      <li
        aria-current={done ? "step" : undefined}
        className={clsx("flex items-center gap-2", !done && "text-text-2")}
      >
        <span
          aria-hidden
          className={clsx(
            mark,
            done ? "border-accent bg-accent text-on-accent" : "border-field-border bg-card",
          )}
        >
          2
        </span>
        Mở tài khoản
      </li>
    </ol>
  );
}

// Mở thêm ngân hàng sau lần gửi kiểm tra đầu tiên (chốt 2026-12-04): chọn ngân hàng rồi mở tài khoản trong hộp, trang vẫn là màn Kết quả.
export function AddBanksDialog({
  state,
  start,
  onClose,
  onChange,
  onSubmitted,
}: {
  state: StudentState;
  start: AddStart;
  onClose: () => void;
  onChange: () => Promise<void>;
  onSubmitted: (submitted: number) => void;
}) {
  const [step, setStep] = useState(start.step);
  const [startBank, setStartBank] = useState(start.bankId);
  const [notice, setNotice] = useState<string>();
  const [pending, setPending] = useState<1 | 2 | null>(null);
  const handle = useRef<((step: 1 | 2) => void) | null>(null);
  const openIds = state.banks.filter((b) => b.status === "selected").map((b) => b.id);
  // Ngân hàng gửi xong trong hộp giữ tab (nhãn đã gửi) tới khi hộp đóng.
  const [shown, setShown] = useState(openIds);
  if (openIds.some((id) => !shown.includes(id))) setShown([...new Set([...shown, ...openIds])]);
  const banks = state.banks.filter((b) => shown.includes(b.id));
  const current = step === 2 && banks.length ? 2 : 1;
  const canChoose = state.school.active && state.eligibleBanks.length > 0;

  return (
    <Sheet
      title="Mở thêm ngân hàng"
      onClose={onClose}
      dismissible={pending === null}
      head={
        <SheetSteps
          current={current}
          pending={pending !== null}
          // Bước 1 của hộp là bước 2 (chọn ngân hàng) của OpenAccount: bỏ ngân hàng chưa gửi rồi chọn lại.
          onBack={current === 2 && state.school.active ? () => handle.current?.(2) : undefined}
        />
      }
    >
      <HeadSlotContext value={null}>
        <StepNavContext value={{ pending, setPending, handle }}>
          {current === 1 ? (
            canChoose ? (
              <ChooseBanks
                key={state.eligibleBanks.map((b) => b.id).join()}
                state={state}
                notice={notice}
                onDone={async (message, chosen) => {
                  setNotice(message);
                  await onChange();
                  // Giữ chỗ lỗi thì ở lại bước 1 chọn lại; bước 2 còn ngân hàng chưa gửi có sẵn sẽ che câu báo lỗi.
                  if (!chosen) return;
                  setStartBank(chosen[0]);
                  setStep(2);
                }}
                onEdit={noEdit}
              />
            ) : (
              <p role="alert" className="text-sm text-danger">
                {notice ??
                  (state.school.active ? "Không còn ngân hàng nào để mở thêm." : "Trường đã đóng.")}
              </p>
            )
          ) : (
            <OpenAccount
              state={{ ...state, banks }}
              inDialog
              startBank={startBank}
              onChange={onChange}
              onEdit={noEdit}
              onSubmitted={(submitted, left) => {
                if (!left) onClose();
                onSubmitted(submitted);
              }}
              onBackToBanks={async () => {
                setNotice(undefined);
                await onChange();
                setStep(1);
                setPending(null);
              }}
            />
          )}
        </StepNavContext>
      </HeadSlotContext>
    </Sheet>
  );
}
