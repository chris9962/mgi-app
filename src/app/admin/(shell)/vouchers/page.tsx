import { TicketCheck } from "lucide-react";
import Link from "next/link";
import { GiftInsuranceButton } from "@/components/insurance/GiftInsuranceButton";
import { orderTag } from "@/components/insurance/orderView";
import { TopBar } from "@/components/shell/TopBar";
import { Card } from "@/components/ui/Card";
import { DataTable, EmptyRow, rowActions, TableHead } from "@/components/ui/DataTable";
import { ExportButton } from "@/components/ui/ExportButton";
import { FilterChips } from "@/components/ui/FilterChips";
import { Pager } from "@/components/ui/Pager";
import { SearchBox } from "@/components/ui/SearchBox";
import { StatusTag, type Tone } from "@/components/ui/StatusTag";
import { UrlFilters, type FilterDef } from "@/components/ui/UrlFilters";
import { ConfirmPurchaseButton } from "@/components/vouchers/ConfirmPurchaseButton";
import { UndoPurchaseButton } from "@/components/vouchers/UndoPurchaseButton";
import { formatDate, formatDateTime } from "@/lib/dates";
import { can, customerScope } from "@/lib/permissions";
import {
  VOUCHER_ZALO_STATUSES,
  voucherFilterQuery,
  type VoucherFilters,
} from "@/lib/voucherFilters";
import { VOUCHER_STATE_LABEL, VOUCHER_STATES, type VoucherState } from "@/lib/voucherState";
import { ZALO_STATUS_LABEL, type ZaloStatus } from "@/lib/zaloFilters";
import { requirePage } from "@/server/auth/current";
import { listVouchers, PAGE_SIZE, readVoucherFilters } from "@/server/vouchers";

export const metadata = { title: "Mã voucher" };

const ZALO_TONE: Record<ZaloStatus, Tone> = { failed: "danger", queued: "progress", sent: "ok" };
const STATE_TONE: Record<VoucherState, Tone> = {
  issued: "neutral",
  confirmed: "progress",
  insured: "ok",
};

export default async function VouchersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePage("vouchers");
  const sp = await searchParams;
  const { filters: f, banks, schools } = await readVoucherFilters(sp);
  const gives = can(user, "insurance");
  const { rows, total, page } = await listVouchers(user, f, Number(sp.page) || 1);
  const params = Object.fromEntries(new URLSearchParams(voucherFilterQuery({ ...f, q: "" })));
  const without = (patch: Partial<VoucherFilters>) =>
    `/vouchers?${voucherFilterQuery({ ...f, ...patch })}`;
  const day = (v: string) => formatDate(`${v}T00:00:00+07:00`);
  const dateChip =
    f.from && f.to
      ? `Ngày cấp: ${day(f.from)} – ${day(f.to)}`
      : f.from
        ? `Cấp từ ${day(f.from)}`
        : f.to
          ? `Cấp đến ${day(f.to)}`
          : "";
  const bankNames = f.bank.flatMap((id) => banks.find((b) => b.id === id)?.name ?? []);
  const chips = [
    ...(dateChip ? [{ label: dateChip, href: without({ from: "", to: "" }) }] : []),
    ...(schools.length
      ? [
          {
            label: `Trường: ${schools.map((s) => s.label).join(", ")}`,
            href: without({ school: [] }),
          },
        ]
      : []),
    ...(bankNames.length
      ? [{ label: `Ngân hàng đạt: ${bankNames.join(", ")}`, href: without({ bank: [] }) }]
      : []),
    ...(f.state
      ? [{ label: `Trạng thái: ${VOUCHER_STATE_LABEL[f.state]}`, href: without({ state: "" }) }]
      : []),
    ...(f.zalo
      ? [{ label: `Tin Zalo: ${ZALO_STATUS_LABEL[f.zalo]}`, href: without({ zalo: "" }) }]
      : []),
  ];
  const defs: FilterDef[] = [
    { kind: "dates", id: "issued", label: "Ngày cấp", fromKey: "from", toKey: "to" },
    {
      kind: "search",
      id: "school",
      label: "Trường",
      key: "school",
      url: "/api/admin/vouchers/schools",
      selected: schools,
      placeholder: "Gõ để tìm trường…",
    },
    {
      kind: "choice",
      id: "bank",
      label: "Ngân hàng đạt",
      key: "bank",
      multiple: true,
      options: banks.map((b) => ({ value: b.id, label: b.name })),
    },
    {
      kind: "choice",
      id: "state",
      label: "Trạng thái",
      key: "state",
      options: [
        { value: "", label: "Mọi trạng thái" },
        ...VOUCHER_STATES.map((v) => ({ value: v, label: VOUCHER_STATE_LABEL[v] })),
      ],
    },
    {
      kind: "choice",
      id: "zalo",
      label: "Tin Zalo",
      key: "zalo",
      options: [
        { value: "", label: "Mọi trạng thái" },
        ...VOUCHER_ZALO_STATUSES.map((v) => ({ value: v, label: ZALO_STATUS_LABEL[v] })),
      ],
    },
  ];
  // Hồ sơ chỉ mở được khi người xem thấy mọi hồ sơ; Nhân viên chỉ có quyền voucher thì không có link dẫn tới trang 404.
  const linkNames = customerScope(user).all;

  return (
    <>
      <TopBar
        title="Mã voucher"
        actions={
          <>
            <SearchBox
              action="/vouchers"
              placeholder="Mã voucher, họ tên, SĐT phụ huynh…"
              defaultValue={f.q}
              hidden={params}
            />
            <UrlFilters
              path="/vouchers"
              params={{ ...params, ...(f.q ? { q: f.q } : {}) }}
              defs={defs}
            />
            {can(user, "export_excel") && (
              <ExportButton href={`/api/admin/vouchers/export?${voucherFilterQuery(f)}`} />
            )}
          </>
        }
      />
      <main className="p-6">
        <FilterChips chips={chips} />
        <Card title="Mã voucher" icon={<TicketCheck size={17} aria-hidden />} meta={`${total} mã`}>
          <DataTable caption="Mã voucher, học sinh, ngày cấp, tin Zalo, trạng thái và giấy chứng nhận">
            <TableHead
              columns={[
                "Mã voucher",
                "Họ tên",
                "Lớp",
                "Trường",
                "Ngày cấp",
                "Tin Zalo",
                "Trạng thái",
                "Thao tác",
              ]}
            />
            <tbody>
              {rows.map((v) => (
                <tr key={v.id}>
                  <td className="font-mono">{v.code}</td>
                  <td>
                    {linkNames ? (
                      <Link
                        href={`/customers/${v.customerId}`}
                        className="text-link hover:underline"
                      >
                        {v.fullName}
                      </Link>
                    ) : (
                      v.fullName
                    )}
                  </td>
                  <td>{v.className}</td>
                  <td>{v.schoolName}</td>
                  <td className="tabular-nums">{formatDateTime(v.issuedAt)}</td>
                  <td>
                    {v.zaloStatus && (
                      <StatusTag tone={ZALO_TONE[v.zaloStatus]}>
                        {ZALO_STATUS_LABEL[v.zaloStatus]}
                      </StatusTag>
                    )}
                  </td>
                  <td>
                    <div className="flex flex-col items-start gap-1">
                      <StatusTag tone={STATE_TONE[v.state]}>
                        {VOUCHER_STATE_LABEL[v.state]}
                      </StatusTag>
                      {v.order && (v.order.certificateNo || orderTag(v.order.status))}
                    </div>
                  </td>
                  <td>
                    <div className={rowActions}>
                      {v.state === "issued" && (
                        <ConfirmPurchaseButton id={v.id} code={v.code} fullName={v.fullName} />
                      )}
                      {v.state === "confirmed" && !v.order && v.info && (
                        <GiftInsuranceButton
                          voucherId={v.id}
                          student={{
                            fullName: v.fullName,
                            className: v.className,
                            schoolName: v.schoolName,
                            ...v.info,
                          }}
                        />
                      )}
                      {v.state === "confirmed" && !v.order && (
                        <UndoPurchaseButton id={v.id} code={v.code} fullName={v.fullName} />
                      )}
                      {v.order && gives && (
                        <Link
                          href={`/insurance/${v.order.id}`}
                          className="text-link hover:underline"
                          aria-label={`Xem đơn bảo hiểm của ${v.fullName}`}
                        >
                          Xem đơn
                        </Link>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <EmptyRow colSpan={8}>
                  {f.q || chips.length ? "Không có mã khớp bộ lọc." : "Chưa cấp mã voucher nào."}
                </EmptyRow>
              )}
            </tbody>
          </DataTable>
          <Pager
            page={page}
            total={total}
            pageSize={PAGE_SIZE}
            href={(p) => `/vouchers?${voucherFilterQuery(f, { page: String(p) })}`}
          />
        </Card>
      </main>
    </>
  );
}
