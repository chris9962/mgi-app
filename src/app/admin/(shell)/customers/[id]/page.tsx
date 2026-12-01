import { Gift, Landmark, MessageSquareText, ScanText, UserRound } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BankPhotoGrid } from "@/components/customers/BankPhotoGrid";
import { CustomerEditButton } from "@/components/customers/CustomerEditButton";
import {
  DeleteCustomerBankButton,
  DeleteCustomerButton,
} from "@/components/customers/DeleteButtons";
import { GiftPaidButton } from "@/components/customers/GiftPaidButton";
import { NoteButton, ReviewActions } from "@/components/customers/ReviewActions";
import { bankTag, customerTag } from "@/components/customers/customerView";
import { TopBar } from "@/components/shell/TopBar";
import { BackLink } from "@/components/ui/BackLink";
import { Card } from "@/components/ui/Card";
import { InfoList, type InfoItem } from "@/components/ui/InfoList";
import { StatusTag } from "@/components/ui/StatusTag";
import { SendVoucherButton } from "@/components/zalo/SendVoucherButton";
import { formatDateTime, formatDay } from "@/lib/dates";
import { giftAmountLabel } from "@/lib/giftForm";
import { can } from "@/lib/permissions";
import { formatPhone } from "@/lib/text";
import { requirePage } from "@/server/auth/current";
import { getCustomerDetail, type CustomerDetail, type DetailBank } from "@/server/customerDetail";
import { isUuid } from "@/server/http/responses";

export const metadata = { title: "Chi tiết hồ sơ" };

const muted = (text: string) => <span className="text-text-3">{text}</span>;

function PhotoCheck({ check }: { check: NonNullable<DetailBank["check"]> }) {
  return (
    <section aria-label="Xác thực ảnh" className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <ScanText size={16} aria-hidden className="text-accent" />
        Xác thực ảnh
        {check.checkedAt && (
          <span className="text-[13px] font-normal text-text-3 tabular-nums">
            {formatDateTime(check.checkedAt)}
          </span>
        )}
      </h3>
      {check.status === "pending" ? (
        <p className="text-sm text-text-3">Đang kiểm</p>
      ) : check.status === "failed" ? (
        <p className="text-sm">
          <StatusTag tone="neutral">Không kiểm được</StatusTag>{" "}
          <span className="text-text-2">{check.error}</span>
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {check.items.map((item, i) => (
            <li
              key={`${item.slotId}-${i}`}
              className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm"
            >
              {item.passed ? (
                <StatusTag tone="ok">Đạt</StatusTag>
              ) : (
                <StatusTag tone="warn">Không đạt</StatusTag>
              )}
              <div className="flex flex-col gap-0.5">
                <b className="font-semibold">{item.slotName}</b>
                <span className="text-text-2">{item.reason}</span>
                <span className="text-text-2">
                  Hệ thống: <b className="font-semibold text-text">{item.expected}</b>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function BankCard({
  bank,
  customer,
  canDelete,
}: {
  bank: DetailBank;
  customer: CustomerDetail;
  canDelete: boolean;
}) {
  const actionBank = {
    id: bank.id,
    name: bank.name,
    status: bank.status,
    note: bank.note,
    slots: bank.slots.filter((s) => !s.removed).map((s) => ({ id: s.id, name: s.name })),
    photos: bank.photos.map((ph) => ph.id),
  };
  const meta = [
    `Ngân hàng ${bank.slot}`,
    bank.referralCode && `Mã giới thiệu ${bank.referralCode}`,
    bank.managers.length && `Người quản ${bank.managers.join(", ")}`,
  ]
    .filter(Boolean)
    .join(" - ");
  const action = (
    <>
      {bankTag(bank.status, true)}
      {canDelete && (
        <DeleteCustomerBankButton
          customerBankId={bank.id}
          bankName={bank.name}
          fullName={customer.fullName}
        />
      )}
    </>
  );
  return (
    <Card title={bank.name} icon={<Landmark size={17} aria-hidden />} meta={meta} action={action}>
      {bank.managed && (
        <div className="flex flex-col gap-5">
          <BankPhotoGrid
            slots={bank.slots.map((s) => ({
              id: s.id,
              name: s.name,
              photo: s.photo && { id: s.photo.id, uploadedBy: s.photo.uploadedBy },
            }))}
            fullName={customer.fullName}
          />
          {bank.check && <PhotoCheck check={bank.check} />}
          <section aria-label="Ghi chú nội bộ" className="flex flex-col gap-1.5">
            <h3 className="flex items-center gap-1 text-sm font-semibold">
              Ghi chú nội bộ
              <NoteButton bank={actionBank} />
            </h3>
            <p className="rounded-xl bg-panel px-3 py-2.5 text-sm whitespace-pre-line">
              {bank.note || muted("Chưa có ghi chú")}
            </p>
          </section>
          {bank.reviewer && bank.reviewedAt && (
            <p className="text-[13px] text-text-2">
              {bank.reviewer} đánh dấu lúc {formatDateTime(bank.reviewedAt)}
            </p>
          )}
          <ReviewActions bank={actionBank} />
        </div>
      )}
    </Card>
  );
}

const ZALO_TAG = {
  queued: <StatusTag tone="progress">Đang gửi</StatusTag>,
  sent: <StatusTag tone="ok">Đã gửi</StatusTag>,
  failed: <StatusTag tone="danger">Lỗi</StatusTag>,
};

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePage("customers");
  const { id } = await params;
  const c = isUuid(id) ? await getCustomerDetail(user, id) : null;
  if (!c) notFound();
  const canDelete = can(user, "delete_customers");

  const info: InfoItem[] = [
    ["Họ tên", c.fullName],
    ["Lớp", c.className],
    ["Trường", c.schoolName],
    [
      "SĐT phụ huynh",
      <a
        key="pp"
        href={`tel:${c.parentPhone}`}
        className="text-link tabular-nums hover:underline"
        aria-label={`Gọi ${formatPhone(c.parentPhone)}`}
      >
        {formatPhone(c.parentPhone)}
      </a>,
    ],
    ...(c.address ? ([["Địa chỉ", c.address]] as InfoItem[]) : []),
    ...(c.dob ? ([["Ngày sinh", formatDay(c.dob)]] as InfoItem[]) : []),
    ["Đã có TK", c.existingBanks.length ? c.existingBanks.join(", ") : muted("Không có")],
    [
      "Hồ sơ trùng",
      c.duplicates.length ? (
        <span key="d" className="flex flex-wrap gap-x-2">
          {c.duplicates.map((d) => (
            <Link key={d.id} href={`/customers/${d.id}`} className="text-link hover:underline">
              {d.fullName} - {d.schoolName}
            </Link>
          ))}
        </span>
      ) : (
        muted("Không có hồ sơ cùng tên và SĐT phụ huynh")
      ),
    ],
    [
      "Gửi lúc",
      c.submittedAt ? (
        <span className="tabular-nums">{formatDateTime(c.submittedAt)}</span>
      ) : (
        muted("Chưa gửi")
      ),
    ],
    [
      "Mở web lần cuối",
      c.lastSeenAt ? (
        <span className="tabular-nums">{formatDateTime(c.lastSeenAt)}</span>
      ) : (
        muted("Chưa có")
      ),
    ],
  ];

  return (
    <>
      <TopBar title={c.fullName} />
      {/* Họ tên, phụ huynh, ghi chú không dấu cách vẫn xuống dòng, không đẩy trang cuộn ngang. */}
      <main className="flex flex-col gap-4 p-6 wrap-anywhere">
        <BackLink href="/customers">Hồ sơ học sinh</BackLink>
        <Card
          title="Thông tin"
          icon={<UserRound size={17} aria-hidden />}
          action={customerTag(c.status)}
        >
          <InfoList items={info} />
          {(c.canEdit || canDelete) && (
            <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-line pt-4">
              {c.canEdit && (
                <CustomerEditButton
                  customer={{
                    id: c.id,
                    fullName: c.fullName,
                    className: c.className,
                    parentPhone: c.parentPhone,
                  }}
                />
              )}
              {canDelete && <DeleteCustomerButton customerId={c.id} fullName={c.fullName} />}
            </div>
          )}
        </Card>
        {c.banks.map((b) => (
          <BankCard key={b.id} bank={b} customer={c} canDelete={canDelete} />
        ))}
        <Card
          title={`Quà ${giftAmountLabel(Math.max(1, c.gifts.length))}`}
          icon={<Gift size={17} aria-hidden />}
          meta="Từ ngân hàng thứ hai"
          action={
            c.gifts.length ? undefined : <StatusTag tone="neutral">Chưa đủ 2 ngân hàng</StatusTag>
          }
        >
          {c.gifts.length > 0 && (
            <ul className="flex flex-col divide-y divide-line">
              {c.gifts.map((g) => (
                <li key={g.bankId} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <strong>{g.bankName}</strong>
                    {g.claim?.paidAt ? (
                      <StatusTag tone="ok">Đã chuyển</StatusTag>
                    ) : g.claim ? (
                      <StatusTag tone="progress">Chờ chuyển</StatusTag>
                    ) : (
                      <StatusTag tone="warn">Chưa nhập tài khoản</StatusTag>
                    )}
                  </div>
                  {g.claim && (
                    <InfoList
                      items={[
                        ["Ngân hàng nhận", g.claim.bankName],
                        [
                          "Số tài khoản",
                          <span key="n" className="font-mono font-semibold">
                            {g.claim.accountNumber}
                          </span>,
                        ],
                        ["Chủ tài khoản", g.claim.accountName],
                        ["Khai lúc", formatDateTime(g.claim.createdAt)],
                        ...(g.claim.paidAt
                          ? ([
                              [
                                "Chuyển lúc",
                                `${formatDateTime(g.claim.paidAt)}${g.claim.paidBy ? ` bởi ${g.claim.paidBy}` : ""}`,
                              ],
                            ] as [string, React.ReactNode][])
                          : []),
                      ]}
                    />
                  )}
                  {g.claim && !g.claim.paidAt && can(user, "vouchers") && (
                    <div className="flex justify-end">
                      <GiftPaidButton
                        customerId={c.id}
                        claimId={g.claim.id}
                        fullName={c.fullName}
                        bankName={g.claim.bankName}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card
          title="Tin Zalo cho phụ huynh"
          icon={<MessageSquareText size={17} aria-hidden />}
          action={c.zalo ? ZALO_TAG[c.zalo.status] : <StatusTag tone="neutral">Chưa gửi</StatusTag>}
        >
          {(c.voucher || c.zalo) && (
            <InfoList
              items={[
                ...(c.voucher
                  ? ([
                      [
                        "Mã voucher",
                        <b key="v" className="font-mono font-semibold">
                          {c.voucher.code}
                        </b>,
                      ],
                      ["Ngày cấp", formatDateTime(c.voucher.issuedAt)],
                    ] as [string, React.ReactNode][])
                  : []),
                ...(c.zalo
                  ? ([
                      [
                        "Gửi tới",
                        <span key="t" className="tabular-nums">
                          {formatPhone(c.zalo.toPhone)}
                        </span>,
                      ],
                      [
                        "Gửi lúc",
                        c.zalo.sentAt
                          ? formatDateTime(c.zalo.sentAt)
                          : muted(`Lần gửi ${c.zalo.attempts}/3`),
                      ],
                      ...(c.zalo.error ? [["Lỗi", c.zalo.error]] : []),
                    ] as [string, React.ReactNode][])
                  : []),
              ]}
            />
          )}
          {c.voucher && !c.zalo && (
            <div className="flex justify-end">
              <SendVoucherButton customerId={c.id} parentPhone={c.parentPhone} />
            </div>
          )}
        </Card>
      </main>
    </>
  );
}
