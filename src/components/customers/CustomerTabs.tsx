import { clsx } from "clsx";
import Link from "next/link";

export const CUSTOMER_TABS = ["info", "banks", "gifts", "zalo"] as const;
export type CustomerTab = (typeof CUSTOMER_TABS)[number];

const LABEL: Record<CustomerTab, string> = {
  info: "Thông tin",
  banks: "Ngân hàng",
  gifts: "Quà tặng",
  zalo: "Tin nhắn Zalo",
};

// Tab nằm trên URL: tải lại trang, Quay lại, gửi link cho người khác đều mở đúng tab.
export function CustomerTabs({
  customerId,
  current,
}: {
  customerId: string;
  current: CustomerTab;
}) {
  return (
    <nav aria-label="Hồ sơ học sinh" className="flex gap-6 overflow-x-auto border-b border-line">
      {CUSTOMER_TABS.map((t) => (
        <Link
          key={t}
          href={t === "info" ? `/customers/${customerId}` : `/customers/${customerId}?tab=${t}`}
          scroll={false}
          aria-current={t === current ? "page" : undefined}
          className={clsx(
            "shrink-0 border-b-2 px-1 pb-2.5 text-sm font-semibold whitespace-nowrap",
            t === current
              ? "border-accent text-accent-ink"
              : "border-transparent text-text-2 hover:text-text",
          )}
        >
          {LABEL[t]}
        </Link>
      ))}
    </nav>
  );
}
