# Zalo OA: gửi mã voucher

Ngày lập: 2026-11-25.

Worker Zalo (`scripts/zalo-worker.ts`) gửi mã voucher tới Zalo của phụ huynh bằng tin mẫu ZBS (tên cũ ZNS). App không gửi SMS.

Cảnh báo: chưa ai gửi thử bằng OA thật. Địa chỉ API, tên trường và mã lỗi lấy từ SDK công khai `@warriorteam/redai-zalo-sdk` 1.39.2 và tài liệu của bên thứ ba. Trước khi chạy thật, người nối OA phải đối chiếu lại với tài liệu chính thức của Zalo.

## 1. Việc phải làm ở Zalo

1. Xác thực Zalo OA của công ty. OA chưa xác thực không gửi được tin mẫu.
2. Tạo ứng dụng ở Zalo for Developers, nối ứng dụng với OA.
3. Gửi duyệt một mẫu tin ZBS có đúng sáu tham số. Zalo duyệt mẫu 674969 ngày 2026-12-02:

| Tham số | Nội dung | Giới hạn của mẫu 674969 |
|---|---|---|
| `student_name` | Họ tên học sinh | 30 ký tự |
| `class_name` | Lớp | 30 ký tự |
| `join_date` | Ngày học sinh nộp hồ sơ lần đầu | Ngày dạng dd/mm/yyyy |
| `voucher_code` | Mã voucher | 30 ký tự |
| `start_date` | Ngày app cấp mã voucher | Ngày dạng dd/mm/yyyy |
| `end_date` | Ngày cấp mã cộng ô Hạn dùng voucher ở trang Cài đặt, mặc định 1 năm | Ngày dạng dd/mm/yyyy |

Tên tham số khác sáu tên trên thì Zalo từ chối mọi tin. Tên nằm ở `templateData` trong `src/server/zalo/send.ts`.
Ô Đơn vị trống thì app gửi `class_name` là `Không có`. Zalo trả -1122 khi tham số là chuỗi rỗng (lỗi 2026-12-21).
Ngày tính theo giờ Việt Nam. Ở app, họ tên dài tối đa 100 ký tự, lớp tối đa 20 ký tự. Họ tên dài hơn 30 ký tự thì app cắt ở chỗ hết từ trước khi gửi.
Mã voucher cấp từ 2026-12-03 dài tối đa 30 ký tự: mã dài hơn thì app cắt bớt phần lớp. Mã cấp trước ngày đó có thể dài hơn 30 ký tự. Zalo trả -1121 cho các mã đó, tin vào trang Tin Zalo lỗi.

## 2. Việc phải làm ở app

1. Thêm `ZALO_APP_ID` và `ZALO_APP_SECRET` vào `.env.local`.
2. Nạp token: `bun run zalo:token`, dán refresh token lấy ở trang quản lý ứng dụng Zalo. Script đọc từ bàn phím để token không nằm trong lịch sử lệnh.
3. Vào Cài đặt, điền Mã mẫu tin ZBS, Hạn dùng voucher, Link Zalo OA và Mẫu tin nhắn xác nhận.
4. Chạy worker: `bun run zalo:worker`, hoặc `deploy/worker-zalo.sh` trên máy chủ.

Thiếu bước 1, 2 hoặc mã mẫu thì worker vẫn chạy và để tin nằm chờ. Worker ghi lý do vào log và database. Trang Tin Zalo lỗi hiện lý do và giờ bắt đầu dừng. Thiếu Link Zalo OA thì web học sinh hiện mã nhưng không hiện hướng dẫn nhắn tin.

Cảnh báo: bản sao database giữ cả token. Hai máy dùng chung một refresh token thì máy làm mới sau bị Zalo từ chối, vì refresh token dùng một lần. Máy local và bản test không được nạp token của OA thật.

## 3. Luật gửi

- Worker chỉ gửi từ 06:00 tới trước 22:00 giờ Việt Nam.
- Nhân viên đánh dấu Đạt lần đầu thì app cấp mã và tạo một tin Đang chờ.
- Lỗi riêng của một người nhận, ví dụ SĐT không có Zalo: tin sang Lỗi ngay, không thử lại, không gửi SMS thay.
- Lỗi tạm thời, gồm mất mạng: worker dừng vòng. Lần thử thứ 2 cách lần đầu 2 phút, lần thứ 3 cách lần thứ 2 là 10 phút. Hết 3 lần thì tin sang Lỗi.
- Lỗi của OA, mẫu tin hoặc hạn mức: worker dừng vòng, không trừ lượt thử của tin nào, 30 giây sau thử lại. Trang Tin Zalo lỗi hiện lý do.
- Mã -1471, -1472: người nhận đã nhận đủ số tin Hậu mãi trong tháng hoặc trong ngày. Tin sang Lỗi ngay.
- Trang Tin Zalo lỗi hiện số tin Đang gửi quá 1 giờ. Số này báo ra cả khi worker không chạy.
- Tin vừa thử không được thì xuống cuối hàng, các tin sau được gửi trước.
- Nhân viên sửa SĐT rồi bấm Gửi lại ở trang Tin Zalo lỗi. Gửi lại đặt số lần thử về 0.

Mạng đứt sau khi Zalo đã nhận tin thì worker không biết và gửi lại một lần. Phụ huynh có thể nhận hai tin cùng nội dung.

## 4. Việc chưa làm

- Webhook nhận tin phụ huynh nhắn tới OA. Nhân viên đọc tin ở trang quản lý OA rồi bấm Xác nhận mua ở trang Mã voucher.
- Khung giờ gửi theo loại tin: Zalo có thể đặt khung hẹp hơn cho mẫu tin thuộc loại quảng cáo. Xem `docs/2026-11-13-quy-dinh-gui-sms-va-zalo.md`.

## 5. Phí gửi tin

Zalo tính phí theo loại tin, không theo cách gửi. Giá đọc trên trang Zalo ngày 2026-11-27. Chi tiết ở mục 7 của `docs/2026-11-27-gui-tin-zalo-oa.md`.

| Loại tin | Cách gửi | Phí |
|---|---|---|
| Tin theo mẫu đã duyệt, gửi tới SĐT. Tin voucher của app thuộc loại này | API, hoặc công cụ chiến dịch của ZBS | 400 đ/tin, chưa thuế GTGT |
| Tin chat nội dung tự do, trong 48 giờ kể từ lần cuối người đó tương tác với OA | Chat tay ở trang quản lý OA, hoặc API | Miễn phí, không giới hạn số tin |
| Tin chat nội dung tự do, sau 48 giờ | Chat tay ở trang quản lý OA, hoặc API | Gói Tăng trưởng có sẵn 500 tin mỗi tháng. Hết 500 tin thì 55 đ/tin |
