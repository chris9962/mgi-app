import { MessageSquareWarning } from "lucide-react";
import Link from "next/link";
import { ResendButton } from "@/components/zalo/ResendButton";
import { TopBar } from "@/components/shell/TopBar";
import { Card } from "@/components/ui/Card";
import { DataTable, EmptyRow, TableHead } from "@/components/ui/DataTable";
import { FilterChips } from "@/components/ui/FilterChips";
import { Pager } from "@/components/ui/Pager";
import { SearchBox } from "@/components/ui/SearchBox";
import { StatusTag, type Tone } from "@/components/ui/StatusTag";
import { UrlFilters } from "@/components/ui/UrlFilters";
import { formatDateTime, formatShortDateTime } from "@/lib/dates";
import {
  parseZaloFilters,
  ZALO_STATUS_LABEL,
  zaloFilterQuery,
  type ZaloStatus,
} from "@/lib/zaloFilters";
import { formatPhone } from "@/lib/text";
import { requirePage } from "@/server/auth/current";
import { listZalo, MAX_ATTEMPTS, PAGE_SIZE, staleZaloCount, zaloStop } from "@/server/zalo/queue";

export const metadata = { title: "Tin Zalo lỗi" };

const TONE: Record<ZaloStatus, Tone> = { failed: "danger", queued: "progress", sent: "ok" };

export default async function ZaloPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePage("customers");
  const sp = await searchParams;
  const f = parseZaloFilters(sp);
  const [{ rows, total, page }, stop, stale] = await Promise.all([
    listZalo(user, f, Number(sp.page) || 1),
    zaloStop(),
    staleZaloCount(user),
  ]);
  const status: Record<string, string> = f.status === "failed" ? {} : { status: f.status };

  return (
    <>
      <TopBar
        title="Tin Zalo lỗi"
        actions={
          <>
            <SearchBox
              action="/zalo"
              placeholder="Họ tên, SĐT…"
              defaultValue={f.q}
              hidden={status}
            />
            <UrlFilters
              path="/zalo"
              params={{ status: f.status, ...(f.q ? { q: f.q } : {}) }}
              defs={[
                {
                  kind: "choice",
                  id: "status",
                  label: "Trạng thái",
                  key: "status",
                  none: "all",
                  options: [
                    ...Object.entries(ZALO_STATUS_LABEL).map(([value, label]) => ({
                      value,
                      label,
                    })),
                    { value: "all", label: "Mọi trạng thái" },
                  ],
                },
              ]}
            />
          </>
        }
      />
      <main className="p-6">
        {(stop || stale > 0) && (
          <div
            role="alert"
            className="mb-4 flex flex-col gap-1 rounded-[10px] border border-danger bg-danger-soft px-4 py-3 text-sm text-danger-ink"
          >
            {stop && (
              <p>
                Dừng gửi tin Zalo từ {formatDateTime(stop.since)}: {stop.reason}
              </p>
            )}
            {stale > 0 && (
              <p>
                <Link
                  href={`/zalo?${zaloFilterQuery({ q: "", status: "queued" })}`}
                  className="underline"
                >
                  {stale} tin Đang gửi quá 1 giờ
                </Link>
              </p>
            )}
          </div>
        )}
        <FilterChips
          chips={
            f.status === "all"
              ? []
              : [
                  {
                    label: `Trạng thái: ${ZALO_STATUS_LABEL[f.status]}`,
                    href: `/zalo?${zaloFilterQuery({ ...f, status: "all" })}`,
                  },
                ]
          }
        />
        <Card
          title="Tin Zalo"
          icon={<MessageSquareWarning size={17} aria-hidden />}
          meta={`${total} tin`}
        >
          <DataTable caption="Tin Zalo, người nhận, lỗi, số lần gửi và trạng thái">
            <TableHead
              columns={[
                "Gửi lúc",
                "Họ tên",
                "Trường",
                "SĐT nhận",
                "Lỗi",
                "Lần gửi",
                "Trạng thái",
                "Thao tác",
              ]}
            />
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td className="tabular-nums">{formatShortDateTime(m.sentAt ?? m.createdAt)}</td>
                  <td>
                    <Link href={`/customers/${m.customerId}`} className="text-link hover:underline">
                      {m.fullName}
                    </Link>
                  </td>
                  <td>{m.schoolName}</td>
                  <td className="tabular-nums">{formatPhone(m.toPhone)}</td>
                  <td>{m.error || <span className="text-text-3">Không có</span>}</td>
                  <td className="tabular-nums">
                    {m.attempts}/{MAX_ATTEMPTS}
                  </td>
                  <td>
                    <StatusTag tone={TONE[m.status]}>{ZALO_STATUS_LABEL[m.status]}</StatusTag>
                  </td>
                  <td>
                    {m.status === "failed" && (
                      <ResendButton id={m.id} fullName={m.fullName} toPhone={m.toPhone} />
                    )}
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <EmptyRow colSpan={8}>
                  {f.q || (f.status !== "failed" && f.status !== "all")
                    ? "Không có tin khớp bộ lọc."
                    : f.status === "failed"
                      ? "Không có tin lỗi."
                      : "Chưa có tin nào."}
                </EmptyRow>
              )}
            </tbody>
          </DataTable>
          <Pager
            page={page}
            total={total}
            pageSize={PAGE_SIZE}
            href={(p) => `/zalo?${zaloFilterQuery(f, { page: String(p) })}`}
          />
        </Card>
      </main>
    </>
  );
}
