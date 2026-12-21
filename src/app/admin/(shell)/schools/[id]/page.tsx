import { Users } from "lucide-react";
import { notFound } from "next/navigation";
import { TopBar } from "@/components/shell/TopBar";
import { BackLink } from "@/components/ui/BackLink";
import { Card } from "@/components/ui/Card";
import { DataTable, EmptyRow, TableHead } from "@/components/ui/DataTable";
import { FilterChips } from "@/components/ui/FilterChips";
import { Pager } from "@/components/ui/Pager";
import { SearchBox } from "@/components/ui/SearchBox";
import { StatusTag } from "@/components/ui/StatusTag";
import { UrlFilters } from "@/components/ui/UrlFilters";
import { AddClassButton, ClassActions } from "@/components/schools/ClassActions";
import { requirePage } from "@/server/auth/current";
import { CLASS_PAGE_SIZE, listClasses, type ClassSource } from "@/server/classes";
import { isUuid } from "@/server/http/responses";
import { getSchool } from "@/server/schools";
import { classLink } from "@/lib/links";
import { readParam, type Params } from "@/lib/urlParams";

export const metadata = { title: "Lớp" };

const SOURCE_LABEL: Record<ClassSource, string> = { staff: "Nhân viên", profile: "Hồ sơ" };
const isSource = (v: string): v is ClassSource => v in SOURCE_LABEL;

export default async function SchoolClassesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Params>;
}) {
  await requirePage("schools");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const school = isUuid(id) ? await getSchool(id) : null;
  if (!school) notFound();
  const q = readParam(sp, "q");
  const picked = readParam(sp, "source");
  const source = isSource(picked) ? picked : undefined;
  const {
    rows,
    total,
    page: current,
    unassigned,
  } = await listClasses({ schoolId: id, q, page: Number(readParam(sp, "page")) || 1, source });
  const base = `/schools/${id}`;
  const filter: Record<string, string> = source ? { source } : {};
  const href = (p: number) =>
    `${base}?${new URLSearchParams({ ...filter, ...(q ? { q } : {}), page: String(p) })}`;
  // Dòng Không có không phải lớp: chỉ hiện ở trang cuối khi không tìm, không lọc.
  const lastPage = current >= Math.ceil(total / CLASS_PAGE_SIZE);
  const showUnassigned = !q && !source && lastPage && unassigned.customerCount > 0;

  return (
    <>
      <TopBar
        title={school.name}
        actions={
          <>
            <SearchBox action={base} placeholder="Tên lớp…" defaultValue={q} hidden={filter} />
            <UrlFilters
              path={base}
              params={{ ...filter, ...(q ? { q } : {}) }}
              defs={[
                {
                  kind: "choice",
                  id: "source",
                  label: "Nguồn",
                  key: "source",
                  options: [
                    { value: "", label: "Mọi nguồn" },
                    ...Object.entries(SOURCE_LABEL).map(([value, label]) => ({ value, label })),
                  ],
                },
              ]}
            />
            <AddClassButton schoolId={id} />
          </>
        }
      />
      <main className="grid gap-4 p-6">
        <BackLink href="/schools">Trường</BackLink>
        <FilterChips
          chips={
            source
              ? [
                  {
                    label: `Nguồn: ${SOURCE_LABEL[source]}`,
                    href: `${base}${q ? `?${new URLSearchParams({ q })}` : ""}`,
                  },
                ]
              : []
          }
        />
        <Card title="Lớp" icon={<Users size={17} aria-hidden />} meta={`${total} lớp`}>
          <DataTable caption="Lớp, nguồn, số hồ sơ và trạng thái">
            <TableHead columns={["Lớp", "Nguồn", "Hồ sơ", "Đạt ≥ 1", "Trạng thái", "Thao tác"]} />
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>{SOURCE_LABEL[c.source]}</td>
                  <td className="tabular-nums">{c.customerCount}</td>
                  <td className="tabular-nums">{c.passedCount}</td>
                  <td>
                    {c.active ? (
                      <StatusTag tone="ok">Đang mở</StatusTag>
                    ) : (
                      <StatusTag tone="neutral">Đã đóng</StatusTag>
                    )}
                  </td>
                  <td>
                    <ClassActions
                      schoolId={id}
                      schoolName={school.name}
                      schoolClass={{ id: c.id, name: c.name, active: c.active }}
                      empty={c.customerCount === 0}
                      link={classLink(c.id)}
                    />
                  </td>
                </tr>
              ))}
              {showUnassigned && (
                <tr className="text-text-2">
                  <td>Không có</td>
                  <td />
                  <td className="tabular-nums">{unassigned.customerCount}</td>
                  <td className="tabular-nums">{unassigned.passedCount}</td>
                  <td />
                  <td />
                </tr>
              )}
              {!rows.length && !showUnassigned && (
                <EmptyRow colSpan={6}>
                  {source
                    ? "Không có lớp khớp bộ lọc."
                    : q
                      ? "Không có lớp khớp từ khoá."
                      : "Chưa có lớp nào."}
                </EmptyRow>
              )}
            </tbody>
          </DataTable>
          <Pager page={current} total={total} pageSize={CLASS_PAGE_SIZE} href={href} />
        </Card>
      </main>
    </>
  );
}
