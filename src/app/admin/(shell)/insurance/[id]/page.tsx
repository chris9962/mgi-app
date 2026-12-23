import { clsx } from "clsx";
import { Download, FileBadge, History, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { CertificateImage } from "@/components/insurance/CertificateImage";
import { CertificateWait } from "@/components/insurance/CertificateWait";
import { OrderActions } from "@/components/insurance/OrderActions";
import { StatusOverride } from "@/components/insurance/StatusOverride";
import { orderTag } from "@/components/insurance/orderView";
import { AutoRefresh } from "@/components/ops/AutoRefresh";
import { TopBar } from "@/components/shell/TopBar";
import { BackLink } from "@/components/ui/BackLink";
import { Card } from "@/components/ui/Card";
import { CopyIconButton } from "@/components/ui/CopyIconButton";
import { InfoList, type InfoItem } from "@/components/ui/InfoList";
import { UserLink } from "@/components/users/UserLink";
import { formatDateTime, formatDay } from "@/lib/dates";
import {
  GENDER_LABEL,
  INSURED_GROUP_LABEL,
  orderActions,
  ORDER_STATUS_LABEL,
  PRODUCT_LABEL,
  statusLockedByPvi,
  vehicleTypeLabel,
  type OrderStatus,
} from "@/lib/insurance";
import { can, customerScope } from "@/lib/permissions";
import { formatPhone } from "@/lib/text";
import { requirePage } from "@/server/auth/current";
import { getOrder, type OrderDetail } from "@/server/insuranceList";
import { isUuid } from "@/server/http/responses";
import { getPviRoutes } from "@/server/settings";

export const metadata = { title: "Đơn bảo hiểm" };

// Worker PVI đổi trạng thái các đơn này mà không ai bấm gì; trang đứng yên thì người xem tưởng worker dừng, như mgst-app.
const WORKER_STATUSES: OrderStatus[] = ["queued", "creating", "awaiting_certificate"];

const muted = (text: string) => <span className="text-text-3">{text}</span>;
const money = (value: number) => `${value.toLocaleString("vi-VN")} đồng`;

// Người làm tay gõ lại từng ô sang cổng PVI, như mgst-app. Ô tiền chép số trần vì ô của PVI không nhận dấu chấm.
const copyable = (label: string, value: string, shown: ReactNode = value): InfoItem => [
  label,
  <span key={label} className="inline-flex items-center">
    {shown}
    <CopyIconButton value={value} label={label} />
  </span>,
];

const Note = ({ tone, children }: { tone: "warn" | "info"; children: ReactNode }) => (
  <p
    className={clsx(
      "rounded-[10px] border px-3 py-2 text-sm",
      tone === "warn" ? "border-warn text-warn-ink" : "border-line text-text-2",
    )}
  >
    {children}
  </p>
);

const orderLink = (o: { id: string; code: string }) => (
  <Link href={`/insurance/${o.id}`} className="text-link hover:underline">
    {o.code}
  </Link>
);

const dobItem = (o: OrderDetail): InfoItem =>
  o.dob ? copyable("Ngày sinh", formatDay(o.dob)) : ["Ngày sinh", muted("Không có")];

const productItems = (o: OrderDetail): InfoItem[] =>
  o.product === "student"
    ? [
        dobItem(o),
        o.gender ? copyable("Giới tính", GENDER_LABEL[o.gender]) : ["Giới tính", muted("Không có")],
        ...(o.idNumber ? [copyable("CCCD của học sinh", o.idNumber)] : []),
        ...(o.parentName ? [copyable("Họ tên phụ huynh", o.parentName)] : []),
        ...(o.address ? [copyable("Địa chỉ", o.address)] : []),
        copyable("Nhóm đối tượng bảo hiểm", INSURED_GROUP_LABEL[o.insuredGroup]),
      ]
    : [
        copyable("Địa chỉ", o.address),
        ...(o.product === "motorbike"
          ? [
              copyable("Biển số xe", o.licensePlate),
              ["Loại xe", vehicleTypeLabel(o.vehicleType)] as InfoItem,
              o.chassisNumber
                ? copyable("Số khung", o.chassisNumber)
                : (["Số khung", muted("Không có")] as InfoItem),
              o.engineNumber
                ? copyable("Số máy", o.engineNumber)
                : (["Số máy", muted("Không có")] as InfoItem),
            ]
          : [dobItem(o), copyable("Số thành viên trong hộ", String(o.householdSize))]),
      ];

export default async function InsuranceOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePage("insurance");
  const { id } = await params;
  const o = isUuid(id) ? await getOrder(user, id) : null;
  if (!o) notFound();
  const pviSent = o.pviSentAt !== null;
  const actions = orderActions({
    status: o.status,
    pviSent,
    isHandler: o.handledBy === user.id,
    apiOn: (await getPviRoutes())[o.product] === "api",
  }).filter((a) => a !== "recreate" || !o.replacedBy);
  const canSetStatus =
    can(user, "insurance_status") && !statusLockedByPvi({ status: o.status, pviSent });
  // Hồ sơ chỉ mở được khi người xem thấy mọi hồ sơ, như trang Mã voucher.
  const linkName = can(user, "customers") && customerScope(user).all;
  const linkUsers = can(user, "users");
  // Mã giao dịch gửi PVI là id của đơn, chỉ dùng khi đối soát với PVI; mgst-app ẩn với Nhân viên.
  const showPviRef = pviSent && user.role !== "staff";
  const cancelReason =
    o.status === "cancelled" ? o.events.find((e) => e.toStatus === "cancelled")?.note : undefined;
  const awaitingSince =
    o.status === "awaiting_certificate"
      ? o.events.find((e) => e.toStatus === "awaiting_certificate")?.createdAt
      : undefined;

  return (
    <>
      <TopBar title={`Đơn ${o.code}`} />
      {WORKER_STATUSES.includes(o.status) && <AutoRefresh seconds={10} />}
      {/* Giấy chứng nhận trải hai hàng bên phải. Hàng cuối 1fr nhận phần cao dư của nó, để Dòng thời gian luôn sát dưới Thông tin đơn. */}
      <main className="grid items-start gap-4 p-6 lg:grid-cols-2 lg:grid-rows-[auto_auto_1fr]">
        <BackLink href="/insurance">Bảo hiểm</BackLink>
        <Card
          title="Thông tin đơn"
          icon={<ShieldCheck size={17} aria-hidden />}
          action={orderTag(o.status)}
        >
          {cancelReason && (
            <Note tone="warn">
              <b className="font-semibold">Lý do huỷ đơn:</b> {cancelReason}
            </Note>
          )}
          {o.replacedBy && (
            <Note tone="info">Đơn này đã cấp lại thành {orderLink(o.replacedBy)}.</Note>
          )}
          {o.replaces && <Note tone="info">Đơn này cấp lại cho {orderLink(o.replaces)}.</Note>}
          <InfoList
            items={[
              ...(awaitingSince
                ? ([
                    [
                      "Đã đợi giấy chứng nhận",
                      <CertificateWait key="wait" since={awaitingSince.toISOString()} />,
                    ],
                  ] as InfoItem[])
                : []),
              ["Loại bảo hiểm", PRODUCT_LABEL[o.product]],
              copyable("Hiệu lực từ", formatDay(o.startDate)),
              copyable("Ngày kết thúc", formatDay(o.endDate)),
              o.fee
                ? copyable("Phí", String(o.fee), money(o.fee))
                : (["Phí", muted("Chưa có")] as InfoItem),
              ...(o.sumInsured
                ? [copyable("Số tiền bảo hiểm", String(o.sumInsured), money(o.sumInsured))]
                : []),
              copyable(
                "Học sinh",
                o.fullName,
                linkName ? (
                  <Link href={`/customers/${o.customerId}`} className="text-link hover:underline">
                    {o.fullName}
                  </Link>
                ) : (
                  o.fullName
                ),
              ),
              copyable("Đơn vị", o.className),
              copyable("Trường", o.schoolName),
              copyable("SĐT", o.phone, formatPhone(o.phone)),
              ...productItems(o),
              copyable(
                "Mã voucher",
                o.voucherCode,
                <span className="font-mono">{o.voucherCode}</span>,
              ),
              ...(showPviRef
                ? [copyable("Mã giao dịch PVI", o.id, `${o.id.slice(0, 4)}…${o.id.slice(-4)}`)]
                : []),
              [
                "Tạo lúc",
                <span key="created">
                  {formatDateTime(o.createdAt)} bởi{" "}
                  {o.createdBy && o.createdByName ? (
                    <UserLink
                      user={{ id: o.createdBy, fullName: o.createdByName }}
                      linked={linkUsers}
                    />
                  ) : (
                    "Học sinh"
                  )}
                </span>,
              ],
              [
                "Người xử lý",
                o.handledBy && o.handledByName ? (
                  <UserLink
                    key="handler"
                    user={{ id: o.handledBy, fullName: o.handledByName }}
                    linked={linkUsers}
                  />
                ) : (
                  muted("Chưa có")
                ),
              ],
            ]}
          />
          {(actions.length > 0 || canSetStatus) && (
            <OrderActions
              order={{ id: o.id, code: o.code, pviSent }}
              actions={actions}
              idNumberHidden={o.idNumberHidden}
              initial={{
                product: o.product,
                startDate: o.startDate,
                fullName: o.fullName,
                className: o.className,
                schoolName: o.schoolName,
                phone: o.phone,
                address: o.address,
                dob: o.dob ?? "",
                gender: o.gender ?? "",
                idNumber: o.idNumber,
                parentName: o.parentName,
                licensePlate: o.licensePlate,
                vehicleType: o.vehicleType,
                chassisNumber: o.chassisNumber,
                engineNumber: o.engineNumber,
                householdSize: o.householdSize ? String(o.householdSize) : "",
              }}
              statusOverride={
                canSetStatus && <StatusOverride key={o.status} orderId={o.id} status={o.status} />
              }
            />
          )}
        </Card>
        <div className="min-w-0 lg:row-span-2">
          <Card
            title="Giấy chứng nhận"
            icon={<FileBadge size={17} aria-hidden />}
            action={
              o.certificateKey ? (
                <a
                  href={`/api/admin/insurance/${o.id}/certificate?download=1`}
                  className="inline-flex items-center gap-1.5 text-sm text-link hover:underline"
                >
                  <Download size={16} aria-hidden />
                  Tải ảnh
                </a>
              ) : undefined
            }
          >
            <InfoList
              items={[
                o.certificateNo
                  ? copyable("Số giấy chứng nhận", o.certificateNo)
                  : ["Số giấy chứng nhận", muted("Chưa có")],
              ]}
            />
            {o.certificateKey && (
              <CertificateImage orderId={o.id} alt={`Giấy chứng nhận của ${o.fullName}`} />
            )}
          </Card>
        </div>
        <Card title="Dòng thời gian" icon={<History size={17} aria-hidden />}>
          <ol className="flex flex-col divide-y divide-line">
            {o.events.map((e) => (
              <li key={e.id} className="flex flex-col gap-0.5 py-2.5 text-sm first:pt-0 last:pb-0">
                <span className="text-[13px] text-text-2 tabular-nums">
                  {formatDateTime(e.createdAt)} -{" "}
                  {e.userId && e.userName ? (
                    <UserLink user={{ id: e.userId, fullName: e.userName }} linked={linkUsers} />
                  ) : !e.fromStatus && !o.createdBy ? (
                    "Học sinh"
                  ) : (
                    "Hệ thống"
                  )}
                </span>
                <b className="font-semibold">
                  {e.fromStatus && e.fromStatus !== e.toStatus
                    ? `${ORDER_STATUS_LABEL[e.fromStatus]} sang ${ORDER_STATUS_LABEL[e.toStatus]}`
                    : ORDER_STATUS_LABEL[e.toStatus]}
                </b>
                {/* Lý do huỷ đã đứng đầu khối Thông tin đơn. */}
                {e.note && e.toStatus !== "cancelled" && (
                  <span className="wrap-anywhere text-text-2">{e.note}</span>
                )}
              </li>
            ))}
          </ol>
        </Card>
      </main>
    </>
  );
}
