// Mỗi ngân hàng từ ngân hàng Đạt thứ 2 (theo thứ tự Đạt, chốt 2026-12-04) có một quà, chuyển vào chính ngân hàng đó (chốt 2026-12-01).
export type GiftSlot<C> = { bankId: string; bankName: string; claim: C | null };

// claims theo thứ tự khai. Dòng khai trước luật này có thể nằm ở ngân hàng Đạt đầu: tính là quà của ngân hàng đầu tiên còn trống.
// Dòng khai của ngân hàng chưa Đạt chờ tới khi ngân hàng đó Đạt.
export function giftSlots<C extends { bankId: string }>(
  passed: { id: string; name: string }[],
  claims: C[],
): GiftSlot<C>[] {
  const slots: GiftSlot<C>[] = passed.slice(1).map((b) => ({
    bankId: b.id,
    bankName: b.name,
    claim: claims.find((c) => c.bankId === b.id) ?? null,
  }));
  for (const c of claims) {
    if (slots.some((s) => s.claim === c) || !passed.some((b) => b.id === c.bankId)) continue;
    const free = slots.find((s) => !s.claim);
    if (free) free.claim = c;
  }
  return slots;
}
