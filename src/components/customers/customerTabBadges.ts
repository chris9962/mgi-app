import { CUSTOMER_BANK_STATUS_LABEL } from "@/lib/customerBankFilters";
import type { CustomerBankStatus } from "@/lib/studentState";
import { ZALO_STATUS_LABEL } from "@/lib/zaloFilters";

export type TabBadge = { count: number; waiting: string | null };

type Source = {
  banks: { status: CustomerBankStatus }[];
  gifts: {
    slots: { claim: { paidAt: Date | null } | null }[];
    banks: { paidAt: Date | null }[];
  };
  vouchers: {
    insurance: object | null;
    zalo: { status: keyof typeof ZALO_STATUS_LABEL } | null;
  }[];
};

// Chấm vàng: tab còn mục đang chờ nhân viên hoặc hệ thống xử lý.
export function customerTabBadges(c: Source): Record<"banks" | "gifts" | "zalo", TabBadge> {
  const messages = c.vouchers.flatMap((v) => (v.zalo ? [v.zalo] : []));
  const stuck =
    messages.find((m) => m.status === "failed") ?? messages.find((m) => m.status === "queued");
  return {
    banks: {
      count: c.banks.length,
      waiting: c.banks.some((b) => b.status === "pending")
        ? `Có ngân hàng ${CUSTOMER_BANK_STATUS_LABEL.pending}`
        : null,
    },
    gifts: {
      count:
        c.gifts.slots.length + c.gifts.banks.length + c.vouchers.filter((v) => v.insurance).length,
      waiting:
        c.gifts.slots.some((g) => g.claim && !g.claim.paidAt) ||
        c.gifts.banks.some((g) => !g.paidAt)
          ? "Có quà Chờ chuyển"
          : null,
    },
    zalo: {
      count: messages.length,
      waiting: stuck ? `Tin ${ZALO_STATUS_LABEL[stuck.status]}` : null,
    },
  };
}
