"use client";

import {
  BookOpen,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock,
  Download,
  Gift,
  LoaderCircle,
  Pencil,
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
import { AddBanksDialog, type AddStart } from "./AddBanksDialog";
import { ClaimInsuranceDialog } from "./ClaimInsuranceDialog";
import { EditDetailsDialog } from "./EditDetailsDialog";
import { GIFT_LABEL } from "./GiftDialog";
import { AppHead, BankLogo } from "./parts";
import { SupportButton } from "./SupportButton";
import { ThanksDialog } from "./ThanksDialog";
import { VoucherGuideDialog } from "./VoucherGuideDialog";

const STATUS: Record<CustomerBankStatus, { label: string; tone: Tone }> = {
  selected: { label: "Chưa gửi", tone: "neutral" },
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

// Quà nằm ngay trong dòng của ngân hàng có quà (chốt 2026-12-04): dòng đã có tên ngân hàng nên chỉ quà của ví ghi ngân hàng nhận.
function GiftBox({ gift, onGift }: { gift: StudentGift; onGift: (bankId: string) => void }) {
  const amount = (
    <strong className="flex items-center gap-1.5 text-sm whitespace-nowrap text-text">
      <Gift size={16} aria-hidden className="flex-none text-accent-ink" />
      {`Quà ${GIFT_LABEL}`}
    </strong>
  );
  const box = "ml-[84px] rounded-[10px] bg-surface px-2.5 py-2";
  if (!gift.claim && gift.bankPays)
    return (
      <div className={`${box} flex flex-col gap-0.5 text-[13px] text-text-2`}>
        {amount}
        <span>Ngân hàng chuyển trong 2-5 ngày làm việc</span>
      </div>
    );
  if (!gift.claim)
    return (
      <div className={`${box} flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5`}>
        {amount}
        <Button
          variant="secondary"
          onClick={() => onGift(gift.bankId)}
          aria-label={`Nhận quà ${gift.bankName}`}
          className="bg-card!"
        >
          Nhận quà
        </Button>
      </div>
    );
  return (
    <div className={`${box} flex flex-col gap-0.5 text-[13px] text-text-2`}>
      {amount}
      <span className="wrap-anywhere">
        {gift.wallet ? `Chuyển vào ${gift.claim.bankName} ` : "Số tài khoản "}
        <span className="font-mono text-text">{gift.claim.accountNumber}</span>
      </span>
      <span className={gift.claim.paidAt ? "font-semibold text-ok-ink" : undefined}>
        {gift.claim.paidAt ? `Đã chuyển ${formatDateTime(gift.claim.paidAt)}` : "Chờ chuyển"}
      </span>
    </div>
  );
}

export const logoOf = (state: StudentState) => (bankId: string) =>
  state.banks.find((b) => b.bankId === bankId)?.logoUrl ?? null;

// holdThanks: hộp Nhận quà đang mở thì lời cảm ơn chờ, mở sau khi hộp quà đóng.
export function Result({
  state,
  onGift,
  onChange,
  holdThanks,
}: {
  state: StudentState;
  onGift: (bankId: string) => void;
  onChange: () => Promise<void>;
  holdThanks: boolean;
}) {
  const customerId = state.customer.id;
  const [adding, setAdding] = useState<AddStart | null>(null);
  const [editing, setEditing] = useState(false);
  const canAdd = state.school.active && state.eligibleBanks.length > 0;
  const giftOf = new Map(state.gifts.map((g) => [g.bankId, g]));
  // Quà là các ngân hàng Đạt từ thứ 2: ngân hàng Đạt không có quà là ngân hàng Đạt thứ 1, nhận voucher bảo hiểm.
  const firstPassed = state.banks.find((b) => b.status === "passed" && !giftOf.has(b.bankId));
  // Đạt cấp voucher theo họ tên, lớp và gửi tin Zalo tới SĐT phụ huynh: từ lúc đó không sửa thông tin.
  const canEdit = !state.banks.some((b) => b.status === "passed");
  const [thanksOpen, setThanksOpen] = useState(() => !thanksSeen(localStorage, customerId));
  const [insurance, setInsurance] = useState<"guide" | "claim" | null>(null);
  return (
    <>
      <AppHead
        title={`${state.customer.fullName} - ${state.customer.className}`}
        action={
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label="Sửa thông tin"
            className="-mr-2.5 grid size-11 flex-none place-items-center rounded-full text-accent-ink hover:bg-accent-soft"
          >
            <Pencil size={19} aria-hidden />
          </button>
        }
      />
      {/* Kiểm tra xong thì nhãn Đạt, Không đạt của từng ngân hàng đã đủ; chỉ lúc chờ mới cần dòng giờ gửi. */}
      {state.pendingSince && (
        <p className="flex items-center gap-2 text-sm text-text-2">
          <span
            aria-hidden
            className="anim-pop grid size-9 flex-none place-items-center rounded-full bg-accent-soft text-accent-ink"
          >
            <Clock size={18} />
          </span>
          {`Đã gửi ${formatDateTime(state.pendingSince)}. Nhân viên kiểm tra trong giờ làm việc.`}
        </p>
      )}
      <div className="my-4 overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
        <ul
          aria-label="Ngân hàng đã gửi"
          className="anim-stagger flex flex-col divide-y divide-line"
        >
          {state.banks.map((b) => {
            const gift = giftOf.get(b.bankId);
            const row = (
              <>
                <span className="w-[72px] flex-none">
                  <BankLogo src={b.logoUrl} />
                </span>
                <strong className="min-w-0 flex-1 text-[15px] wrap-anywhere">{b.name}</strong>
                <StatusTag size="md" tone={STATUS[b.status].tone}>
                  {STATUS[b.status].label}
                </StatusTag>
              </>
            );
            return (
              <li key={b.id}>
                {/* Ngân hàng chọn trong hộp mà chưa gửi: bấm dòng để mở lại hộp ở bước Mở tài khoản. */}
                {b.status === "selected" ? (
                  <button
                    type="button"
                    onClick={() => setAdding({ step: 2, bankId: b.id })}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-text -outline-offset-2 hover:bg-surface"
                  >
                    {row}
                    <ChevronRight size={18} aria-hidden className="-mr-1 flex-none text-text-2" />
                  </button>
                ) : (
                  <div className="flex flex-col gap-2 px-4 py-3">
                    <div className="flex items-center gap-3">{row}</div>
                    {b.failReason && (
                      <p className="ml-[84px] flex gap-2 rounded-[10px] bg-surface px-2.5 py-2 text-[13px] text-text-2">
                        <CircleAlert
                          size={16}
                          aria-hidden
                          className="mt-px flex-none text-danger"
                        />
                        <span className="whitespace-pre-line wrap-anywhere">
                          {"Lý do: "}
                          <span className="text-text">{b.failReason}</span>
                        </span>
                      </p>
                    )}
                    {gift && <GiftBox gift={gift} onGift={onGift} />}
                    {b.id === firstPassed?.id && (
                      <p className="ml-[84px] flex items-center gap-1.5 text-[13px] text-text-2">
                        <ShieldCheck size={15} aria-hidden className="flex-none text-accent-ink" />
                        Bảo hiểm PVI
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {state.gifts.length > 0 && (
          <p className="flex items-center gap-3 border-t border-line bg-accent-soft/40 px-4 py-3 text-[15px] font-bold">
            <span
              aria-hidden
              className="grid size-8 flex-none place-items-center rounded-full bg-accent-soft text-accent-ink"
            >
              <Gift size={17} />
            </span>
            {`Quà ${giftAmountLabel(state.gifts.length)}`}
          </p>
        )}
      </div>
      {/* Màn Kết quả dài vì ảnh giấy chứng nhận: nút nằm ngay dưới danh sách ngân hàng để thấy được khi chưa cuộn. */}
      {canAdd && (
        <button
          type="button"
          onClick={() => setAdding({ step: 1 })}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-[10px] border border-accent bg-card px-4 text-[15px] font-semibold text-accent-ink hover:bg-accent-soft/40 active:bg-accent-soft/60"
        >
          <Plus size={18} aria-hidden />
          Mở thêm ngân hàng
        </button>
      )}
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
      {adding && (
        <AddBanksDialog
          state={state}
          start={adding}
          onClose={() => setAdding(null)}
          onChange={onChange}
        />
      )}
      {editing && (
        <EditDetailsDialog
          state={state}
          locked={!canEdit}
          onClose={() => setEditing(false)}
          onChange={onChange}
        />
      )}
      <SupportButton state={state} />
    </>
  );
}
