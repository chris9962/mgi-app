import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { orderTag } from "@/components/insurance/orderView";
import { TopBar } from "@/components/shell/TopBar";
import { Card } from "@/components/ui/Card";
import { DataTable, EmptyRow, TableHead } from "@/components/ui/DataTable";
import { ExportButton } from "@/components/ui/ExportButton";
import { FilterChips } from "@/components/ui/FilterChips";
import { Pager } from "@/components/ui/Pager";
import { SearchBox } from "@/components/ui/SearchBox";
import { UrlFilters, type FilterDef } from "@/components/ui/UrlFilters";
import { UserLink } from "@/components/users/UserLink";
import { formatDateTime, formatDay } from "@/lib/dates";
import {
  INSURANCE_PRODUCTS,
  ORDER_STATUS_LABEL,
  ORDER_STATUSES,
  PRODUCT_SHORT,
} from "@/lib/insurance";
import { insuranceFilterQuery, type InsuranceFilters } from "@/lib/insuranceFilters";
import { can, customerScope } from "@/lib/permissions";
import { requirePage } from "@/server/auth/current";
import { listOrders, PAGE_SIZE, readInsuranceFilters } from "@/server/insuranceList";

export const metadata = { title: "Bảo hiểm" };

export default async function InsurancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePage("insurance");
  const sp = await searchParams;
  const { filters: f, schools } = await readInsuranceFilters(sp);
  const { rows, total, page } = await listOrders(user, f, Number(sp.page) || 1);
  // Hồ sơ chỉ mở được khi người xem thấy mọi hồ sơ, như trang chi tiết đơn.
  const linkName = can(user, "customers") && customerScope(user).all;
  const linkUsers = can(user, "users");
  const params = Object.fromEntries(new URLSearchParams(insuranceFilterQuery({ ...f, q: "" })));
  const without = (patch: Partial<InsuranceFilters>) =>
    `/insurance?${insuranceFilterQuery({ ...f, ...patch })}`;
  const dateChip =
    f.from && f.to
      ? `Ngày tạo: ${formatDay(f.from)} – ${formatDay(f.to)}`
      : f.from
        ? `Tạo từ ${formatDay(f.from)}`
        : f.to
          ? `Tạo đến ${formatDay(f.to)}`
          : "";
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
    ...(f.product
      ? [{ label: `Loại: ${PRODUCT_SHORT[f.product]}`, href: without({ product: "" }) }]
      : []),
    ...(f.status
      ? [{ label: `Trạng thái: ${ORDER_STATUS_LABEL[f.status]}`, href: without({ status: "" }) }]
      : []),
  ];
  const defs: FilterDef[] = [
    { kind: "dates", id: "created", label: "Ngày tạo đơn", fromKey: "from", toKey: "to" },
    {
      kind: "search",
      id: "school",
      label: "Trường",
      key: "school",
      url: "/api/admin/insurance/schools",
      selected: schools,
      placeholder: "Gõ để tìm trường…",
    },
    {
      kind: "choice",
      id: "product",
      label: "Loại bảo hiểm",
      key: "product",
      options: [
        { value: "", label: "Mọi loại" },
        ...INSURANCE_PRODUCTS.map((v) => ({ value: v, label: PRODUCT_SHORT[v] })),
      ],
    },
    {
      kind: "choice",
      id: "status",
      label: "Trạng thái",
      key: "status",
      options: [
        { value: "", label: "Mọi trạng thái" },
        ...ORDER_STATUSES.map((v) => ({ value: v, label: ORDER_STATUS_LABEL[v] })),
      ],
    },
  ];

  return (
    <>
      <TopBar
        title="Bảo hiểm"
        actions={
          <>
            <SearchBox
              action="/insurance"
              placeholder="Học sinh, mã đơn, số giấy chứng nhận…"
              defaultValue={f.q}
              hidden={params}
            />
            <UrlFilters
              path="/insurance"
              params={{ ...params, ...(f.q ? { q: f.q } : {}) }}
              defs={defs}
            />
            {can(user, "export_excel") && (
              <ExportButton
                screen="insurance"
                href={`/api/admin/insurance/export?${insuranceFilterQuery(f)}`}
              />
            )}
          </>
        }
      />
      <main className="p-6">
        <FilterChips chips={chips} />
        <Card
          title="Đơn bảo hiểm"
          icon={<ShieldCheck size={17} aria-hidden />}
          meta={`${total} đơn`}
        >
          <DataTable caption="Đơn bảo hiểm, học sinh, trường, trạng thái và giấy chứng nhận">
            <TableHead
              columns={[
                "Ngày tạo đơn",
                "Mã đơn",
                "Loại",
                "Học sinh",
                "Trường",
                "Trạng thái",
                "Giấy chứng nhận",
                "Người xử lý",
              ]}
            />
            <tbody>
              {rows.map((o) => (
                <tr key={o.id}>
                  <td className="tabular-nums">{formatDateTime(o.createdAt)}</td>
                  <td>
                    <Link
                      href={`/insurance/${o.id}`}
                      className="font-mono text-link hover:underline"
                    >
                      {o.code}
                    </Link>
                  </td>
                  <td>{PRODUCT_SHORT[o.product]}</td>
                  <td>
                    {linkName ? (
                      <Link
                        href={`/customers/${o.customerId}`}
                        className="text-link hover:underline"
                      >
                        {o.fullName}
                      </Link>
                    ) : (
                      o.fullName
                    )}
                    {o.className && ` - ${o.className}`}
                  </td>
                  <td>{o.schoolName}</td>
                  <td>{orderTag(o.status)}</td>
                  <td>{o.certificateNo || <span className="text-text-3">Chưa có</span>}</td>
                  <td>
                    {o.handledBy && o.handledByName ? (
                      <UserLink
                        user={{ id: o.handledBy, fullName: o.handledByName }}
                        linked={linkUsers}
                      />
                    ) : (
                      <span className="text-text-3">Chưa có</span>
                    )}
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <EmptyRow colSpan={8}>
                  {f.q || chips.length ? "Không có đơn khớp bộ lọc." : "Chưa có đơn bảo hiểm nào."}
                </EmptyRow>
              )}
            </tbody>
          </DataTable>
          <Pager
            page={page}
            total={total}
            pageSize={PAGE_SIZE}
            href={(p) => `/insurance?${insuranceFilterQuery(f, { page: String(p) })}`}
          />
        </Card>
      </main>
    </>
  );
}
