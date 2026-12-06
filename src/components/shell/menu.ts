import { can, canManageAnyBank } from "@/lib/permissions";
import { qaFor } from "@/lib/qa";
import type { SessionUser } from "@/lib/types";

export type MenuItem = { href: string; label: string; exact?: boolean };
type MenuEntry = MenuItem & { allow: (user: SessionUser) => boolean };
export type MenuGroup = { key: string; label: string; items: MenuItem[] };

// Chỉ liệt kê trang đã có. Thêm trang ở giai đoạn sau thì thêm dòng vào đây.
const MENU: { key: string; label: string; items: MenuEntry[] }[] = [
  {
    key: "work",
    label: "Nghiệp vụ",
    items: [
      { href: "/customers", label: "Hồ sơ học sinh", allow: (u) => can(u, "customers") },
      { href: "/customer-banks", label: "Ngân hàng", allow: (u) => can(u, "customers") },
      { href: "/vouchers", label: "Mã voucher", allow: (u) => can(u, "vouchers") },
      { href: "/insurance", label: "Bảo hiểm", allow: (u) => can(u, "insurance") },
    ],
  },
  {
    key: "data",
    label: "Cấu hình dữ liệu",
    items: [
      { href: "/schools", label: "Trường", allow: (u) => can(u, "schools") },
      { href: "/banks", label: "Ngân hàng", exact: true, allow: canManageAnyBank },
      { href: "/banks/codes", label: "Mã giới thiệu", allow: canManageAnyBank },
    ],
  },
  {
    key: "manage",
    label: "Quản lý",
    items: [{ href: "/users", label: "Tài khoản", allow: (u) => can(u, "users") }],
  },
  {
    key: "system",
    label: "Hệ thống",
    items: [
      { href: "/zalo", label: "Tin Zalo", allow: (u) => can(u, "customers") },
      { href: "/settings", label: "Cài đặt", allow: (u) => can(u, "system") },
      { href: "/ops", label: "Vận hành hệ thống", allow: (u) => can(u, "system") },
    ],
  },
  {
    key: "support",
    label: "Hỗ trợ",
    items: [{ href: "/qa", label: "Hỏi đáp", allow: (u) => qaFor(u).length > 0 }],
  },
];

export const menuFor = (user: SessionUser): MenuGroup[] =>
  MENU.map((g) => ({
    key: g.key,
    label: g.label,
    items: g.items
      .filter((i) => i.allow(user))
      .map(({ href, label, exact }) => ({ href, label, exact })),
  })).filter((g) => g.items.length);
