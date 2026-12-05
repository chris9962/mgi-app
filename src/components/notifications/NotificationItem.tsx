import { clsx } from "clsx";
import { Settings, Shield } from "lucide-react";
import { formatDateTime } from "@/lib/dates";
import { NOTIFICATION_KIND, type NotificationRow } from "@/lib/notifications";

const ICON = { insurance: Shield, system: Settings };

// Một dòng thông báo, dùng chung cho hộp của chuông và trang Thông báo.
// Chưa đọc: nền nhấn và tiêu đề đậm, hai dấu hiệu để không truyền thông tin chỉ bằng màu.
export function NotificationItem({ row, onOpen }: { row: NotificationRow; onOpen: () => void }) {
  const Icon = ICON[NOTIFICATION_KIND[row.kind].group];
  return (
    <button
      type="button"
      onClick={onOpen}
      className={clsx(
        "grid w-full grid-cols-[30px_1fr] gap-2.5 px-3.5 py-2.5 text-left wrap-anywhere hover:bg-surface focus-visible:-outline-offset-2",
        !row.read && "bg-accent-soft hover:bg-accent-soft",
      )}
    >
      <span
        aria-hidden
        className="grid size-[30px] place-items-center rounded-lg bg-surface text-text-2"
      >
        <Icon size={16} />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className={clsx("text-sm", row.read ? "font-medium text-text-2" : "font-semibold")}>
          {row.title}
          {!row.read && <span className="sr-only">, chưa đọc</span>}
        </span>
        <span className="text-[13px] leading-[1.45] text-text-2">{row.body}</span>
        <span className="text-xs text-text-3 tabular-nums">{formatDateTime(row.at)}</span>
      </span>
    </button>
  );
}
