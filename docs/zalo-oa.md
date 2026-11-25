# Zalo OA: gửi mã voucher

Ngày lập: 2026-11-25.

Worker Zalo (`scripts/zalo-worker.ts`) gửi mã voucher tới Zalo của phụ huynh bằng tin mẫu ZBS (tên cũ ZNS). App không gửi SMS.

Cảnh báo: chưa ai gửi thử bằng OA thật. Địa chỉ API, tên trường và mã lỗi lấy từ SDK công khai `@warriorteam/redai-zalo-sdk` 1.39.2 và tài liệu của bên thứ ba. Trước khi chạy thật, người nối OA phải đối chiếu lại với tài liệu chính thức của Zalo.

## 1. Việc phải làm ở Zalo

1. Xác thực Zalo OA của công ty. OA chưa xác thực không gửi được tin mẫu.
2. Tạo ứng dụng ở Zalo for Developers, nối ứng dụng với OA.
3. Gửi duyệt một mẫu tin ZBS có đúng bốn tham số:

| Tham số | Nội dung |
|---|---|
| `student_name` | Họ tên học sinh |
| `class_name` | Lớp |
| `school_name` | Tên trường |
| `voucher_code` | Mã voucher |

Tên tham số khác bốn tên trên thì Zalo từ chối mọi tin. Tên nằm ở `templateData` trong `src/server/zalo/send.ts`.
Mẫu tin đặt độ dài tối đa cho từng tham số. Ở app, họ tên dài tối đa 100 ký tự, lớp tối đa 20 ký tự, tên trường không có giới hạn. Người đăng ký mẫu phải xin mức đủ cho tên trường dài nhất đang có. Zalo trả -1121 thì tin vào trang Tin Zalo lỗi.

## 2. Việc phải làm ở app

1. Thêm `ZALO_APP_ID` và `ZALO_APP_SECRET` vào `.env.local`.
2. Nạp token: `bun run zalo:token`, dán refresh token lấy ở trang quản lý ứng dụng Zalo. Script đọc từ bàn phím để token không nằm trong lịch sử lệnh.
3. Vào Cài đặt, điền Mã mẫu tin ZBS, Link Zalo OA và Mẫu tin nhắn xác nhận.
4. Chạy worker: `bun run zalo:worker`, hoặc `deploy/worker-zalo.sh` trên máy chủ.

Thiếu bước 1, 2 hoặc mã mẫu thì worker vẫn chạy, ghi lý do vào log và để tin nằm chờ. Thiếu Link Zalo OA thì web học sinh hiện mã nhưng không hiện hướng dẫn nhắn tin.

Cảnh báo: bản sao database giữ cả token. Hai máy dùng chung một refresh token thì máy làm mới sau bị Zalo từ chối, vì refresh token dùng một lần. Máy local và bản test không được nạp token của OA thật.

## 3. Luật gửi

- Worker chỉ gửi từ 06:00 tới trước 22:00 giờ Việt Nam.
- Nhân viên đánh dấu Đạt lần đầu thì app cấp mã và tạo một tin Đang chờ.
- Lỗi riêng của một người nhận, ví dụ SĐT không có Zalo: tin sang Lỗi ngay, không thử lại, không gửi SMS thay.
- Lỗi tạm thời, gồm mất mạng: worker dừng vòng, 30 giây sau thử lại. Mỗi tin thử tối đa 3 lần, rồi sang Lỗi.
- Lỗi của OA, mẫu tin hoặc hạn mức: worker dừng vòng, không trừ lượt thử của tin nào, 30 giây sau thử lại.
- Tin vừa thử không được thì xuống cuối hàng, các tin sau được gửi trước.
- Nhân viên sửa SĐT rồi bấm Gửi lại ở trang Tin Zalo lỗi. Gửi lại đặt số lần thử về 0.

Mạng đứt sau khi Zalo đã nhận tin thì worker không biết và gửi lại một lần. Phụ huynh có thể nhận hai tin cùng nội dung.

## 4. Việc chưa làm

- Webhook nhận tin phụ huynh nhắn tới OA. Nhân viên đọc tin ở trang quản lý OA rồi bấm Xác nhận mua ở trang Mã voucher.
- Khung giờ gửi theo loại tin: Zalo có thể đặt khung hẹp hơn cho mẫu tin thuộc loại quảng cáo. Xem `docs/2026-11-13-quy-dinh-gui-sms-va-zalo.md`.
