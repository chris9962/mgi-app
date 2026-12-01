"use client";

import { ClipboardCheck, Clock, Download, ExternalLink, Gift, ShieldCheck } from "lucide-react";
import { useState, type ReactNode } from "react";
import { QrPreview } from "@/components/settings/QrPreview";
import { Button } from "@/components/ui/Button";
import { StatusTag, type Tone } from "@/components/ui/StatusTag";
import { formatDateTime } from "@/lib/dates";
import { markThanksSeen, thanksSeen } from "@/lib/studentDevice";
import type { CustomerBankStatus, StudentState, StudentVoucher } from "@/lib/studentState";
import { CopyButton } from "./CopyButton";
import { GIFT_LABEL } from "./GiftDialog";
import { AppHead, Bottom, ZaloBox } from "./parts";
import { ThanksDialog } from "./ThanksDialog";

const STATUS: Record<CustomerBankStatus, { label: string; tone: Tone }> = {
  selected: { label: "Đang tạo", tone: "neutral" },
  pending: { label: "Chờ kiểm tra", tone: "progress" },
  passed: { label: "Đạt", tone: "ok" },
  failed: { label: "Không đạt", tone: "danger" },
};

function Step({ n, title, children }: { n: number; title: string; children?: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className="grid size-7 flex-none place-items-center rounded-full bg-accent-soft text-[13px] font-semibold text-accent-ink"
      >
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <h3 className="text-[15px] font-semibold">{title}</h3>
        {children}
      </div>
    </li>
  );
}

function BuySteps({ message, zaloOaUrl }: { message: string; zaloOaUrl: string }) {
  return (
    <ol className="flex flex-col gap-4">
      <Step n={1} title="Sao chép tin nhắn">
        {/* Không chép được bằng nút thì một cú bấm chọn hết câu để chép tay. */}
        <p className="w-full rounded-xl bg-surface px-3.5 py-2.5 text-sm leading-relaxed wrap-anywhere select-all">
          {message}
        </p>
        <CopyButton value={message} />
      </Step>
      <Step n={2} title="Mở Zalo OA">
        <div className="flex items-center gap-3">
          <QrPreview value={zaloOaUrl} label="QR mở Zalo OA" />
          <a
            href={zaloOaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-accent px-4 text-sm font-semibold text-on-accent hover:opacity-90"
          >
            <ExternalLink size={16} aria-hidden />
            Mở Zalo OA
          </a>
        </div>
      </Step>
      <Step n={3} title="Dán và gửi" />
    </ol>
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
        {voucher.state === "confirmed" && (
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
        <BuySteps message={voucher.message} zaloOaUrl={zaloOaUrl} />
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

// Quà 20.000 đồng: đã khai tài khoản thì hiện nơi nhận và trạng thái chuyển; đủ điều kiện mà chưa khai thì có nút nhập.
function GiftCard({ gift, onGift }: { gift: StudentState["gift"]; onGift: () => void }) {
  if (!gift.eligible) return null;
  return (
    <section
      aria-label={`Quà ${GIFT_LABEL}`}
      className="mt-4 flex items-center gap-3 rounded-2xl border border-line bg-card p-4 shadow-sm"
    >
      <span
        aria-hidden
        className="grid size-10 flex-none place-items-center rounded-full bg-accent-soft text-accent-ink"
      >
        <Gift size={20} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
        <strong className="text-[15px]">Quà {GIFT_LABEL}</strong>
        {gift.claim ? (
          <>
            <span className="text-text-2 wrap-anywhere">
              {gift.claim.bankName}{" "}
              <span className="font-mono text-text">{gift.claim.accountNumber}</span>
            </span>
            <span className="text-text-2">
              {gift.claim.paidAt ? `Đã chuyển ${formatDateTime(gift.claim.paidAt)}` : "Chờ chuyển"}
            </span>
          </>
        ) : (
          <span className="text-text-2">Mở từ ngân hàng thứ hai.</span>
        )}
      </div>
      {!gift.claim && (
        <Button variant="secondary" onClick={onGift}>
          Nhận quà
        </Button>
      )}
    </section>
  );
}

// holdThanks: hộp Nhận quà đang mở thì lời cảm ơn chờ, mở sau khi hộp quà đóng.
export function Result({
  state,
  onAddMore,
  onGift,
  holdThanks,
}: {
  state: StudentState;
  onAddMore?: () => void;
  onGift: () => void;
  holdThanks: boolean;
}) {
  const customerId = state.customer.id;
  const [thanksOpen, setThanksOpen] = useState(() => !thanksSeen(localStorage, customerId));
  return (
    <>
      <AppHead title={`${state.customer.fullName} - ${state.customer.className}`} />
      <p className="flex items-center gap-2 text-sm text-text-2">
        {(state.reviewedAt || state.submittedAt) && (
          <span
            aria-hidden
            className="anim-pop grid size-9 flex-none place-items-center rounded-full bg-accent-soft text-accent-ink"
          >
            {state.reviewedAt ? <ClipboardCheck size={18} /> : <Clock size={18} />}
          </span>
        )}
        {state.reviewedAt
          ? `Kiểm tra xong ${formatDateTime(state.reviewedAt)}`
          : state.submittedAt
            ? `Đã gửi ${formatDateTime(state.submittedAt)}. Nhân viên kiểm tra trong giờ làm việc.`
            : ""}
      </p>
      <ul
        aria-label="Ngân hàng đã gửi"
        className="anim-stagger my-4 flex flex-col divide-y divide-line rounded-2xl border border-line bg-card shadow-sm"
      >
        {state.banks.map((b) => (
          <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-3">
            <strong className="text-[15px]">{b.name}</strong>
            <StatusTag size="md" tone={STATUS[b.status].tone}>
              {STATUS[b.status].label}
            </StatusTag>
          </li>
        ))}
      </ul>
      <GiftCard gift={state.gift} onGift={onGift} />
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
      <Bottom>
        {onAddMore && (
          <Button large block onClick={onAddMore}>
            Mở thêm ngân hàng
          </Button>
        )}
        <ZaloBox url={state.zaloUrl} />
      </Bottom>
    </>
  );
}
