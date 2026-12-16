"use client";

import { clsx } from "clsx";
import { Check, Info } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { giftRibbon } from "@/lib/giftForm";
import { studentApi } from "@/lib/studentApi";
import type { StudentBankInfo, StudentState } from "@/lib/studentState";
import { BankInfoDialog } from "./BankInfoDialog";
import { AppHead, BankLogo, Bottom, EndBlock, useStepBack, useStepNav } from "./parts";
import { SupportButton } from "./SupportButton";

const pickedMark = (
  <span className="anim-pop absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-accent text-on-accent ring-2 ring-bg">
    <Check size={15} strokeWidth={3} aria-hidden />
  </span>
);

// Thẻ theo phác thảo 2026-12-16: logo lệch phải để không chạm dải băng; tên đứng trước số tiền cho trình đọc màn hình.
function BankCard({ bank, nameId }: { bank: StudentBankInfo; nameId: string }) {
  const { gift } = bank;
  const amount = gift && giftRibbon(gift);
  return (
    <>
      <span
        className={clsx(
          "flex w-full rounded-t-[15px] bg-white",
          gift ? "justify-end pt-[42px] pr-[3px] pl-5" : "justify-center px-3.5 pt-3.5",
        )}
      >
        <span className="w-full max-w-[124px]">
          <BankLogo src={bank.logoUrl} plain />
        </span>
      </span>
      <span className="grid flex-1 content-start gap-px px-2.5 pt-1 pb-3.5 text-[15px] leading-tight font-semibold">
        <span id={nameId}>{bank.name}</span>
        {gift?.coins && <span className="text-[13px] text-gift-ink">và voucher</span>}
      </span>
      {amount && (
        <span className="gift-ribbon">
          <span
            className={clsx(
              "gift-ribbon-band leading-none font-bold tracking-[-0.01em]",
              amount.length > 9 ? "text-[13px]" : "text-[15.5px]",
            )}
          >
            <span className="text-[11px] font-semibold tracking-normal">Tặng</span>
            {amount}
          </span>
        </span>
      )}
    </>
  );
}

type Edit = () => Promise<string | null>;

// Đầu trang của các màn dừng ở bước 2: bấm bước 1 thì chờ tải thông tin đã khai rồi mới chuyển màn.
function EditHead({ onEdit }: { onEdit: Edit }) {
  const nav = useStepNav();
  const [error, setError] = useState("");
  useStepBack(nav, async () => {
    nav.setPending(1);
    setError((await onEdit()) ?? "");
    nav.setPending(null);
  });
  return (
    <>
      <AppHead title="Chọn ngân hàng" />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </>
  );
}

export function ChooseBanks({
  state,
  notice,
  onDone,
  onEdit,
}: {
  state: StudentState;
  notice?: string;
  onDone: (notice?: string, bankIds?: string[]) => void;
  onEdit: Edit;
}) {
  const banks = state.eligibleBanks;
  // Còn đúng 1 ngân hàng thì chọn sẵn; còn nhiều thì chọn từ 1 tới hết.
  const single = banks.length === 1;
  const [picked, setPicked] = useState<string[]>([]);
  const [info, setInfo] = useState<StudentBankInfo | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const nav = useStepNav();
  const editing = nav.pending === 1;
  useStepBack(nav, async () => {
    nav.setPending(1);
    setError((await onEdit()) ?? "");
    nav.setPending(null);
  });
  const chosen = single ? [banks[0].id] : picked;

  const toggle = (id: string) =>
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  async function submit() {
    setPending(true);
    const r = await studentApi("POST", "/api/customers/me/banks", { bankIds: chosen });
    if (r.ok) return onDone(undefined, chosen);
    setPending(false);
    // Số ngân hàng còn lượt đổi giữa chừng (hết lượt, hay được trả lượt): tải lại danh sách để chọn lại; câu 400 đã có ở dòng gợi ý nên không nhắc lại.
    if (r.status === 409 || r.field === "bankIds")
      return onDone(r.status === 409 ? r.message : undefined);
    setError(r.message);
  }

  const message = error || notice;
  return (
    <>
      <AppHead title="Chọn ngân hàng" />
      <p className="text-sm text-text-2" aria-live="polite">
        {single
          ? "Chỉ còn 1 ngân hàng chưa có tài khoản."
          : `Chọn một hay nhiều ngân hàng. Đã chọn ${chosen.length}.`}
      </p>
      <ul className="anim-stagger mt-4 grid grid-cols-2 gap-4">
        {banks.map((b) => {
          const slot = chosen.indexOf(b.id) + 1;
          const box = clsx(
            "relative flex h-full w-full flex-col rounded-2xl border bg-card text-center",
            slot ? "border-accent shadow-md ring-1 ring-accent" : "border-field-border shadow-sm",
          );
          const nameId = `bank-name-${b.id}`;
          return (
            <li key={b.id} className="relative">
              {single ? (
                <div className={box}>
                  <BankCard bank={b} nameId={nameId} />
                  {pickedMark}
                </div>
              ) : (
                <button
                  type="button"
                  aria-pressed={slot > 0}
                  onClick={() => toggle(b.id)}
                  className={clsx(box, "text-text")}
                >
                  <BankCard bank={b} nameId={nameId} />
                  {slot > 0 && pickedMark}
                </button>
              )}
              {/* Tên nút không chứa tên ngân hàng để không lẫn với nút chọn; tên ngân hàng đi theo aria-describedby. */}
              <button
                type="button"
                aria-label="Thông tin"
                aria-describedby={nameId}
                onClick={() => setInfo(b)}
                className="absolute -right-2.5 -bottom-2.5 z-10 grid size-7 place-items-center rounded-full bg-card text-accent-ink shadow-md ring-1 ring-line transition-transform duration-200 hover:scale-110 active:scale-95"
              >
                <Info size={15} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      {message && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {message}
        </p>
      )}
      {info && (
        <BankInfoDialog
          bank={info}
          pick={
            single
              ? undefined
              : { picked: chosen.includes(info.id), onToggle: () => toggle(info.id) }
          }
          onClose={() => setInfo(null)}
        />
      )}
      <SupportButton state={state} raised />
      <Bottom sticky>
        <Button large block disabled={!chosen.length || pending || editing} onClick={submit}>
          Tiếp tục
        </Button>
      </Bottom>
    </>
  );
}

export function BanksFull({ state, onEdit }: { state: StudentState; onEdit: Edit }) {
  return (
    <>
      <EditHead onEdit={onEdit} />
      <EndBlock mark title="Ngân hàng đã hết lượt trong tháng này" />
      <SupportButton state={state} />
    </>
  );
}
