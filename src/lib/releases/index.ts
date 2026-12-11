import { can, canManageAnyBank } from "@/lib/permissions";
import { qaFor } from "@/lib/qa";
import type { SessionUser } from "@/lib/types";
import type { Release, ReleaseSection, ReleaseShot } from "./types";

const shot = (key: string, alt: string, width: number, height: number): ReleaseShot => ({
  key,
  alt,
  width,
  height,
  markers: [],
});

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
        items: [],
        steps: [
          {
            text: "Mỗi ngân hàng tặng tiền vào tài khoản của học sinh, từ 10.000 tới 50.000 đồng theo mã giới thiệu.",
            shot: shot(
              "releases/2026-12-11/1d08b215-defb-4ef4-9469-de08cd5a5bf5.webp",
              "Bảng Quà của hồ sơ học sinh: MB Bank, TPBank tặng 30.000 đồng, ShopeePay tặng 80 xu và voucher.",
              606,
              281,
            ),
          },
          {
            text: "Từ ngân hàng Đạt thứ 2, mỗi ngân hàng Đạt tặng 1 năm BH qua một mã voucher.",
            shot: shot(
              "releases/2026-12-11/05dc46d4-e7f2-4949-b1f7-55594013e4b2.webp",
              "Tab Quà tặng: thẻ Bảo hiểm của TPBank và ShopeePay, mỗi thẻ một mã voucher.",
              616,
              273,
            ),
          },
          {
            text: "Học sinh dưới 18 tuổi nhận mã voucher qua SĐT phụ huynh.",
            shot: shot(
              "releases/2026-12-11/862604ed-b98a-4340-a3dc-9c98eaeb0524.webp",
              "Tab Tin nhắn Zalo: mỗi mã voucher một dòng, gửi tới SĐT phụ huynh.",
              676,
              371,
            ),
          },
        ],
      },
      {
        title: "Web học sinh",
        items: ["Thêm web vào Màn hình chính của iPhone thì có logo."],
        steps: [
          {
            text: "Bước Thông tin có ô Ngày sinh. Học sinh dưới 18 tuổi khai thêm SĐT phụ huynh.",
            shot: shot(
              "releases/2026-12-11/1b7b0874-e4cd-4900-bc49-95ea7f1131bd.webp",
              "Web học sinh, bước Thông tin: ô Ngày sinh, SĐT, SĐT phụ huynh.",
              390,
              230,
            ),
          },
          {
            text: "Bước Thông tin bỏ danh sách Ngân hàng đã có tài khoản.",
            shot: shot(
              "releases/2026-12-11/26114fd2-2049-4de3-8319-ee83c0794264.webp",
              "Web học sinh, bước Thông tin không còn danh sách Ngân hàng đã có tài khoản.",
              390,
              844,
            ),
          },
          {
            text: "Bước Thông tin: ô Lớp không bắt buộc.",
            shot: shot(
              "releases/2026-12-11/e4f0375c-3260-470b-8789-fcb190747d58.webp",
              "Web học sinh, bước Thông tin: ô Lớp (không bắt buộc) dưới ô Họ và tên.",
              390,
              236,
            ),
          },
          {
            text: "Ngân hàng đủ ảnh thì tự sang Chờ kiểm tra, bỏ nút Gửi kiểm tra. Hộp chúc mừng ghi quà đã có và quà của ngân hàng tiếp theo.",
            shot: shot(
              "releases/2026-12-11/503a1acc-0707-4610-adcc-d63387eeb8e6.webp",
              "Web học sinh: hộp chúc mừng khi xong MB Bank, xong TPBank và xong cả 3 ngân hàng.",
              1106,
              605,
            ),
          },
          {
            text: "Ngân hàng Chờ kiểm tra có nút Đổi ảnh.",
            shot: shot(
              "releases/2026-12-11/ce9c56f9-ddc8-47e8-9fca-e168db10bb2b.webp",
              "Web học sinh: MB Bank Chờ kiểm tra có nút Đổi ảnh, bấm thì hộp Ảnh MB Bank mở ra.",
              796,
              544,
            ),
          },
          {
            text: "Mỗi ngân hàng đã gửi kiểm tra có dòng quà của ngân hàng, cả ở màn Mở tài khoản.",
            shot: shot(
              "releases/2026-12-11/55de1578-7fa2-431b-b292-94b9497a8a99.webp",
              "Web học sinh: dòng quà của ngân hàng ở màn Mở tài khoản và màn Kết quả.",
              796,
              545,
            ),
          },
          {
            text: "Mỗi mã voucher một thẻ Bảo hiểm PVI 1 năm, ghi ngân hàng cấp mã.",
            shot: shot(
              "releases/2026-12-11/fcb5a39d-687c-4656-a74f-0e2843bf9ae5.webp",
              "Web học sinh: thẻ Bảo hiểm PVI 1 năm của TPBank và ShopeePay.",
              390,
              302,
            ),
          },
          {
            text: "Học sinh đồng ý lại khi điều khoản đổi.",
            shot: shot(
              "releases/2026-12-11/b96c8c35-a06f-4703-9dd5-6d89d07c88dc.webp",
              "Web học sinh: hộp Điều khoản xử lý dữ liệu cá nhân có nút Đồng ý.",
              390,
              844,
            ),
          },
        ],
        visibleTo: (u) => can(u, "customers"),
      },
      {
        title: "Hồ sơ học sinh",
        items: ["Bỏ dòng Đã có TK và trạng thái Không có ngân hàng."],
        steps: [
          {
            text: "Hồ sơ có Ngày sinh, SĐT của học sinh và SĐT phụ huynh khi dưới 18 tuổi.",
            shot: shot(
              "releases/2026-12-11/78936643-0515-4f77-90a9-cee181fd18bd.webp",
              "Tab Thông tin và hộp Sửa thông tin: Ngày sinh, SĐT, SĐT phụ huynh.",
              736,
              769,
            ),
          },
          {
            text: "Hộp Sửa thông tin: ô Lớp không bắt buộc.",
            shot: shot(
              "releases/2026-12-11/53aeb25e-d57f-40a4-9906-151064405a48.webp",
              "Hộp Sửa thông tin: ô Lớp (không bắt buộc) để trống.",
              560,
              345,
            ),
          },
          {
            text: "Ô tìm ở Hồ sơ học sinh, Ngân hàng, Mã voucher khớp cả SĐT phụ huynh.",
            shot: shot(
              "releases/2026-12-11/9ca315c3-8fe7-4b96-8de3-9531099a4283.webp",
              "Hồ sơ học sinh: tìm SĐT phụ huynh 0903887766 ra hồ sơ Ngô Khánh Linh.",
              781,
              300,
            ),
          },
          {
            text: "Tab Quà tặng: bảng Quà có cột Trạng thái của ngân hàng và nút Xác nhận đã chuyển.",
            shot: shot(
              "releases/2026-12-11/08168803-b700-4bc7-b816-07eca6172899.webp",
              "Bảng Quà: cột Trạng thái của ngân hàng, nút Xác nhận đã chuyển ở dòng Đạt.",
              986,
              554,
            ),
          },
          {
            text: "Tab Quà tặng: mỗi mã voucher một thẻ Bảo hiểm.",
            shot: shot(
              "releases/2026-12-11/05dc46d4-e7f2-4949-b1f7-55594013e4b2.webp",
              "Tab Quà tặng: thẻ Bảo hiểm của TPBank và ShopeePay, mỗi thẻ một mã voucher.",
              616,
              273,
            ),
          },
          {
            text: "Tab Tin nhắn Zalo: mỗi mã voucher một dòng.",
            shot: shot(
              "releases/2026-12-11/862604ed-b98a-4340-a3dc-9c98eaeb0524.webp",
              "Tab Tin nhắn Zalo: mỗi mã voucher một dòng, gửi tới SĐT phụ huynh.",
              676,
              371,
            ),
          },
          {
            text: "Hồ sơ đã có mã voucher thì không xoá được ngân hàng Đạt.",
            shot: shot(
              "releases/2026-12-11/23527299-eb79-43bb-bd9a-2c9293d7297c.webp",
              "Tab Ngân hàng: TPBank Đạt không có icon Xoá, ShopeePay Chờ kiểm tra có icon Xoá.",
              874,
              88,
            ),
          },
          {
            text: "Tab Ngân hàng: ảnh học sinh đổi khi Chờ kiểm tra ghi giờ đổi.",
            shot: shot(
              "releases/2026-12-11/8ee07809-6a88-4d6d-a49e-c25b6db3c7ef.webp",
              "Thẻ MB Bank Chờ kiểm tra: dưới ảnh ghi Học sinh đổi ảnh lúc 11/12/2026 09:57.",
              1094,
              328,
            ),
          },
          {
            text: "Excel thêm cột Ngày sinh, SĐT. Cột Số tiền cần CK đổi tên thành Số tiền quà.",
            shot: shot(
              "releases/2026-12-11/608f7e4e-7347-4211-8e3f-2df0b9727a7b.webp",
              "Hộp Xuất Excel của Hồ sơ học sinh: cột Ngày sinh, SĐT, SĐT phụ huynh, Số tiền quà.",
              560,
              490,
            ),
          },
        ],
        visibleTo: (u) => can(u, "customers"),
      },
      {
        title: "Ngân hàng ở Nghiệp vụ",
        items: [],
        steps: [
          {
            text: "Thêm bộ lọc và cột Chuyển quà, có nút Xác nhận đã chuyển.",
            shot: shot(
              "releases/2026-12-11/a57dff40-77be-42cf-91d2-a47585456454.webp",
              "Trang Ngân hàng: cột Chuyển quà và mục Chuyển quà trong Bộ lọc.",
              736,
              542,
            ),
          },
        ],
        visibleTo: (u) => can(u, "customers"),
      },
      {
        title: "Mã voucher",
        items: [],
        steps: [
          {
            text: "Thêm cột Ngân hàng cấp mã, cả trong file Excel.",
            shot: shot(
              "releases/2026-12-11/f7643304-3aaa-4b05-bfa3-57f016d287a7.webp",
              "Trang Mã voucher: cột Ngân hàng.",
              666,
              282,
            ),
          },
          {
            text: "Hộp Tặng bảo hiểm: ô Lớp không bắt buộc.",
            shot: shot(
              "releases/2026-12-11/98788358-8546-4f4d-a534-74a0321f7ed2.webp",
              "Hộp Tặng bảo hiểm, loại Bảo hiểm tai nạn học sinh 1 năm: ô Lớp (không bắt buộc).",
              560,
              421,
            ),
          },
        ],
        visibleTo: (u) => can(u, "vouchers"),
      },
      {
        title: "Mã giới thiệu",
        items: [],
        steps: [
          {
            text: "Thêm ô Số tiền quà.",
            shot: shot(
              "releases/2026-12-11/982dda64-af53-40b8-a1f9-c2e96a54a46a.webp",
              "Hộp Thêm mã giới thiệu: ô Số tiền quà.",
              560,
              70,
            ),
          },
          {
            text: "Ảnh QR bắt buộc.",
            shot: shot(
              "releases/2026-12-11/f98eeca6-1a2d-47ba-b65c-b169084e58fb.webp",
              "Hộp Thêm mã giới thiệu: chưa chọn ảnh QR thì báo Chưa chọn ảnh QR.",
              560,
              128,
            ),
          },
          {
            text: "Người chuyển quà chỉ còn Ngân hàng tự chuyển.",
            shot: shot(
              "releases/2026-12-11/dbc5cfe4-2e20-44f7-abde-be7d1ade7ae3.webp",
              "Hộp Thêm mã giới thiệu: Người chuyển quà là Ngân hàng tự chuyển.",
              560,
              71,
            ),
          },
        ],
        visibleTo: canManageAnyBank,
      },
      {
        title: "Ngân hàng ở Cấu hình dữ liệu",
        items: [],
        steps: [
          {
            text: "Thêm ô Tên gọn.",
            shot: shot(
              "releases/2026-12-11/3d662447-8882-4fc6-9611-ef6aefa1669a.webp",
              "Hộp Sửa ngân hàng: ô Tên gọn.",
              560,
              280,
            ),
          },
        ],
        visibleTo: canManageAnyBank,
      },
      {
        title: "Hỏi đáp",
        items: [],
        steps: [
          {
            text: "Cập nhật 2 câu: đánh dấu ngân hàng đã chuyển quà, số tiền quà của mã giới thiệu.",
            shot: shot(
              "releases/2026-12-11/23f11df8-33ad-464a-99e6-0baecc0f24d4.webp",
              "Trang Hỏi đáp: 2 câu đã cập nhật.",
              455,
              431,
            ),
          },
        ],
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
