import type { ReactNode } from "react";

export function ProfileGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="px-1 text-[13px] font-semibold text-text-2">{title}</h2>
      <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
        {children}
      </div>
    </section>
  );
}
