// Mỗi ngân hàng từ ngân hàng thứ 2 trong danh sách có một quà, chuyển vào chính ngân hàng đó (chốt 2026-12-01).
export type GiftSlot<C> = { bankId: string; bankName: string; claim: C | null };

// claims theo thứ tự khai. Dòng khai trước luật này có thể nằm ở ngân hàng đầu: tính là quà của ngân hàng đầu tiên còn trống.
export function giftSlots<C extends { bankId: string }>(
  sent: { id: string; name: string }[],
  claims: C[],
): GiftSlot<C>[] {
  const slots: GiftSlot<C>[] = sent.slice(1).map((b) => ({
    bankId: b.id,
    bankName: b.name,
    claim: claims.find((c) => c.bankId === b.id) ?? null,
  }));
  for (const c of claims) {
    if (slots.some((s) => s.claim === c)) continue;
    const free = slots.find((s) => !s.claim);
    if (free) free.claim = c;
  }
  return slots;
}
