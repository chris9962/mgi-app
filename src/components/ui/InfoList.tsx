import type { ReactNode } from "react";

export type InfoItem = [label: string, value: ReactNode];

export function InfoList({ items }: { items: InfoItem[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="flex flex-col gap-0.5">
          <dt className="text-[13px] text-text-2">{k}</dt>
          <dd className="text-sm wrap-anywhere">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
