"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { apiSend } from "@/lib/api";
import { ORDER_STATUS_LABEL, ORDER_STATUSES, type OrderStatus } from "@/lib/insurance";

// Huỷ đơn chỉ có trong danh sách khi đơn đang huỷ, để ô chọn hiện đúng trạng thái; nút Đặt khoá khi chọn trùng trạng thái hiện tại.
const optionsFor = (status: OrderStatus) =>
  ORDER_STATUSES.filter((s) => s !== "cancelled" || s === status).map((s) => ({
    value: s,
    label: ORDER_STATUS_LABEL[s],
  }));

export function StatusOverride({ orderId, status }: { orderId: string; status: OrderStatus }) {
  const router = useRouter();
  const [to, setTo] = useState<OrderStatus>(status);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const busy = pending || refreshing;

  async function apply() {
    setPending(true);
    const r = await apiSend("POST", `/api/admin/insurance/${orderId}/status`, { from: status, to });
    setPending(false);
    if (!r.ok) return setError(r.message);
    setError("");
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <div className="w-44">
          <Select
            label="Đặt trạng thái"
            hideLabel
            value={to}
            disabled={busy}
            onChange={(e) => {
              setTo(e.target.value as OrderStatus);
              setError("");
            }}
            options={optionsFor(status)}
          />
        </div>
        <Button variant="ghost" disabled={to === status || busy} onClick={apply}>
          Đặt
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-[12.5px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
