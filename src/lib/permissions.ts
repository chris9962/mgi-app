import type { Permission, SessionUser } from "./types";

// Hàm kiểm quyền duy nhất. Giao diện dùng để ẩn hiện, máy chủ dùng để chặn: hai nơi hỏi cùng một câu.
export const ACTIONS = [
  "users",
  "system",
  "customers",
  "delete_customers",
  "manage_banks",
  "export_excel",
  "schools",
  "vouchers",
  "insurance",
  "insurance_status",
  "view_id_number",
] as const;
export type Action = (typeof ACTIONS)[number];

const GRANTABLE: readonly string[] = [
  "manage_banks",
  "export_excel",
  "schools",
  "vouchers",
  "insurance",
  "insurance_status",
  "view_id_number",
] satisfies Permission[];

export function can(user: SessionUser, action: Action): boolean {
  if (user.role === "admin") return true;
  if (action === "system") return false;
  if (user.role === "manager") return true;
  if (action === "customers") return user.managedBankIds.length > 0;
  return GRANTABLE.includes(action) && user.permissions.includes(action as Permission);
}

export type IdNumberView = { idNumber: string; idNumberHidden: boolean };

// Dữ liệu trả về trình duyệt phải lấy CCCD qua hàm này. idNumberHidden: đã có số nhưng người xem không có quyền.
export const idNumberFor = (user: SessionUser, saved: string | null): IdNumberView =>
  can(user, "view_id_number")
    ? { idNumber: saved ?? "", idNumberHidden: false }
    : { idNumber: "", idNumberHidden: Boolean(saved) };

export type CustomerScope = { all: true } | { all: false; bankIds: string[] };

export function customerScope(user: SessionUser): CustomerScope {
  return user.role === "staff" ? { all: false, bankIds: user.managedBankIds } : { all: true };
}

// Quản lý ngân hàng sửa mọi ngân hàng; Nhân viên được giao chỉ sửa ngân hàng của mình.
export const canManageBank = (user: SessionUser, bankId: string): boolean =>
  can(user, "manage_banks") || user.managedBankIds.includes(bankId);

export const canManageAnyBank = (user: SessionUser): boolean =>
  can(user, "manage_banks") || user.managedBankIds.length > 0;

// Hậu kiểm theo phạm vi hồ sơ: quyền Quản lý ngân hàng chỉ để cấu hình, không mở ảnh và kết quả của học sinh.
export const reviewsBank = (user: SessionUser, bankId: string): boolean => {
  const scope = customerScope(user);
  return scope.all || scope.bankIds.includes(bankId);
};
