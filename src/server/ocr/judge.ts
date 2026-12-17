import { lineHasName, linesHaveExactCode, nameKey } from "./text";
import type { PhotoCheckItem } from "@/lib/photoCheck";

export type CheckSlot = {
  slotId: string;
  slotName: string;
  checkName: boolean;
  checkCode: boolean;
};
export type CheckValues = { fullName: string; referralCode: string; daoSale: string };

// Mã chỉ có QR thì dòng ngân hàng không có mã chữ, không có gì để so.
export const partsOf = (slot: CheckSlot, values: CheckValues) => ({
  name: slot.checkName,
  code: slot.checkCode && values.referralCode.trim() !== "",
  dao: slot.checkCode && values.daoSale.trim() !== "",
});

const listed = (parts: string[]): string =>
  parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} và ${parts.at(-1)}`;

// Không trích giá trị trên ảnh để hiện: không thấy thì chỉ nói không tìm thấy giá trị hệ thống, người quản mở ảnh xem.
export function judgeSlot(
  slot: CheckSlot,
  lines: string[] | null,
  values: CheckValues,
): PhotoCheckItem {
  const parts = partsOf(slot, values);
  const expected = [
    parts.name && values.fullName,
    parts.code && values.referralCode,
    parts.dao && values.daoSale,
  ]
    .filter(Boolean)
    .join(" - ");
  const base = { slotId: slot.slotId, slotName: slot.slotName, expected };
  if (!lines) return { ...base, passed: false, reason: "Chưa có ảnh." };
  const missing = [
    parts.name &&
      !lines.some((line) => lineHasName(line, nameKey(values.fullName))) &&
      `họ tên ${values.fullName}`,
    parts.code &&
      !linesHaveExactCode(lines, values.referralCode) &&
      `mã giới thiệu ${values.referralCode}`,
    parts.dao && !linesHaveExactCode(lines, values.daoSale) && `mã DAO SALE ${values.daoSale}`,
  ].filter((m) => m !== false);
  if (missing.length)
    return { ...base, passed: false, reason: `Không tìm thấy ${listed(missing)} trong ảnh.` };
  const found = listed(
    [parts.name && "họ tên", parts.code && "mã giới thiệu", parts.dao && "mã DAO SALE"].filter(
      (m) => m !== false,
    ),
  );
  return { ...base, passed: true, reason: found.charAt(0).toUpperCase() + found.slice(1) };
}
