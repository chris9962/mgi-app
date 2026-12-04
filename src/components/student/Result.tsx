"use client";

import {
  BookOpen,
  CircleAlert,
  CircleCheck,
  Clock,
  Download,
  Gift,
  LoaderCircle,
  Plus,
  ShieldCheck,
  ShieldPlus,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { StatusTag, type Tone } from "@/components/ui/StatusTag";
import { formatDateTime } from "@/lib/dates";
import { giftAmountLabel } from "@/lib/giftForm";
import { formatPhone } from "@/lib/text";
import { markThanksSeen, thanksSeen } from "@/lib/studentDevice";
import type {
  CustomerBankStatus,
  StudentGift,
  StudentState,
  StudentVoucher,
} from "@/lib/studentState";
import { ClaimInsuranceDialog } from "./ClaimInsuranceDialog";
import { GIFT_LABEL } from "./GiftDialog";
import { AppHead, BankLogo } from "./parts";
import { SupportButton } from "./SupportButton";
import { ThanksDialog } from "./ThanksDialog";
import { VoucherGuideDialog } from "./VoucherGuideDialog";

const STATUS: Record<CustomerBankStatus, { label: string; tone: Tone }> = {
  selected: { label: "Đang tạo", tone: "neutral" },
  pending: { label: "Chờ kiểm tra", tone: "progress" },
  passed: { label: "Đạt", tone: "ok" },
  failed: { label: "Không đạt", tone: "danger" },
};

function ZaloLine({ zalo }: { zalo: StudentVoucher["zalo"] }) {
  const phone = formatPhone(zalo.phone);
  const [Icon, tone, text] =
    zalo.status === "sent"
      ? [
          CircleCheck,
          "text-ok-ink",
          `Đã gửi mã voucher qua Zalo số ${phone}${zalo.sentAt ? ` lúc ${formatDateTime(zalo.sentAt)}` : ""}`,
        ]
      : zalo.status === "failed"
        ? [CircleAlert, "text-danger", `Không gửi được mã voucher qua Zalo số ${phone}`]
        : [Clock, "text-text-2", `Mã voucher sẽ gửi qua Zalo số ${phone}`];
  return (
    <p className="flex gap-2.5 text-sm leading-relaxed">
      <Icon size={18} aria-hidden className={`mt-px flex-none ${tone}`} />
      {text}
    </p>
  );
}

// Mã voucher không hiện trên web: mã chỉ đi qua tin Zalo của phụ huynh, học sinh lấy mã ở đó rồi bấm Nhận bảo hiểm.
function VoucherCard({
  voucher,
  onGuide,
  onClaim,
}: {
  voucher: StudentVoucher;
  onGuide: () => void;
  onClaim: () => void;
}) {
  const { certificate, zalo } = voucher;
  const issued = voucher.state === "issued";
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
        {issued && zalo.status !== "failed" && (
          <button
            type="button"
            onClick={onGuide}
            aria-label="Hướng dẫn lấy mã voucher"
            className="grid size-10 place-items-center rounded-[10px] bg-accent-soft text-accent-ink hover:bg-accent-soft/70"
          >
            <BookOpen size={19} aria-hidden />
          </button>
        )}
        {voucher.state === "insured" && (
          <StatusTag size="md" tone="ok">
            Đã có bảo hiểm
          </StatusTag>
        )}
      </div>
      {issued && <ZaloLine zalo={zalo} />}
      {issued && zalo.status === "sent" && (
        <Button large block onClick={onClaim}>
          <ShieldPlus size={18} aria-hidden />
          Nhận bảo hiểm
        </Button>
      )}
      {voucher.issuing && (
        <p className="flex items-center gap-2.5 rounded-xl bg-accent-soft/50 px-3.5 py-3 text-[15px] font-semibold text-accent-ink">
          <LoaderCircle size={20} aria-hidden className="flex-none motion-safe:animate-spin" />
          {voucher.issuing}
        </p>
      )}
      {certificate && (
        <>
          <div className="flex flex-col gap-0.5">
            <span className="text-[13px] text-text-2">Số giấy chứng nhận</span>
            <strong className="font-mono text-lg break-all select-all">{certificate.number}</strong>
          </div>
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
  onChange,
  holdThanks,
}: {
  state: StudentState;
  onAddMore?: () => void;
  onGift: (bankId: string) => void;
  onChange: () => Promise<void>;
  holdThanks: boolean;
}) {
  const customerId = state.customer.id;
  const [thanksOpen, setThanksOpen] = useState(() => !thanksSeen(localStorage, customerId));
  const [insurance, setInsurance] = useState<"guide" | "claim" | null>(null);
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
      {state.voucher && (
        <VoucherCard
          voucher={state.voucher}
          onGuide={() => setInsurance("guide")}
          onClaim={() => setInsurance("claim")}
        />
      )}
      {insurance === "guide" && (
        <VoucherGuideDialog zaloOaUrl={state.zaloOaUrl} onClose={() => setInsurance(null)} />
      )}
      {/* Đóng hộp thì tải lại: nhân viên có thể vừa tạo đơn từ tin Zalo của phụ huynh. */}
      {insurance === "claim" && (
        <ClaimInsuranceDialog
          state={state}
          onClose={() => {
            setInsurance(null);
            void onChange();
          }}
          onCreated={async () => {
            await onChange();
            setInsurance(null);
          }}
        />
      )}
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
