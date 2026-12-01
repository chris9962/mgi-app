import { notFound } from "next/navigation";
import { AnnotatedShot } from "@/components/releases/AnnotatedShot";
import { ReleaseVersion } from "@/components/releases/ReleaseVersion";
import { TopBar } from "@/components/shell/TopBar";
import { BackLink } from "@/components/ui/BackLink";
import { releaseById, sectionsFor } from "@/lib/releases";
import { requirePage } from "@/server/auth/current";

export const metadata = { title: "Bản cập nhật" };

export default async function ReleasePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePage();
  const release = releaseById((await params).id);
  if (!release) notFound();
  return (
    <>
      <TopBar title={release.title} />
      <main className="flex flex-col gap-4 p-6">
        <BackLink href="/releases">Bản cập nhật</BackLink>
        <p className="max-w-[720px] leading-[1.6] text-text-2">
          <ReleaseVersion version={release.version} /> {release.summary}
        </p>
        {sectionsFor(release, user).map((section, i) => (
          <section
            key={i}
            className="max-w-[720px] rounded-[14px] border border-line bg-card px-[17.6px] py-[13.2px] shadow-card"
          >
            <h2 className="mb-2.5 text-[15px] font-semibold">{section.title}</h2>
            {section.items.length > 0 && (
              <ul className="flex list-disc flex-col gap-2 pl-5 leading-[1.55]">
                {section.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            {section.steps && (
              <ol className="mt-[13.2px] grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-x-[13.2px] gap-y-[17.6px]">
                {section.steps.map((step, j) => (
                  <li key={step.shot.key} className="flex flex-col gap-2.5">
                    <p className="flex items-start gap-2 text-sm leading-5">
                      <span
                        aria-hidden
                        className="grid size-5 flex-none place-items-center rounded-full bg-accent text-xs leading-none font-semibold text-on-accent"
                      >
                        {j + 1}
                      </span>
                      {step.text}
                    </p>
                    <AnnotatedShot shot={step.shot} />
                  </li>
                ))}
              </ol>
            )}
          </section>
        ))}
      </main>
    </>
  );
}
