import {
  Gift,
  KeyRound,
  Landmark,
  MessageSquareText,
  ScanText,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BankPhotoGrid } from "@/components/customers/BankPhotoGrid";
import { CustomerEditButton } from "@/components/customers/CustomerEditButton";
import { CUSTOMER_TABS, CustomerTabs } from "@/components/customers/CustomerTabs";
import { customerTabBadges } from "@/components/customers/customerTabBadges";
import {
  DeleteCustomerBankButton,
  DeleteCustomerButton,
} from "@/components/customers/DeleteButtons";
import { CustomerNoteButton } from "@/components/customers/CustomerNoteButton";
import { GiftPaidButton } from "@/components/customers/GiftPaidButton";
import { ReclaimBankButton } from "@/components/customers/ReclaimBankButton";
import { ReopenBankButton } from "@/components/customers/ReopenBankButton";
import { SessionActions } from "@/components/customers/SessionActions";
import { NoteButton, ReviewActions } from "@/components/customers/ReviewActions";
import { bankTag, customerTag } from "@/components/customers/customerView";
import { GiftInsuranceButton } from "@/components/insurance/GiftInsuranceButton";
import { orderTag } from "@/components/insurance/orderView";
import { TopBar } from "@/components/shell/TopBar";
import { BackLink } from "@/components/ui/BackLink";
import { Card } from "@/components/ui/Card";
import { CopyIconButton } from "@/components/ui/CopyIconButton";
import { DataTable, TableHead } from "@/components/ui/DataTable";
import { InfoList, type InfoItem } from "@/components/ui/InfoList";
import { StatusTag } from "@/components/ui/StatusTag";
import { UserLink, UserLinks } from "@/components/users/UserLink";
import { SendVoucherButton } from "@/components/zalo/SendVoucherButton";
import { voucherPhone } from "@/lib/customerForm";
import { formatDateTime, formatDay } from "@/lib/dates";
import { bankGiftLabel, giftAmountLabel } from "@/lib/giftForm";
import { ORDER_STATUS_LABEL, PRODUCT_LABEL } from "@/lib/insurance";
import { can } from "@/lib/permissions";
import { formatPhone } from "@/lib/text";
import type { SessionUser } from "@/lib/types";
import { pickParam, readParam, type Params } from "@/lib/urlParams";
import { requirePage } from "@/server/auth/current";
import {
  getCustomerDetail,
  type CustomerDetail,
  type DetailBank,
  type DetailVoucher,
} from "@/server/customerDetail";
import type { GiftDetail } from "@/server/gift";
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
  linkUsers,
}: {
  bank: DetailBank;
  customer: CustomerDetail;
  canDelete: boolean;
  linkUsers: boolean;
}) {
  const actionBank = {
    id: bank.id,
    name: bank.name,
    status: bank.status,
    note: bank.note,
    slots: bank.slots.filter((s) => !s.removed).map((s) => ({ id: s.id, name: s.name })),
    photos: bank.photos.map((ph) => ph.id),
  };
  const meta = (
    <>
      {[
        `Ngân hàng ${bank.slot}`,
        bank.referralCode && `Mã giới thiệu ${bank.referralCode}`,
        bank.daoSale && `Mã DAO SALE ${bank.daoSale}`,
      ]
        .filter(Boolean)
        .join(" - ")}
      {bank.managers.length > 0 && (
        <>
          {" - Người quản "}
          <UserLinks users={bank.managers} linked={linkUsers} />
        </>
      )}
    </>
  );
  const action = (
    <>
      {bankTag(bank.status, true)}
      {canDelete && bank.status !== "selected" && (
        <DeleteCustomerBankButton
          customerBankId={bank.id}
          bankName={bank.name}
          fullName={customer.fullName}
        />
      )}
    </>
  );
  return (
    <Card
      title={bank.name}
      icon={<Landmark size={17} aria-hidden />}
      logo={
        bank.logoKey ? (
          // eslint-disable-next-line @next/next/no-img-element -- route kiểm đăng nhập rồi chuyển sang link S3 có hạn, next/image không tải được
          <img
            src={`/api/admin/images?key=${encodeURIComponent(bank.logoKey)}`}
            alt=""
            className="h-[30px] w-20 flex-none rounded-md bg-white object-contain ring-1 ring-line"
          />
        ) : undefined
      }
      meta={meta}
      action={action}
    >
      {bank.managed && (
        <div className="flex flex-col gap-5">
          <BankPhotoGrid
            slots={bank.slots.map((s) => ({
              id: s.id,
              name: s.name,
              photo: s.photo && {
                id: s.photo.id,
                uploadedBy:
                  s.photo.uploaderId && s.photo.uploadedBy
                    ? { id: s.photo.uploaderId, fullName: s.photo.uploadedBy }
                    : null,
                studentChangedAt: s.photo.studentChangedAt,
              },
            }))}
            fullName={customer.fullName}
            linkUsers={linkUsers}
          />
          {bank.check && <PhotoCheck check={bank.check} />}
          {bank.failReason && (
            <section aria-label="Lý do không đạt" className="flex flex-col gap-1.5">
              <h3 className="text-sm font-semibold">Lý do không đạt</h3>
              <p className="rounded-xl bg-panel px-3 py-2.5 text-sm whitespace-pre-line">
                {bank.failReason}
              </p>
            </section>
          )}
          <section aria-label="Ghi chú nội bộ" className="flex flex-col gap-1.5">
            <h3 className="flex items-center gap-1 text-sm font-semibold">
              Ghi chú nội bộ
              <NoteButton bank={actionBank} />
            </h3>
            <p className="rounded-xl bg-panel px-3 py-2.5 text-sm whitespace-pre-line">
              {bank.note || muted("Chưa có ghi chú")}
            </p>
          </section>
          {bank.reviewerId && bank.reviewer && bank.reviewedAt && (
            <p className="text-[13px] text-text-2">
              <UserLink
                user={{ id: bank.reviewerId, fullName: bank.reviewer }}
                linked={linkUsers}
              />{" "}
              đánh dấu lúc {formatDateTime(bank.reviewedAt)}
            </p>
          )}
          <ReviewActions bank={actionBank} />
          {bank.canReopen && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
              <ReopenBankButton
                customerBankId={bank.id}
                bankName={bank.name}
                fullName={customer.fullName}
              />
            </div>
          )}
          {bank.status === "selected" && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
              <ReclaimBankButton
                customerBankId={bank.id}
                bankName={bank.name}
                fullName={customer.fullName}
              />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

// Chủ dự án chốt 2026-12-11: cột Trạng thái của ngân hàng tách khỏi cột Chuyển quà, đọc vào biết dòng nào bấm được.
function GiftCard({
  c,
  user,
  linkUsers,
}: {
  c: CustomerDetail;
  user: SessionUser;
  linkUsers: boolean;
}) {
  const { banks, slots, waiting } = c.gifts;
  const canMark = can(user, "vouchers");
  const statusOf = new Map(c.banks.map((b) => [b.bankId, b.status]));
  const statusTag = (bankId: string) => {
    const status = statusOf.get(bankId);
    return status && bankTag(status, true);
  };
  return (
    <Card title="Quà" icon={<Gift size={17} aria-hidden />}>
      {banks.length + slots.length + waiting.length > 0 && (
        <DataTable caption="Quà của từng ngân hàng, trạng thái ngân hàng và chuyển quà">
          <TableHead columns={["Ngân hàng", "Quà", "Trạng thái", "Chuyển quà"]} />
          <tbody>
            {banks.map((g) => (
              <tr key={g.customerBankId}>
                <td className="font-semibold">{g.bankName}</td>
                <td>{bankGiftLabel(g.value)}</td>
                <td>{bankTag(g.status, true)}</td>
                <td>
                  <div className="flex flex-wrap items-center gap-2">
                    {g.paidAt ? (
                      <StatusTag tone="ok">Ngân hàng đã chuyển</StatusTag>
                    ) : (
                      <StatusTag tone="progress">Chờ ngân hàng chuyển</StatusTag>
                    )}
                    {!g.paidAt && g.status === "passed" && canMark && (
                      <GiftPaidButton
                        compact
                        customerId={c.id}
                        fullName={c.fullName}
                        gift={{
                          kind: "bank",
                          customerBankId: g.customerBankId,
                          bankName: g.bankName,
                          value: g.value,
                        }}
                      />
                    )}
                  </div>
                  {g.paidAt && (
                    <p className="mt-1 text-text-2">
                      {formatDateTime(g.paidAt)}
                      {g.paidById && g.paidBy && (
                        <>
                          {" - "}
                          <UserLink
                            user={{ id: g.paidById, fullName: g.paidBy }}
                            linked={linkUsers}
                          />
                        </>
                      )}
                    </p>
                  )}
                </td>
              </tr>
            ))}
            {slots.map((g) => (
              <tr key={g.bankId}>
                <td className="font-semibold">{g.bankName}</td>
                <td>{giftAmountLabel()}</td>
                <td>{statusTag(g.bankId)}</td>
                <td>
                  <div className="flex flex-wrap items-center gap-2">
                    {g.claim?.paidAt ? (
                      <StatusTag tone="ok">Đã chuyển</StatusTag>
                    ) : g.claim ? (
                      <StatusTag tone="progress">Chờ chuyển</StatusTag>
                    ) : (
                      <StatusTag tone="warn">Chưa nhập tài khoản</StatusTag>
                    )}
                    {g.claim && !g.claim.paidAt && canMark && (
                      <GiftPaidButton
                        compact
                        customerId={c.id}
                        fullName={c.fullName}
                        gift={{
                          kind: "company",
                          claimId: g.claim.id,
                          receiveBankName: g.claim.receiveBankName,
                        }}
                      />
                    )}
                  </div>
                  {g.claim && (
                    <div className="mt-2">
                      <ClaimInfo claim={g.claim} linked={linkUsers} />
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {waiting.map((w) => (
              <tr key={w.id}>
                <td className="font-semibold">{w.bankName}</td>
                <td />
                <td>{statusTag(w.bankId)}</td>
                <td>
                  <StatusTag tone="neutral">
                    {w.bankPassed ? "Chưa đủ 2 ngân hàng Đạt" : "Ngân hàng chưa Đạt"}
                  </StatusTag>
                  <div className="mt-2">
                    <ClaimInfo claim={w} linked={linkUsers} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </Card>
  );
}

function ClaimInfo({
  claim,
  linked,
}: {
  claim: NonNullable<GiftDetail["slots"][number]["claim"]>;
  linked: boolean;
}) {
  return (
    <InfoList
      items={[
        ["Ngân hàng nhận", claim.receiveBankName],
        [
          "Số tài khoản",
          <span key="n" className="font-mono font-semibold">
            {claim.accountNumber}
          </span>,
        ],
        ["Chủ tài khoản", claim.accountName],
        ["Khai lúc", formatDateTime(claim.createdAt)],
        ...(claim.paidAt
          ? ([
              [
                "Chuyển lúc",
                <span key="paid">
                  {formatDateTime(claim.paidAt)}
                  {claim.paidById && claim.paidBy && (
                    <>
                      {" bởi "}
                      <UserLink
                        user={{ id: claim.paidById, fullName: claim.paidBy }}
                        linked={linked}
                      />
                    </>
                  )}
                </span>,
              ],
            ] as [string, React.ReactNode][])
          : []),
      ]}
    />
  );
}

const ZALO_TAG = {
  queued: <StatusTag tone="progress">Đang gửi</StatusTag>,
  sent: <StatusTag tone="ok">Đã gửi</StatusTag>,
  failed: <StatusTag tone="danger">Lỗi</StatusTag>,
};

// Lần gửi mới nhất còn Đang gửi thì không gửi thêm: muốn gửi lại phải xoá tin đó ở trang Tin Zalo (chốt 2026-12-14).
const canSendVoucher = (v: DetailVoucher) => v.zaloSends[0]?.status !== "queued";

const sendVoucherButton = (c: CustomerDetail, v: DetailVoucher) => (
  <SendVoucherButton customerId={c.id} voucherId={v.id} code={v.code} phone={voucherPhone(c)} />
);

// Mỗi mã voucher một thẻ, tiêu đề ghi ngân hàng cấp mã (phác thảo 3, 2026-12-10).
function InsuranceCard({ c, v, user }: { c: CustomerDetail; v: DetailVoucher; user: SessionUser }) {
  const order = v.insurance;
  // Như createOrder: người trực Zalo OA chỉ có quyền Quản lý voucher vẫn tặng được.
  const canGive = can(user, "insurance") || can(user, "vouchers");
  const canOpen = can(user, "insurance");
  const action = order ? (
    canOpen ? (
      <Link
        href={`/insurance/${order.id}`}
        className="group inline-flex rounded-full"
        aria-label={`Xem đơn bảo hiểm ${order.code}: ${ORDER_STATUS_LABEL[order.status]}`}
      >
        {orderTag(order.status, true)}
      </Link>
    ) : (
      orderTag(order.status)
    )
  ) : canGive ? (
    <GiftInsuranceButton
      voucherId={v.id}
      student={{
        fullName: c.fullName,
        className: c.className,
        schoolName: c.schoolName,
        phone: c.phone,
        address: c.address,
        dob: c.dob,
      }}
    />
  ) : (
    <StatusTag tone="neutral">Chưa tặng</StatusTag>
  );
  return (
    <Card
      title={v.bankName ? `Bảo hiểm - ${v.bankName}` : "Bảo hiểm"}
      icon={<ShieldCheck size={17} aria-hidden />}
      action={action}
    >
      <InfoList
        items={[
          [
            "Mã voucher",
            <span key="v" className="inline-flex items-center font-mono">
              {v.code}
              <CopyIconButton value={v.code} label="Mã voucher" />
            </span>,
          ],
          ...(order
            ? ([
                [
                  "Mã đơn",
                  canOpen ? (
                    <Link
                      key="o"
                      href={`/insurance/${order.id}`}
                      className="font-mono text-link hover:underline"
                    >
                      {order.code}
                    </Link>
                  ) : (
                    <span key="o" className="font-mono">
                      {order.code}
                    </span>
                  ),
                ],
                ["Loại bảo hiểm", PRODUCT_LABEL[order.product]],
              ] as InfoItem[])
            : []),
        ]}
      />
      {canSendVoucher(v) && (
        <div className="flex justify-end border-t border-line pt-4">{sendVoucherButton(c, v)}</div>
      )}
    </Card>
  );
}

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Params>;
}) {
  const user = await requirePage("customers");
  const { id } = await params;
  const c = isUuid(id) ? await getCustomerDetail(user, id) : null;
  if (!c) notFound();
  const tab = pickParam(readParam(await searchParams, "tab"), CUSTOMER_TABS) || "info";
  const canDelete = can(user, "delete_customers");
  const linkUsers = can(user, "users");

  const tel = (phone: string) => (
    <a
      key={phone}
      href={`tel:${phone}`}
      className="text-link tabular-nums hover:underline"
      aria-label={`Gọi ${formatPhone(phone)}`}
    >
      {formatPhone(phone)}
    </a>
  );
  const info: InfoItem[] = [
    ["Họ tên", c.fullName],
    ...(c.className ? ([["Đơn vị", c.className]] as InfoItem[]) : []),
    ["Trường", c.schoolName],
    ["SĐT", tel(c.phone)],
    ...(c.parentPhone ? ([["SĐT phụ huynh", tel(c.parentPhone)]] as InfoItem[]) : []),
    ...(c.address ? ([["Địa chỉ", c.address]] as InfoItem[]) : []),
    ...(c.dob ? ([["Ngày sinh", formatDay(c.dob)]] as InfoItem[]) : []),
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
        muted("Không có hồ sơ cùng tên và SĐT")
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
        <CustomerTabs customerId={c.id} current={tab} badges={customerTabBadges(c)} />
        {tab === "info" && (
          <Card
            title="Thông tin"
            icon={<UserRound size={17} aria-hidden />}
            action={customerTag(c.status)}
          >
            <InfoList items={info} />
            <section aria-label="Ghi chú" className="mt-4 flex flex-col gap-1.5">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                Ghi chú
                <CustomerNoteButton customerId={c.id} fullName={c.fullName} note={c.note} />
              </h3>
              <p className="rounded-xl bg-panel px-3 py-2.5 text-sm whitespace-pre-line">
                {c.note || muted("Chưa có ghi chú")}
              </p>
            </section>
            {(c.canEdit || canDelete) && (
              <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-line pt-4">
                {c.canEdit && (
                  <CustomerEditButton
                    customer={{
                      id: c.id,
                      fullName: c.fullName,
                      className: c.className,
                      dob: c.dob,
                      phone: c.phone,
                      parentPhone: c.parentPhone,
                    }}
                  />
                )}
                {canDelete && <DeleteCustomerButton customerId={c.id} fullName={c.fullName} />}
              </div>
            )}
          </Card>
        )}
        {tab === "info" && (
          <Card
            title="Phiên đăng nhập"
            icon={<KeyRound size={17} aria-hidden />}
            action={
              c.session ? (
                <StatusTag tone="ok">Đang đăng nhập</StatusTag>
              ) : (
                <StatusTag tone="neutral">Chưa đăng nhập</StatusTag>
              )
            }
          >
            {c.session && (
              <InfoList
                items={[
                  [
                    "Đăng nhập lúc",
                    <span key="s" className="tabular-nums">
                      {formatDateTime(c.session.createdAt)}
                    </span>,
                  ],
                  [
                    "Mở web lần cuối",
                    c.session.lastSeenAt ? (
                      <span key="l" className="tabular-nums">
                        {formatDateTime(c.session.lastSeenAt)}
                      </span>
                    ) : (
                      muted("Chưa có")
                    ),
                  ],
                ]}
              />
            )}
            <div
              className={`flex flex-wrap items-center justify-end gap-2 ${c.session ? "mt-4 border-t border-line pt-4" : ""}`}
            >
              <SessionActions
                customerId={c.id}
                fullName={c.fullName}
                signedIn={Boolean(c.session)}
              />
            </div>
          </Card>
        )}
        {tab === "banks" &&
          (c.banks.length ? (
            c.banks.map((b) => (
              <BankCard
                key={b.id}
                bank={b}
                customer={c}
                canDelete={canDelete && !(b.status === "passed" && c.vouchers.length > 0)}
                linkUsers={linkUsers}
              />
            ))
          ) : (
            <Card
              title="Ngân hàng"
              icon={<Landmark size={17} aria-hidden />}
              action={<StatusTag tone="neutral">Chưa chọn ngân hàng</StatusTag>}
            />
          ))}
        {tab === "gifts" &&
          c.vouchers.map((v) => <InsuranceCard key={v.id} c={c} v={v} user={user} />)}
        {tab === "gifts" && <GiftCard c={c} user={user} linkUsers={linkUsers} />}
        {tab === "zalo" && (
          <Card
            title="Tin Zalo mã voucher"
            icon={<MessageSquareText size={17} aria-hidden />}
            action={c.vouchers.length ? undefined : <StatusTag tone="neutral">Chưa gửi</StatusTag>}
          >
            {c.vouchers.length > 0 && (
              <ul className="flex flex-col divide-y divide-line">
                {c.vouchers.map((v) => (
                  <li key={v.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="min-w-0 wrap-anywhere">{v.bankName ?? v.code}</strong>
                      {v.zaloSends[0] ? (
                        ZALO_TAG[v.zaloSends[0].status]
                      ) : (
                        <StatusTag tone="neutral">Chưa gửi</StatusTag>
                      )}
                    </div>
                    <InfoList
                      items={[
                        [
                          "Mã voucher",
                          <b key="v" className="font-mono font-semibold">
                            {v.code}
                          </b>,
                        ],
                        ["Ngày cấp", formatDateTime(v.issuedAt)],
                      ]}
                    />
                    {v.zaloSends.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        <h3 className="text-[13px] text-text-2">Các lần gửi</h3>
                        <DataTable caption={`Các lần gửi mã voucher ${v.code}`}>
                          <TableHead
                            columns={["Tạo lúc", "Gửi tới", "Trạng thái", "Gửi lúc", "Lỗi"]}
                          />
                          <tbody>
                            {v.zaloSends.map((m) => (
                              <tr key={m.id}>
                                <td className="tabular-nums">{formatDateTime(m.createdAt)}</td>
                                <td className="tabular-nums">{formatPhone(m.toPhone)}</td>
                                <td>{ZALO_TAG[m.status]}</td>
                                <td className="tabular-nums">
                                  {m.sentAt
                                    ? formatDateTime(m.sentAt)
                                    : muted(`Lần gửi ${m.attempts}/3`)}
                                </td>
                                <td>{m.error || muted("Không có")}</td>
                              </tr>
                            ))}
                          </tbody>
                        </DataTable>
                      </div>
                    )}
                    {canSendVoucher(v) && (
                      <div className="flex justify-end">{sendVoucherButton(c, v)}</div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </main>
    </>
  );
}
