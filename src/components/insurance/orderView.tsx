import { ChevronRight, Clock, Hand, PenLine } from "lucide-react";
import { StatusTag, type Tone } from "@/components/ui/StatusTag";
import { ORDER_STATUS_LABEL, type OrderStatus } from "@/lib/insurance";

// Mỗi trạng thái một cặp màu và icon riêng; hai trạng thái chung màu thì khác icon.
const TONE: Record<OrderStatus, Tone> = {
  queued: "neutral",
  creating: "progress",
  awaiting_certificate: "pending",
  manual_queued: "warn",
  manual_progress: "warn",
  awaiting_approval: "pending",
  done: "ok",
  // Như mgst-app: đỏ và dấu X nói đơn đã dừng hẳn, khác xám của Chờ tạo là chưa tới lượt.
  cancelled: "danger",
};

const ICON: Partial<Record<OrderStatus, React.ReactNode>> = {
  queued: <Clock size={12} strokeWidth={2.5} />,
  manual_progress: <Hand size={12} strokeWidth={2.5} />,
  awaiting_approval: <PenLine size={12} strokeWidth={2.5} />,
};

// linked: nhãn nằm trong link mở đơn, mũi tên cho biết bấm được.
export const orderTag = (status: OrderStatus, linked = false) => (
  <StatusTag tone={TONE[status]} icon={ICON[status]}>
    {linked ? (
      <>
        <span className="underline-offset-2 group-hover:underline">
          {ORDER_STATUS_LABEL[status]}
        </span>
        <ChevronRight size={12} strokeWidth={2.5} aria-hidden className="-mr-1 ml-0.5" />
      </>
    ) : (
      ORDER_STATUS_LABEL[status]
    )}
  </StatusTag>
);
