import { can, canManageAnyBank } from "@/lib/permissions";
import { qaFor } from "@/lib/qa";
import type { SessionUser } from "@/lib/types";
import type { Release, ReleaseSection } from "./types";

// Bản mới nhất đứng đầu: db:announce-release gửi phần tử đầu. Cách viết ở AGENTS.md, mục Viết release note.
export const RELEASES: Release[] = [
  {
    id: "2026-12-11",
    version: "1.2.0",
    title: "Cập nhật ngày 11/12/2026",
    summary: "Mỗi ngân hàng tặng tiền theo mã giới thiệu, từ ngân hàng Đạt thứ 2 tặng 1 năm BH.",
    sections: [
      {
        title: "Thể lệ",
        items: [
          "Mỗi ngân hàng tặng tiền vào tài khoản của học sinh, từ 10.000 tới 50.000 đồng theo mã giới thiệu.",
          "Từ ngân hàng Đạt thứ 2, mỗi ngân hàng Đạt tặng 1 năm BH qua một mã voucher.",
          "Học sinh dưới 18 tuổi nhận mã voucher qua SĐT phụ huynh.",
        ],
      },
      {
        title: "Web học sinh",
        items: [
          "Bước Thông tin có ô Ngày sinh. Học sinh dưới 18 tuổi khai thêm SĐT phụ huynh.",
          "Bước Thông tin bỏ danh sách Ngân hàng đã có tài khoản.",
          "Mỗi ngân hàng đã gửi kiểm tra có dòng quà của ngân hàng, cả ở màn Mở tài khoản.",
          "Mỗi mã voucher một thẻ Bảo hiểm PVI 1 năm, ghi ngân hàng cấp mã.",
          "Học sinh đồng ý lại khi điều khoản đổi.",
          "Thêm web vào Màn hình chính của iPhone thì có logo.",
        ],
        visibleTo: (u) => can(u, "customers"),
      },
      {
        title: "Hồ sơ học sinh",
        items: [
          "Hồ sơ có Ngày sinh, SĐT của học sinh và SĐT phụ huynh khi dưới 18 tuổi.",
          "Ô tìm ở Hồ sơ học sinh, Ngân hàng, Mã voucher khớp cả SĐT phụ huynh.",
          "Tab Quà tặng: bảng Quà có cột Trạng thái của ngân hàng và nút Xác nhận đã chuyển.",
          "Tab Quà tặng: mỗi mã voucher một thẻ Bảo hiểm.",
          "Tab Tin nhắn Zalo: mỗi mã voucher một dòng.",
          "Hồ sơ đã có mã voucher thì không xoá được ngân hàng Đạt.",
          "Excel thêm cột Ngày sinh, SĐT. Cột Số tiền cần CK đổi tên thành Số tiền quà.",
          "Bỏ dòng Đã có TK và trạng thái Không có ngân hàng.",
        ],
        visibleTo: (u) => can(u, "customers"),
      },
      {
        title: "Ngân hàng ở Nghiệp vụ",
        items: ["Thêm bộ lọc và cột Chuyển quà, có nút Xác nhận đã chuyển."],
        visibleTo: (u) => can(u, "customers"),
      },
      {
        title: "Mã voucher",
        items: ["Thêm cột Ngân hàng cấp mã, cả trong file Excel."],
        visibleTo: (u) => can(u, "vouchers"),
      },
      {
        title: "Mã giới thiệu",
        items: [
          "Thêm ô Số tiền quà.",
          "Ảnh QR bắt buộc.",
          "Người chuyển quà chỉ còn Ngân hàng tự chuyển.",
        ],
        visibleTo: canManageAnyBank,
      },
      {
        title: "Ngân hàng ở Cấu hình dữ liệu",
        items: ["Thêm ô Tên gọn."],
        visibleTo: canManageAnyBank,
      },
      {
        title: "Hỏi đáp",
        items: ["Cập nhật 2 câu: đánh dấu ngân hàng đã chuyển quà, số tiền quà của mã giới thiệu."],
        visibleTo: (u) => qaFor(u).length > 0,
      },
    ],
  },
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
