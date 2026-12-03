import { can } from "@/lib/permissions";
import type { SessionUser } from "@/lib/types";
import type { Release, ReleaseSection } from "./types";

// Bản mới nhất đứng đầu: db:announce-release gửi phần tử đầu. Cách viết ở AGENTS.md, mục Viết release note.
export const RELEASES: Release[] = [
  {
    id: "2026-12-04",
    version: "1.1.0",
    title: "Cập nhật ngày 04/12/2026",
    summary: "Học sinh tự lấy bảo hiểm bằng mã voucher nhận qua Zalo, hồ sơ học sinh chia tab.",
    sections: [
      {
        title: "Bảo hiểm",
        items: [
          "Học sinh tự lấy bảo hiểm ở web học sinh bằng mã voucher nhận qua Zalo. Đơn ghi người tạo là Học sinh.",
          "Đơn đã huỷ có nút Cấp lại.",
          "Hoàn thành đơn làm tay: dán ảnh giấy chứng nhận bằng nút Dán ảnh hoặc Ctrl + V.",
          "Tài khoản có quyền Sửa trạng thái đơn bảo hiểm đặt được trạng thái đơn bằng tay.",
          "Sửa đơn không đổi thông tin trong hồ sơ học sinh.",
        ],
        visibleTo: (u) => can(u, "insurance"),
      },
      {
        title: "Hồ sơ học sinh",
        items: [
          "Trang chi tiết chia 4 tab: Thông tin, Ngân hàng, Quà tặng, Tin nhắn Zalo.",
          "Bỏ nhãn Mới ở bộ lọc và file Excel.",
        ],
        visibleTo: (u) => can(u, "customers"),
      },
      {
        title: "Tặng bảo hiểm",
        items: ["Nút Tặng bảo hiểm nằm ở tab Quà tặng của hồ sơ.", "Ô Địa chỉ gợi ý Xã, Tỉnh."],
        visibleTo: (u) => can(u, "customers") && (can(u, "insurance") || can(u, "vouchers")),
      },
      {
        title: "Tin Zalo",
        items: ["Trang hiện mọi trạng thái.", "Tin Đang gửi có nút Xoá."],
        visibleTo: (u) => can(u, "customers"),
      },
      {
        title: "Mã voucher",
        items: ["Cập nhật lại giao diện."],
        visibleTo: (u) => can(u, "vouchers"),
      },
      {
        title: "Cài đặt",
        items: ["Bỏ khối Tin nhắn xác nhận mua."],
        visibleTo: (u) => can(u, "system"),
      },
      {
        title: "Trang danh sách",
        items: ["Ô tìm tự tìm khi gõ."],
      },
    ],
  },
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
