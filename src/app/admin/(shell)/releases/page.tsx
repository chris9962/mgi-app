import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { ReleaseVersion } from "@/components/releases/ReleaseVersion";
import { TopBar } from "@/components/shell/TopBar";
import { RELEASES } from "@/lib/releases";
import { requirePage } from "@/server/auth/current";

export const metadata = { title: "Bản cập nhật" };

export default async function ReleasesPage() {
  await requirePage();
  return (
    <>
      <TopBar title="Bản cập nhật" />
      <main className="p-6">
        <ul className="flex max-w-[720px] flex-col gap-3">
          {RELEASES.map((r) => (
            <li key={r.id}>
              <Link
                href={`/releases/${r.id}`}
                className="flex items-center gap-2.5 rounded-xl border border-line bg-card px-4 py-3.5 shadow-card hover:border-accent"
              >
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {r.title}
                    <ReleaseVersion version={r.version} />
                  </span>
                  <span className="text-[13px] leading-[1.45] text-text-2">{r.summary}</span>
                </span>
                <ChevronRight size={16} aria-hidden className="ml-auto flex-none text-text-3" />
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
