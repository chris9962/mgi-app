import { ChevronDown } from "lucide-react";
import { TopBar } from "@/components/shell/TopBar";
import { SearchBox } from "@/components/ui/SearchBox";
import { qaFor, searchQa } from "@/lib/qa";
import { readParam, type Params } from "@/lib/urlParams";
import { requirePageWhere } from "@/server/auth/current";

export const metadata = { title: "Hỏi đáp" };

export default async function QaPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requirePageWhere((u) => qaFor(u).length > 0);
  const q = readParam(await searchParams, "q");
  const items = searchQa(user, q);
  return (
    <>
      <TopBar title="Hỏi đáp" />
      <main className="flex max-w-[1040px] flex-col gap-3 p-6">
        <div className="mx-auto mb-2 w-full max-w-[640px]">
          <SearchBox
            wide
            action="/qa"
            label="Tìm câu hỏi"
            placeholder="Tìm câu hỏi…"
            defaultValue={q}
          />
        </div>
        {items.length === 0 && (
          <p className="p-[17.6px] text-text-3">Không có câu hỏi khớp từ khoá.</p>
        )}
        {items.map((item, i) => (
          <details
            key={item.id}
            open={i === 0}
            className="group rounded-[14px] border border-line bg-card shadow-card"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-[14px] px-4 py-3.5 font-semibold [&::-webkit-details-marker]:hidden">
              {item.question}
              <ChevronDown
                size={18}
                aria-hidden
                className="flex-none text-text-3 transition-transform group-open:rotate-180"
              />
            </summary>
            <div className="grid grid-cols-[1fr_1.25fr] items-start gap-4 border-t border-line px-4 pt-3.5 pb-4 mobile:grid-cols-1">
              <ol className="flex list-decimal flex-col gap-2 pl-5 text-[13.5px] leading-[1.55]">
                {item.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              {/* preload="none": trang có nhiều clip, chỉ tải clip nhân viên bấm phát. */}
              <video
                controls
                preload="none"
                src={`/api/admin/qa/${item.id}/video`}
                poster={`/api/admin/qa/${item.id}/poster`}
                aria-label={item.question}
                className="aspect-video w-full rounded-[10px] bg-black"
              />
            </div>
          </details>
        ))}
      </main>
    </>
  );
}
