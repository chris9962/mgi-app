import { Users } from "lucide-react";
import Link from "next/link";
import { CustomerNoteButton } from "@/components/customers/CustomerNoteButton";
import { bankTag } from "@/components/customers/customerView";
import { TopBar } from "@/components/shell/TopBar";
import { Card } from "@/components/ui/Card";
import { DataTable, EmptyRow, TableHead } from "@/components/ui/DataTable";
import { ExportButton } from "@/components/ui/ExportButton";
import { FilterChips } from "@/components/ui/FilterChips";
import { Pager } from "@/components/ui/Pager";
import { SearchBox } from "@/components/ui/SearchBox";
import { UrlFilters, type FilterDef } from "@/components/ui/UrlFilters";
import { UserLinks } from "@/components/users/UserLink";
import {
  CHECK_LABEL,
  CUSTOMER_STATUSES,
  CUSTOMER_STATUS_LABEL,
  PASSED_LABEL,
  customerFilterQuery,
  type CustomerFilters,
} from "@/lib/customerFilters";
import { formatDate, formatShortDateTime } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { formatPhone } from "@/lib/text";
import { requirePage } from "@/server/auth/current";
import {
  listCustomers,
  PAGE_SIZE,
  readCustomerFilters,
  type ListBank,
} from "@/server/customerList";

export const metadata = { title: "Hồ sơ học sinh" };

const DEFS: FilterDef[] = [
  {
    kind: "choice",
    id: "status",
    label: "Trạng thái",
    key: "status",
    options: [
      { value: "", label: "Mọi trạng thái" },
      ...CUSTOMER_STATUSES.map((s) => ({ value: s, label: CUSTOMER_STATUS_LABEL[s] })),
    ],
  },
  { kind: "dates", id: "created", label: "Ngày", fromKey: "from", toKey: "to" },
  {
    kind: "choice",
    id: "passed",
    label: "Số ngân hàng đạt",
    key: "passed",
    options: [
      { value: "", label: "Mọi hồ sơ" },
      ...Object.entries(PASSED_LABEL).map(([value, label]) => ({ value, label })),
    ],
  },
  {
    kind: "choice",
    id: "check",
    label: "Xác thực ảnh",
    key: "check",
    options: [
      { value: "", label: "Mọi kết quả" },
      ...Object.entries(CHECK_LABEL).map(([value, label]) => ({ value, label })),
    ],
  },
];

type Labels = { id: string; label: string }[];
const joined = (labels: Labels) => labels.map((o) => o.label).join(", ");

function chipsOf(f: CustomerFilters, schools: Labels, classes: Labels) {
  const without = (patch: Partial<CustomerFilters>) =>
    `/customers?${customerFilterQuery({ ...f, ...patch })}`;
  const day = (v: string) => formatDate(`${v}T00:00:00+07:00`);
  const created =
    f.from && f.to
      ? `Ngày: ${day(f.from)} – ${day(f.to)}`
      : f.from
        ? `Từ ngày ${day(f.from)}`
        : f.to
          ? `Đến ngày ${day(f.to)}`
          : "";
  return [
    ...(schools.length
      ? [{ label: `Trường: ${joined(schools)}`, href: without({ school: [], class: [] }) }]
      : []),
    ...(classes.length ? [{ label: `Lớp: ${joined(classes)}`, href: without({ class: [] }) }] : []),
    ...(f.status
      ? [{ label: `Trạng thái: ${CUSTOMER_STATUS_LABEL[f.status]}`, href: without({ status: "" }) }]
      : []),
    ...(created ? [{ label: created, href: without({ from: "", to: "" }) }] : []),
    ...(f.passed ? [{ label: PASSED_LABEL[f.passed], href: without({ passed: "" }) }] : []),
    ...(f.check
      ? [{ label: `Xác thực ảnh: ${CHECK_LABEL[f.check]}`, href: without({ check: "" }) }]
      : []),
  ];
}

function BankCell({ banks }: { banks: ListBank[] }) {
  if (!banks.length) return <span className="text-text-3">Chưa chọn</span>;
  return (
    <ul className="flex flex-col gap-2">
      {banks.map((bank) => (
        <li key={bank.id} className="flex flex-col items-start gap-1">
          <span className="flex flex-wrap items-center gap-1.5 whitespace-nowrap">
            {bank.name} {bankTag(bank.status)}
          </span>
          {bank.check && (
            <span className="text-xs text-text-3">
              Xác thực ảnh {bank.check.passed}/{bank.check.total}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePage("customers");
  const sp = await searchParams;
  const { filters: f, schools, classes } = await readCustomerFilters(sp);
  const { rows, total, page } = await listCustomers(user, f, Number(sp.page) || 1);
  const linkUsers = can(user, "users");
  const { q } = f;
  const params = Object.fromEntries(new URLSearchParams(customerFilterQuery({ ...f, q: "" })));
  const defs: FilterDef[] = [
    {
      kind: "search",
      id: "school",
      label: "Trường",
      key: "school",
      url: "/api/admin/customer-banks/schools",
      selected: schools,
      placeholder: "Gõ để tìm trường…",
      resets: "class",
    },
    ...(f.school.length
      ? [
          {
            kind: "search" as const,
            id: "class",
            label: "Lớp",
            key: "class",
            url: `/api/admin/customers/classes?school=${f.school.join(",")}`,
            selected: classes,
            placeholder: "Gõ để tìm lớp…",
          },
        ]
      : []),
    ...DEFS,
  ];

  return (
    <>
      <TopBar
        title="Hồ sơ học sinh"
        actions={
          <>
            <SearchBox
              action="/customers"
              placeholder="Họ tên, SĐT…"
              defaultValue={q}
              hidden={params}
            />
            <UrlFilters path="/customers" params={{ ...params, ...(q ? { q } : {}) }} defs={defs} />
            {can(user, "export_excel") && (
              <ExportButton
                screen="customers"
                href={`/api/admin/customers/export?${customerFilterQuery(f)}`}
              />
            )}
          </>
        }
      />
      <main className="p-6">
        <FilterChips chips={chipsOf(f, schools, classes)} />
        <Card title="Hồ sơ học sinh" icon={<Users size={17} aria-hidden />} meta={`${total} hồ sơ`}>
          <DataTable caption="Hồ sơ học sinh, trường, ngân hàng đã chọn, người kiểm và ghi chú">
            <TableHead
              columns={[
                "Ngày",
                "Họ tên",
                "Đơn vị",
                "Trường",
                "SĐT",
                "Ngân hàng",
                "Người kiểm",
                "Ghi chú",
              ]}
            />
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="align-top">
                  <td className="tabular-nums">{formatShortDateTime(c.createdAt)}</td>
                  <td>
                    <Link href={`/customers/${c.id}`} className="text-link hover:underline">
                      {c.fullName}
                    </Link>
                  </td>
                  <td>{c.className}</td>
                  <td>{c.schoolName}</td>
                  <td className="tabular-nums">{formatPhone(c.phone)}</td>
                  <td>
                    <BankCell banks={c.banks} />
                  </td>
                  <td>
                    {c.reviewers.length ? (
                      <UserLinks users={c.reviewers} linked={linkUsers} />
                    ) : (
                      <span className="text-text-3">Chưa kiểm</span>
                    )}
                  </td>
                  <td>
                    <div className="flex items-start gap-2">
                      <CustomerNoteButton customerId={c.id} fullName={c.fullName} note={c.note} />
                      {c.note && (
                        <p
                          title={c.note}
                          className="line-clamp-2 w-48 pt-1.5 whitespace-pre-line wrap-anywhere"
                        >
                          {c.note}
                        </p>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <EmptyRow colSpan={8}>
                  {q || Object.keys(params).length
                    ? "Không có hồ sơ khớp bộ lọc."
                    : "Chưa có hồ sơ nào."}
                </EmptyRow>
              )}
            </tbody>
          </DataTable>
          <Pager
            page={page}
            total={total}
            pageSize={PAGE_SIZE}
            href={(p) => `/customers?${customerFilterQuery(f, { page: String(p) })}`}
          />
        </Card>
      </main>
    </>
  );
}
