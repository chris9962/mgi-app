import { School } from "lucide-react";
import Link from "next/link";
import { TopBar } from "@/components/shell/TopBar";
import { Card } from "@/components/ui/Card";
import { DataTable, EmptyRow, TableHead } from "@/components/ui/DataTable";
import { ExportButton } from "@/components/ui/ExportButton";
import { Pager } from "@/components/ui/Pager";
import { SearchBox } from "@/components/ui/SearchBox";
import { StatusTag } from "@/components/ui/StatusTag";
import { AddSchoolButton, SchoolActions } from "@/components/schools/SchoolActions";
import { requirePage } from "@/server/auth/current";
import { bankDoneTextOptions } from "@/server/bankDoneTexts";
import { listProvinces, listSchools, PAGE_SIZE } from "@/server/schools";
import { studentLink } from "@/lib/links";
import { can } from "@/lib/permissions";
import { readParam, type Params } from "@/lib/urlParams";

export const metadata = { title: "Trường" };

const shortProvince = (name: string) => name.replace(/^(Tỉnh|Thành phố)\s+/, "");

export default async function SchoolsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requirePage("schools");
  const sp = await searchParams;
  const q = readParam(sp, "q");
  const [{ rows, total, page: current }, provinces, textSets] = await Promise.all([
    listSchools({ q, page: Number(readParam(sp, "page")) || 1 }),
    listProvinces(),
    bankDoneTextOptions(),
  ]);
  const href = (p: number) =>
    `/schools?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <>
      <TopBar
        title="Trường"
        actions={
          <>
            <SearchBox action="/schools" placeholder="Tên trường, xã…" defaultValue={q} />
            {can(user, "export_excel") && (
              <ExportButton
                screen="schools"
                href={`/api/admin/schools/export?${new URLSearchParams(q ? { q } : {})}`}
              />
            )}
            <AddSchoolButton provinces={provinces} textSets={textSets} />
          </>
        }
      />
      <main className="p-6">
        <Card title="Trường" icon={<School size={17} aria-hidden />} meta={`${total} trường`}>
          <DataTable caption="Trường, địa chỉ, người liên hệ, số lớp, số hồ sơ và trạng thái">
            <TableHead
              columns={[
                "Trường",
                "Địa chỉ",
                "Người liên hệ",
                "Lớp",
                "Hồ sơ",
                "Đạt ≥ 1",
                "Trạng thái",
                "Thao tác",
              ]}
            />
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link
                      href={`/schools/${s.id}`}
                      className="text-link underline underline-offset-2"
                    >
                      {s.name}
                    </Link>
                  </td>
                  <td>
                    {s.wardName}, {shortProvince(s.provinceName)}
                  </td>
                  <td>
                    {s.contactName}
                    <span className="block text-xs text-text-3">{s.contactPhone}</span>
                  </td>
                  <td className="tabular-nums">{s.classCount}</td>
                  <td className="tabular-nums">{s.customerCount}</td>
                  <td className="tabular-nums">{s.passedCount}</td>
                  <td>
                    {s.active ? (
                      <StatusTag tone="ok">Đang mở</StatusTag>
                    ) : (
                      <StatusTag tone="neutral">Đã đóng</StatusTag>
                    )}
                  </td>
                  <td>
                    <SchoolActions
                      link={studentLink(s.id)}
                      active={s.active}
                      provinces={provinces}
                      textSets={textSets}
                      school={{
                        id: s.id,
                        name: s.name,
                        insuredGroup: s.insuredGroup,
                        bankDoneTextId: s.bankDoneTextId ?? "",
                        provinceCode: s.provinceCode,
                        wardCode: s.wardCode,
                        contactName: s.contactName,
                        contactPhone: s.contactPhone,
                      }}
                    />
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <EmptyRow colSpan={8}>
                  {q ? "Không có trường khớp từ khoá." : "Chưa có trường nào."}
                </EmptyRow>
              )}
            </tbody>
          </DataTable>
          <Pager page={current} total={total} pageSize={PAGE_SIZE} href={href} />
        </Card>
      </main>
    </>
  );
}
