// VPBank và VPBank NEO mở chung app VPBank NEO, app có ô mã nhân viên tư vấn (DAO SALE) cạnh ô mã đối tác (việc #114, 2026-12-17).
const DAO_SALE_BANKS = ["VPA", "VPB"];
export const hasDaoSale = (bankCode: string): boolean => DAO_SALE_BANKS.includes(bankCode);
