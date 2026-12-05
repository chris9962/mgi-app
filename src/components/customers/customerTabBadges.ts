import { CUSTOMER_BANK_STATUS_LABEL } from "@/lib/customerBankFilters";
import type { CustomerBankStatus } from "@/lib/studentState";
import { ZALO_STATUS_LABEL } from "@/lib/zaloFilters";

export type TabBadge = { count: number; waiting: string | null };

type Source = {
  banks: { status: CustomerBankStatus }[];
  gifts: { slots: { claim: { paidAt: Date | null } | null }[] };
  insurance: object | null;
  zalo: { status: keyof typeof ZALO_STATUS_LABEL } | null;
};

// Chấm vàng: tab còn mục đang chờ nhân viên hoặc hệ thống xử lý.
export function customerTabBadges(c: Source): Record<"banks" | "gifts" | "zalo", TabBadge> {
  return {
    banks: {
      count: c.banks.length,
      waiting: c.banks.some((b) => b.status === "pending")
        ? `Có ngân hàng ${CUSTOMER_BANK_STATUS_LABEL.pending}`
        : null,
    },
    gifts: {
      count: c.gifts.slots.length + (c.insurance ? 1 : 0),
      waiting: c.gifts.slots.some((g) => g.claim && !g.claim.paidAt) ? "Có quà Chờ chuyển" : null,
    },
    zalo: {
      count: c.zalo ? 1 : 0,
      waiting:
        c.zalo && c.zalo.status !== "sent" ? `Tin ${ZALO_STATUS_LABEL[c.zalo.status]}` : null,
    },
  };
}
