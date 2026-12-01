import type { SessionUser } from "@/lib/types";

// Vòng tròn đánh số trên ảnh, toạ độ tính theo phần trăm cạnh ảnh.
export type ReleaseMarker = { n: number; x: number; y: number; label: string };

export type ReleaseShot = {
  key: string;
  alt: string;
  width: number;
  height: number;
  markers: ReleaseMarker[];
};

export type ReleaseStep = { text: string; shot: ReleaseShot };

export type ReleaseSection = {
  title: string;
  items: string[];
  steps?: ReleaseStep[];
  // Bỏ trống là mọi người thấy. Mục về một trang thì dùng đúng điều kiện mở trang đó ở components/shell/menu.ts.
  visibleTo?: (user: SessionUser) => boolean;
};

export type Release = {
  // Ngày của bản dạng YYYY-MM-DD, cũng là đường dẫn /releases/<id>.
  id: string;
  version: string;
  title: string;
  summary: string;
  sections: ReleaseSection[];
};

export type PendingRelease = Pick<Release, "id" | "version" | "title" | "summary">;
