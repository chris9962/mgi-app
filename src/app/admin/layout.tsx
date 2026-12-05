import type { Metadata } from "next";

// icons ở đây thay hẳn icons của layout gốc, nên ghi lại cả favicon.
export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  icons: { icon: "/brand/logo.png", apple: "/brand/apple-touch-icon.png" },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
