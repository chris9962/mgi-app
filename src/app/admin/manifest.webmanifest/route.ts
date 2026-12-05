import { BRAND_NAME } from "@/lib/brand";

// Proxy đưa /manifest.webmanifest của tên miền quản lý vào đây; manifest.ts của Next chỉ đặt được ở gốc app, mà gốc thì web học sinh cũng nhận.
// iPhone chỉ nhận thông báo đẩy khi trang được thêm vào Màn hình chính với display standalone.
export function GET() {
  return Response.json(
    {
      id: "/",
      name: BRAND_NAME,
      short_name: BRAND_NAME,
      lang: "vi",
      start_url: "/",
      scope: "/",
      display: "standalone",
      background_color: "#f8f5f0",
      theme_color: "#f8f5f0",
      icons: [
        { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        {
          src: "/brand/icon-maskable-512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable",
        },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
