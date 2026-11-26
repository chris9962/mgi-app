import { Download, FileBadge, History, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CertificateImage } from "@/components/insurance/CertificateImage";
import { OrderActions } from "@/components/insurance/OrderActions";
import { orderTag } from "@/components/insurance/orderView";
import { TopBar } from "@/components/shell/TopBar";
import { BackLink } from "@/components/ui/BackLink";
import { Card } from "@/components/ui/Card";
import { InfoList, type InfoItem } from "@/components/ui/InfoList";
import { formatDateTime, formatDay } from "@/lib/dates";
import { orderActions, ORDER_STATUS_LABEL, PRODUCT_LABEL, vehicleTypeLabel } from "@/lib/insurance";
import { can, customerScope } from "@/lib/permissions";
import { formatPhone } from "@/lib/text";
import { requirePage } from "@/server/auth/current";
import { getOrder, type OrderDetail } from "@/server/insuranceList";
import { isUuid } from "@/server/http/responses";

export const metadata = { title: "Đơn bảo hiểm" };

const muted = (text: string) => <span className="text-text-3">{text}</span>;
const money = (value: number) => `${value.toLocaleString("vi-VN")} đồng`;

const productItems = (o: OrderDetail): InfoItem[] =>
  o.product === "student"
    ? []
    : [
        ["Địa chỉ", o.address],
        ...(o.product === "motorbike"
          ? ([
              ["Biển số xe", o.licensePlate],
              ["Loại xe", vehicleTypeLabel(o.vehicleType)],
              ["Số khung", o.chassisNumber || muted("Không có")],
              ["Số máy", o.engineNumber || muted("Không có")],
            ] as InfoItem[])
          : ([
              ["Ngày sinh", o.dob ? formatDay(o.dob) : muted("Không có")],
              ["Số thành viên trong hộ", o.householdSize],
            ] as InfoItem[])),
      ];

export default async function InsuranceOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePage("insurance");
  const { id } = await params;
  const o = isUuid(id) ? await getOrder(user, id) : null;
  if (!o) notFound();
  const pviSent = o.pviSentAt !== null;
  const actions = orderActions({
    status: o.status,
    product: o.product,
    pviSent,
    isHandler: o.handledBy === user.id,
  });
  // Hồ sơ chỉ mở được khi người xem thấy mọi hồ sơ, như trang Mã voucher.
  const linkName = can(user, "customers") && customerScope(user).all;

  return (
    <>
      <TopBar title={`Đơn ${o.code}`} />
      {/* Giấy chứng nhận trải hai hàng bên phải. Hàng cuối 1fr nhận phần cao dư của nó, để Dòng thời gian luôn sát dưới Thông tin đơn. */}
      <main className="grid items-start gap-4 p-6 lg:grid-cols-2 lg:grid-rows-[auto_auto_1fr]">
        <BackLink href="/insurance">Bảo hiểm</BackLink>
        <Card
          title="Thông tin đơn"
          icon={<ShieldCheck size={17} aria-hidden />}
          action={orderTag(o.status)}
        >
          <InfoList
            items={[
              ["Loại bảo hiểm", PRODUCT_LABEL[o.product]],
              ["Hiệu lực", `${formatDay(o.startDate)} - ${formatDay(o.endDate)}`],
              ["Phí", o.fee ? money(o.fee) : muted("Chưa có")],
              ...(o.sumInsured ? ([["Số tiền bảo hiểm", money(o.sumInsured)]] as InfoItem[]) : []),
              [
                "Học sinh",
                linkName ? (
                  <Link
                    key="student"
                    href={`/customers/${o.customerId}`}
                    className="text-link hover:underline"
                  >
                    {o.fullName}
                  </Link>
                ) : (
                  o.fullName
                ),
              ],
              ["Lớp", o.className],
              ["Trường", o.schoolName],
              ["SĐT phụ huynh", formatPhone(o.phone)],
              ...productItems(o),
              [
                "Mã voucher",
                <span key="code" className="font-mono">
                  {o.voucherCode}
                </span>,
              ],
              ["Tạo lúc", `${formatDateTime(o.createdAt)} bởi ${o.createdByName}`],
              ["Người xử lý", o.handledByName ?? muted("Chưa có")],
            ]}
          />
          {actions.length > 0 && (
            <div className="flex flex-wrap justify-end gap-[8.8px]">
              <OrderActions
                order={{ id: o.id, code: o.code, pviSent }}
                actions={actions}
                schoolName={o.schoolName}
                initial={{
                  product: o.product,
                  startDate: o.startDate,
                  fullName: o.fullName,
                  className: o.className,
                  parentPhone: o.phone,
                  address: o.address,
                  dob: o.dob ?? "",
                  licensePlate: o.licensePlate,
                  vehicleType: o.vehicleType,
                  chassisNumber: o.chassisNumber,
                  engineNumber: o.engineNumber,
                  householdSize: o.householdSize ? String(o.householdSize) : "",
                }}
              />
            </div>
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
            <InfoList items={[["Số giấy chứng nhận", o.certificateNo || muted("Chưa có")]]} />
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
                  {formatDateTime(e.createdAt)} - {e.userName ?? "Hệ thống"}
                </span>
                <b className="font-semibold">
                  {e.fromStatus && e.fromStatus !== e.toStatus
                    ? `${ORDER_STATUS_LABEL[e.fromStatus]} sang ${ORDER_STATUS_LABEL[e.toStatus]}`
                    : ORDER_STATUS_LABEL[e.toStatus]}
                </b>
                {e.note && <span className="wrap-anywhere text-text-2">{e.note}</span>}
              </li>
            ))}
          </ol>
        </Card>
      </main>
    </>
  );
}
