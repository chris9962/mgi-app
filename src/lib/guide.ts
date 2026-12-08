// Màu chữ ghi thẳng vào HTML đang lưu nên không dùng token; tests/unit/contrast.test.ts đo trên nền trang.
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

// CKEditor trả các đoạn trống thành <p>&nbsp;</p>: lưu nguyên thì bước học sinh xem có một dòng trắng.
export const isBlankGuide = (html: string) => !html.replace(/<[^>]*>|&nbsp;|\s/g, "");
