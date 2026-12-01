import type { SessionUser } from "@/lib/types";
import type { Release, ReleaseSection } from "./types";

// Bản mới nhất đứng đầu: db:announce-release gửi phần tử đầu. Cách viết ở AGENTS.md, mục Viết release note.
export const RELEASES: Release[] = [
  {
    id: "2026-11-26",
    version: "1.0.0",
    title: "Cập nhật ngày 26/11/2026",
    summary: "Thêm trang Bản cập nhật.",
    sections: [
      {
        title: "Bản cập nhật",
        items: [
          "Số bản ở cuối menu mở trang Bản cập nhật.",
          "Có bản mới thì hiện thông báo ở mọi trang.",
        ],
      },
    ],
  },
];

export const releaseById = (id: string): Release | undefined => RELEASES.find((r) => r.id === id);

export const sectionsFor = (release: Release, user: SessionUser): ReleaseSection[] =>
  release.sections.filter((s) => !s.visibleTo || s.visibleTo(user));
