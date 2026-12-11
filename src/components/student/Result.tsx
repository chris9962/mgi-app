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
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { StatusTag, type Tone } from "@/components/ui/StatusTag";
import { formatDateTime } from "@/lib/dates";
import { formatPhone } from "@/lib/text";
import type { DonePrimary } from "@/lib/bankDone";
import type {
  CustomerBankStatus,
  StudentGift,
  StudentState,
  StudentVoucher,
} from "@/lib/studentState";
import { AddBanksDialog, type AddStart } from "./AddBanksDialog";
import { BankDoneDialog } from "./BankDoneDialog";
import { BankPhotosDialog } from "./BankPhotosDialog";
import { ClaimInsuranceDialog } from "./ClaimInsuranceDialog";
import { EditDetailsDialog } from "./EditDetailsDialog";
import { GIFT_LABEL } from "./GiftDialog";
import { AppHead, BankGiftLine, BankLogo } from "./parts";
import { SupportButton } from "./SupportButton";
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

// Mã voucher không hiện trên web: mã chỉ đi qua tin Zalo, học sinh lấy mã ở đó rồi bấm Nhận bảo hiểm.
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
  const titleId = useId();
  const product = certificate ? certificate.product : "Bảo hiểm PVI 1 năm";
  return (
    <section
      aria-labelledby={titleId}
      className="mt-4 flex flex-col gap-4 rounded-2xl border border-line bg-card p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={titleId} className="flex items-center gap-2 text-[15px] font-semibold">
          <ShieldCheck size={18} aria-hidden className="flex-none text-accent-ink" />
          <span className="wrap-anywhere">
            {voucher.bankName ? `${product} - ${voucher.bankName}` : product}
          </span>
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

// done: ngân hàng vừa đủ ảnh, hiện hộp chúc mừng. holdDone: hộp Nhận quà hoặc hộp Điều khoản đang mở thì hộp chúc mừng chờ, mở sau khi hộp đó đóng.
export function Result({
  state,
  onGift,
  onChange,
  done,
  onDoneClose,
  holdDone,
}: {
  state: StudentState;
  onGift: (bankId: string) => void;
  onChange: () => Promise<void>;
  done: string | null;
  onDoneClose: () => void;
  holdDone: boolean;
}) {
  const [adding, setAdding] = useState<AddStart | null>(null);
  // Nút Mở thêm ngân hàng của hộp chúc mừng mở lại hộp Mở thêm từ bước chọn, kể cả khi hộp đang mở ở bước Mở tài khoản.
  const [addKey, setAddKey] = useState(0);
  const [editing, setEditing] = useState(false);
  const [photosOf, setPhotosOf] = useState<string | null>(null);
  // Ngân hàng vừa có kết quả kiểm tra thì hộp Ảnh tự đóng: dòng đó không còn đổi ảnh được.
  const photosBank = state.banks.find((b) => b.id === photosOf && b.status === "pending");
  const canAdd = state.school.active && state.eligibleBanks.length > 0;
  const giftOf = new Map(state.gifts.map((g) => [g.bankId, g]));
  // Từ ngân hàng Đạt thứ 2, mỗi ngân hàng một mã voucher 1 năm bảo hiểm (chốt 2026-12-10).
  const insured = new Set(state.vouchers.map((v) => v.bankId));
  // Luật 12 của plan 2026-12-09: khoá từ ngân hàng Đạt đầu như cũ, dù mã voucher cấp từ ngân hàng Đạt thứ 2.
  const canEdit = !state.banks.some((b) => b.status === "passed");
  const [insurance, setInsurance] = useState<"guide" | "claim" | null>(null);
  const closeDone = (primary?: DonePrimary) => {
    onDoneClose();
    if (primary?.action === "add") {
      setAddKey((k) => k + 1);
      setAdding({ step: 1 });
    } else if (primary?.action === "next") {
      // Hộp Mở thêm đang mở thì tab đã tự sang ngân hàng còn đang làm.
      if (!adding) setAdding({ step: 2, bankId: primary.bankId });
    } else if (primary || !state.banks.some((b) => b.status === "selected")) setAdding(null);
  };
  return (
    <>
      <AppHead
        title={[state.customer.fullName, state.customer.className].filter(Boolean).join(" - ")}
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
            const chevron = (
              <ChevronRight size={18} aria-hidden className="-mr-1 flex-none text-text-2" />
            );
            const rowButton =
              "flex w-full items-center gap-3 px-4 py-3 text-left text-text -outline-offset-2 hover:bg-surface";
            const extras = (
              <>
                {b.failReason && (
                  <p className="ml-[84px] flex gap-2 rounded-[10px] bg-surface px-2.5 py-2 text-[13px] text-text-2">
                    <CircleAlert size={16} aria-hidden className="mt-px flex-none text-danger" />
                    <span className="whitespace-pre-line wrap-anywhere">
                      {"Lý do: "}
                      <span className="text-text">{b.failReason}</span>
                    </span>
                  </p>
                )}
                {b.gift && <BankGiftLine className="ml-[84px]" name={b.name} gift={b.gift} />}
                {gift && <GiftBox gift={gift} onGift={onGift} />}
                {insured.has(b.bankId) && (
                  <p className="ml-[84px] flex items-center gap-1.5 text-[13px] text-text-2">
                    <ShieldCheck size={15} aria-hidden className="flex-none text-accent-ink" />
                    Bảo hiểm PVI 1 năm
                  </p>
                )}
              </>
            );
            return (
              <li key={b.id}>
                {/* Ngân hàng chọn trong hộp mà chưa gửi: bấm dòng để mở lại hộp ở bước Mở tài khoản. */}
                {b.status === "selected" ? (
                  <button
                    type="button"
                    onClick={() => setAdding({ step: 2, bankId: b.id })}
                    className={rowButton}
                  >
                    {row}
                    {chevron}
                  </button>
                ) : b.status === "pending" ? (
                  // Bấm dòng Chờ kiểm tra để đổi ảnh; dòng quà nằm ngoài nút (phác thảo 2026-12-11).
                  <>
                    <button type="button" onClick={() => setPhotosOf(b.id)} className={rowButton}>
                      {row}
                      {chevron}
                    </button>
                    <div className="-mt-1 flex flex-col gap-2 px-4 pb-3 empty:hidden">{extras}</div>
                  </>
                ) : (
                  <div className="flex flex-col gap-2 px-4 py-3">
                    <div className="flex items-center gap-3">{row}</div>
                    {extras}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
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
      {state.vouchers.map((v, i) => (
        <VoucherCard
          key={v.bankId ?? i}
          voucher={v}
          onGuide={() => setInsurance("guide")}
          onClaim={() => setInsurance("claim")}
        />
      ))}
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
      {done && !holdDone && <BankDoneDialog state={state} bankId={done} onClose={closeDone} />}
      {adding && (
        <AddBanksDialog
          key={addKey}
          state={state}
          start={adding}
          onClose={() => setAdding(null)}
          onChange={onChange}
        />
      )}
      {photosBank && (
        <BankPhotosDialog bank={photosBank} onClose={() => setPhotosOf(null)} onChange={onChange} />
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
