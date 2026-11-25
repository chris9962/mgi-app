import { StatusTag, type Tone } from "@/components/ui/StatusTag";
import { ORDER_STATUS_LABEL, type OrderStatus } from "@/lib/insurance";

const TONE: Record<OrderStatus, Tone> = {
  queued: "neutral",
  creating: "progress",
  awaiting_certificate: "progress",
  manual_queued: "warn",
  manual_progress: "progress",
  done: "ok",
  cancelled: "neutral",
};

export const orderTag = (status: OrderStatus) => (
  <StatusTag tone={TONE[status]}>{ORDER_STATUS_LABEL[status]}</StatusTag>
);
