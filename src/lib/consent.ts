import { BRAND_NAME } from "./brand";

// Đổi câu chữ ở CONSENT_SECTIONS thì đổi số này: hồ sơ lưu số phiên bản để biết học sinh đã đồng ý nội dung nào, khác bản này thì web hỏi lại.
// Riêng lần thêm CCCD ngày 2026-12-17 giữ số cũ: production chỉ có hồ sơ thử, chủ dự án chốt không hỏi lại.
export const CONSENT_VERSION = "2026-12-16";

export const CONSENT_TITLE = "Điều khoản xử lý dữ liệu cá nhân";

export const CONSENT_SECTIONS: { title: string; lines: string[] }[] = [
  {
    title: "Đơn vị thu thập dữ liệu",
    lines: [
      `Công ty TNHH Minh Group ST (gọi tắt là ${BRAND_NAME}) là bên kiểm soát và xử lý dữ liệu.`,
      "Địa chỉ: Số 240, ấp Long Thành, Xã Tân Long, Thành phố Cần Thơ, Việt Nam.",
    ],
  },
  {
    title: "Dữ liệu thu thập",
    lines: [
      "Họ tên, ngày sinh, đơn vị (ấp hoặc lớp), trường, số điện thoại (SĐT) của học sinh.",
      "SĐT của phụ huynh khi học sinh dưới 18 tuổi.",
      "Bảo hiểm xe máy: họ tên, SĐT, địa chỉ của chủ xe, biển số, loại xe, số khung, số máy.",
      "Bảo hiểm tai nạn hộ sử dụng điện: họ tên, ngày sinh, SĐT, địa chỉ của chủ hộ, số thành viên trong hộ.",
      "Bảo hiểm tai nạn học sinh: họ tên, ngày sinh, giới tính, số căn cước công dân (CCCD), đơn vị (ấp hoặc lớp), trường của học sinh; họ tên phụ huynh khi học sinh dưới 18 tuổi.",
      "Ảnh chụp màn hình app ngân hàng, trong ảnh có họ tên và số tài khoản.",
      "Số tài khoản là dữ liệu cá nhân nhạy cảm.",
    ],
  },
  {
    title: "Mục đích",
    lines: [
      "Kiểm tra học sinh đã mở tài khoản ngân hàng bằng mã giới thiệu, để xét quà và voucher.",
      "Gửi mã voucher bảo hiểm qua Zalo tới SĐT của phụ huynh, hoặc SĐT của học sinh đủ 18 tuổi.",
      "Mua bảo hiểm PVI khi học sinh nhận bảo hiểm bằng mã voucher.",
      "Hỗ trợ học sinh, chống hồ sơ trùng.",
      `${BRAND_NAME} không dùng dữ liệu cho mục đích khác. Có mục đích mới, ${BRAND_NAME} hỏi đồng ý lại.`,
    ],
  },
  {
    title: "Bên nhận dữ liệu",
    lines: [
      "Zalo nhận SĐT nhận tin, họ tên, đơn vị (ấp hoặc lớp) của học sinh, ngày nộp hồ sơ, mã voucher, ngày cấp và hạn dùng của mã.",
      "PVI nhận thông tin khai khi nhận bảo hiểm.",
      "Cơ quan nhà nước nhận dữ liệu khi luật yêu cầu.",
      `${BRAND_NAME} không bán dữ liệu.`,
    ],
  },
  {
    title: "Thời gian lưu",
    lines: [
      `Ảnh chụp màn hình app ngân hàng: ${BRAND_NAME} tự xoá sau 60 ngày kể từ ngày gửi ảnh.`,
      `Dữ liệu còn lại: ${BRAND_NAME} lưu tới khi học sinh hoặc phụ huynh yêu cầu xoá.`,
      `Dữ liệu nào chưa xoá được, ${BRAND_NAME} báo lý do.`,
    ],
  },
  {
    title: "Quyền của học sinh và phụ huynh",
    lines: [
      "Học sinh, phụ huynh có quyền với dữ liệu của chính mình: được biết, đồng ý hoặc không đồng ý, xem, sửa, yêu cầu cung cấp, yêu cầu xoá.",
      "Rút lại đồng ý, yêu cầu hạn chế xử lý, phản đối xử lý, yêu cầu bảo vệ dữ liệu.",
      "Khiếu nại, tố cáo, khởi kiện, yêu cầu bồi thường thiệt hại.",
      "Rút lại đồng ý không áp dụng cho việc đã làm trước lúc yêu cầu.",
      "Sau khi rút lại, học sinh có thể không nhận được quà, voucher, bảo hiểm.",
      `${BRAND_NAME} trả lời trong 2 ngày làm việc.`,
      "Xem, sửa, cung cấp dữ liệu: xong trong 10 ngày.",
      "Rút lại đồng ý, hạn chế, phản đối xử lý: xong trong 15 ngày.",
      "Xoá dữ liệu: xong trong 20 ngày.",
      "Khi Zalo hoặc PVI phải cùng làm, ba hạn trên lần lượt là 15, 20, 30 ngày.",
    ],
  },
  {
    title: "Liên hệ",
    lines: [
      `Gửi yêu cầu qua Zalo của ${BRAND_NAME} trên trang này.`,
      "Người gửi ghi họ tên, SĐT đã khai và việc cần làm.",
    ],
  },
  {
    title: "Cam kết của học sinh",
    lines: [
      "Học sinh đủ 16 tuổi.",
      "Học sinh khai đúng và đủ các ô bắt buộc.",
      "Học sinh tự bảo vệ dữ liệu của mình và tôn trọng dữ liệu của người khác.",
    ],
  },
];
