export const MAX_GUIDE_CHARS = 20_000;

// Màu chữ ghi thẳng vào HTML đang lưu nên không dùng token; tests/unit/contrast.test.ts đo trên nền trang và mọi màu highlight.
export const GUIDE_TEXT_COLORS = [
  { color: "#201e1d", label: "Đen" },
  { color: "#574f44", label: "Xám" },
  { color: "#991b1b", label: "Đỏ" },
  { color: "#8a3412", label: "Cam" },
  { color: "#065f46", label: "Xanh lá" },
  { color: "#1e40af", label: "Xanh dương" },
  { color: "#5b21b6", label: "Tím" },
  { color: "#9d174d", label: "Hồng" },
];

export const GUIDE_MARKERS = [
  { key: "yellow", title: "Vàng" },
  { key: "green", title: "Xanh lá" },
  { key: "blue", title: "Xanh dương" },
  { key: "pink", title: "Hồng" },
  { key: "orange", title: "Cam" },
  { key: "purple", title: "Tím" },
];

const escapeHtml = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

// Hướng dẫn lưu trước khi có CKEditor là mảng bước: đổi lúc đọc nên không cần migration.
export function guideHtml(stored: unknown): string {
  if (typeof stored === "string") return stored;
  if (!Array.isArray(stored)) return "";
  const items = stored
    .filter((s): s is string => typeof s === "string")
    .map((s) => `<li>${escapeHtml(s)}</li>`);
  return items.length ? `<ol>${items.join("")}</ol>` : "";
}

// CKEditor trả các đoạn trống thành <p>&nbsp;</p>: lưu nguyên thì màn học sinh hiện một khoảng trắng thay cho "Chưa có hướng dẫn".
export const isBlankGuide = (html: string) => !html.replace(/<[^>]*>|&nbsp;|\s/g, "");
