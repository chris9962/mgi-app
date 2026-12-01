export function ReleaseVersion({ version }: { version: string }) {
  return (
    <span className="inline-flex items-center rounded-full border border-line px-2.5 py-[3px] text-[11px] leading-[1.55] font-normal tracking-[0.02em] whitespace-nowrap text-text-2">
      v{version}
    </span>
  );
}
