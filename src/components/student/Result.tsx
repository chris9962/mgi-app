"use client";

import { Clock, Download, Gift, Plus, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { StatusTag, type Tone } from "@/components/ui/StatusTag";
import { formatDateTime } from "@/lib/dates";
import { giftAmountLabel } from "@/lib/giftForm";
import { markThanksSeen, thanksSeen } from "@/lib/studentDevice";
import type {
  CustomerBankStatus,
  StudentGift,
  StudentState,
  StudentVoucher,
} from "@/lib/studentState";
import { GIFT_LABEL } from "./GiftDialog";
import { AppHead, BankLogo } from "./parts";
import { SupportButton } from "./SupportButton";
import { ThanksDialog } from "./ThanksDialog";
import { ZaloCopyOpen } from "./ZaloCopyOpen";

const STATUS: Record<CustomerBankStatus, { label: string; tone: Tone }> = {
  selected: { label: "Đang tạo", tone: "neutral" },
  pending: { label: "Chờ kiểm tra", tone: "progress" },
  passed: { label: "Đạt", tone: "ok" },
  failed: { label: "Không đạt", tone: "danger" },
};

function BuyGuide({ message, zaloOaUrl }: { message: string; zaloOaUrl: string }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-[15px] font-semibold">Sao chép tin nhắn, dán vào Zalo OA và gửi</h3>
      {/* Không chép được bằng nút thì một cú bấm chọn hết câu để chép tay. */}
      <p className="w-full rounded-xl bg-surface px-3.5 py-2.5 text-sm leading-relaxed wrap-anywhere select-all">
        {message}
      </p>
      <ZaloCopyOpen url={zaloOaUrl} text={message} label="Sao chép và mở Zalo OA" />
    </div>
  );
}

function VoucherCard({ voucher, zaloOaUrl }: { voucher: StudentVoucher; zaloOaUrl: string }) {
  const { certificate } = voucher;
  return (
    <section
      aria-labelledby="voucher-title"
      className="mt-4 flex flex-col gap-4 rounded-2xl border border-line bg-card p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="voucher-title" className="flex items-center gap-2 text-[15px] font-semibold">
          <ShieldCheck size={18} aria-hidden className="text-accent-ink" />
          {certificate ? certificate.product : "Bảo hiểm PVI"}
        </h2>
        {voucher.state === "ordered" && (
          <StatusTag size="md" tone="progress">
            Đang tạo bảo hiểm
          </StatusTag>
        )}
        {voucher.state === "insured" && (
          <StatusTag size="md" tone="ok">
            Đã có bảo hiểm
          </StatusTag>
        )}
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="text-[13px] text-text-2">
          {certificate ? "Số giấy chứng nhận" : "Mã voucher"}
        </span>
        <strong className="font-mono text-lg break-all select-all">
          {certificate ? certificate.number : voucher.code}
        </strong>
      </div>
      {voucher.state === "issued" && zaloOaUrl && (
        <BuyGuide message={voucher.message} zaloOaUrl={zaloOaUrl} />
      )}
      {certificate && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- link S3 có hạn, next/image không tải được */}
          <img
            src={certificate.url}
            alt={`Giấy chứng nhận ${certificate.number}`}
            className="w-full rounded-xl border border-line bg-white"
          />
          <a
            href={certificate.downloadUrl}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-[10px] border border-accent px-4 text-sm font-semibold text-accent-ink hover:bg-accent-soft/40"
          >
            <Download size={16} aria-hidden />
            Tải ảnh
          </a>
        </>
      )}
    </section>
  );
}

// Quà 20.000 đồng mỗi ngân hàng từ ngân hàng thứ 2: đã khai thì hiện nơi nhận và trạng thái chuyển, chưa khai thì có nút nhập.
function GiftCard({
  gifts,
  logoOf,
  onGift,
}: {
  gifts: StudentGift[];
  logoOf: (bankId: string) => string | null;
  onGift: (bankId: string) => void;
}) {
  if (!gifts.length) return null;
  const title = `Quà ${giftAmountLabel(gifts.length)}`;
  return (
    <section
      aria-label={title}
      className="mt-4 flex flex-col gap-3 rounded-2xl border border-line bg-card p-4 shadow-sm"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="grid size-10 flex-none place-items-center rounded-full bg-accent-soft text-accent-ink"
        >
          <Gift size={20} />
        </span>
        <strong className="text-[15px]">{title}</strong>
      </div>
      <ul className="flex flex-col gap-3">
        {gifts.map((g) => (
          <li key={g.bankId} className="flex items-center gap-3 border-t border-line pt-3 text-sm">
            <span className="w-[72px] flex-none">
              <BankLogo src={logoOf(g.claim?.bankId ?? g.bankId)} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <strong>{GIFT_LABEL}</strong>
              {g.claim ? (
                <>
                  <span className="text-text-2 wrap-anywhere">
                    {g.claim.bankName}{" "}
                    <span className="font-mono text-text">{g.claim.accountNumber}</span>
                  </span>
                  <span className={g.claim.paidAt ? "font-semibold text-ok-ink" : "text-text-2"}>
                    {g.claim.paidAt ? `Đã chuyển ${formatDateTime(g.claim.paidAt)}` : "Chờ chuyển"}
                  </span>
                </>
              ) : (
                <span className="text-text-2 wrap-anywhere">{g.bankName}</span>
              )}
            </div>
            {!g.claim && (
              <Button
                variant="secondary"
                onClick={() => onGift(g.bankId)}
                aria-label={`Nhận quà ${g.bankName}`}
              >
                Nhận quà
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export const logoOf = (state: StudentState) => (bankId: string) =>
  state.banks.find((b) => b.bankId === bankId)?.logoUrl ?? null;

// holdThanks: hộp Nhận quà đang mở thì lời cảm ơn chờ, mở sau khi hộp quà đóng.
export function Result({
  state,
  onAddMore,
  onGift,
  holdThanks,
}: {
  state: StudentState;
  onAddMore?: () => void;
  onGift: (bankId: string) => void;
  holdThanks: boolean;
}) {
  const customerId = state.customer.id;
  const [thanksOpen, setThanksOpen] = useState(() => !thanksSeen(localStorage, customerId));
  return (
    <>
      <AppHead title={`${state.customer.fullName} - ${state.customer.className}`} />
      {/* Kiểm tra xong thì nhãn Đạt, Không đạt của từng ngân hàng đã đủ; chỉ lúc chờ mới cần dòng giờ gửi. */}
      {!state.reviewedAt && state.submittedAt && (
        <p className="flex items-center gap-2 text-sm text-text-2">
          <span
            aria-hidden
            className="anim-pop grid size-9 flex-none place-items-center rounded-full bg-accent-soft text-accent-ink"
          >
            <Clock size={18} />
          </span>
          {`Đã gửi ${formatDateTime(state.submittedAt)}. Nhân viên kiểm tra trong giờ làm việc.`}
        </p>
      )}
      <ul
        aria-label="Ngân hàng đã gửi"
        className="anim-stagger my-4 flex flex-col divide-y divide-line rounded-2xl border border-line bg-card shadow-sm"
      >
        {state.banks.map((b) => (
          <li key={b.id} className="flex items-center gap-3 px-4 py-3">
            <span className="w-[72px] flex-none">
              <BankLogo src={b.logoUrl} />
            </span>
            <strong className="min-w-0 flex-1 text-[15px] wrap-anywhere">{b.name}</strong>
            <StatusTag size="md" tone={STATUS[b.status].tone}>
              {STATUS[b.status].label}
            </StatusTag>
          </li>
        ))}
      </ul>
      {/* Màn Kết quả dài vì ảnh giấy chứng nhận: nút nằm ngay dưới danh sách ngân hàng để thấy được khi chưa cuộn. */}
      {onAddMore && (
        <button
          type="button"
          onClick={onAddMore}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-[10px] border border-accent bg-card px-4 text-[15px] font-semibold text-accent-ink hover:bg-accent-soft/40 active:bg-accent-soft/60"
        >
          <Plus size={18} aria-hidden />
          Mở thêm ngân hàng
        </button>
      )}
      <GiftCard gifts={state.gifts} logoOf={logoOf(state)} onGift={onGift} />
      {state.voucher && <VoucherCard voucher={state.voucher} zaloOaUrl={state.zaloOaUrl} />}
      {thanksOpen && !holdThanks && state.thanksText && (
        <ThanksDialog
          text={state.thanksText}
          onClose={() => {
            markThanksSeen(localStorage, customerId);
            setThanksOpen(false);
          }}
        />
      )}
      <SupportButton state={state} />
    </>
  );
}
