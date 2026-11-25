# Câu hỏi của flow voucher bảo hiểm qua Zalo OA

Ngày lập: 2026-11-25. Việc #40 trên bảng việc.

File này gom mọi câu chủ dự án trả lời sau. Mỗi câu ghi code đang làm gì và đề xuất của Claude. Chủ dự án điền vào dòng Trả lời.

## 1. Mười câu của bản vẽ

### Câu 1. Phí của từng sản phẩm bao nhiêu?

- Chủ dự án chốt ngày 2026-11-25: không có gói. Chỉ có ba sản phẩm 1 năm: xe máy, hộ sử dụng điện, học sinh.
- Code đang ghi: xe máy 100.000 đồng; hộ sử dụng điện 100.000 đồng, số tiền bảo hiểm 40.000.000 đồng; học sinh 0 đồng.
- mgst-app bán hộ sử dụng điện ở hai mức: 100.000 đồng và 200.000 đồng. Code giữ mức 100.000 đồng.
- Phí 0 đồng của sản phẩm học sinh là chỗ trống, chưa có số thật.
- Phí nằm ở `PRODUCT_PRICE` trong `src/lib/insurance.ts`.
- Trả lời:

### Câu 2. Học sinh nhắn tin có tính là xác nhận mua không, hay chỉ phụ huynh?

- Code ghi tên Zalo người nhắn, không phân biệt học sinh hay phụ huynh.
- Đề xuất: nhận tin của cả hai.
- Trả lời:

### Câu 3. Tin nhắn chỉ có mã, hay có thêm câu xác nhận mua?

- Code đang dùng câu "Tôi xác nhận mua bảo hiểm PVI. Mã voucher: {MA_VOUCHER}". Quản trị sửa được câu này ở trang Cài đặt.
- Đề xuất: có thêm câu xác nhận mua. Tin chỉ có mã không ghi rõ ý định mua.
- Trả lời:

### Câu 4. "Tặng" nghĩa là Minh Group trả toàn bộ phí cho PVI?

- Code lưu phí của sản phẩm vào đơn, không thu tiền của phụ huynh.
- Đề xuất: Minh Group trả toàn bộ phí.
- Trả lời:

### Câu 5. Công ty có Zalo OA đã xác thực và mẫu tin ZBS chưa? Ai trực chat của OA?

- Mẫu tin phải có đúng 4 tham số: `student_name`, `class_name`, `school_name`, `voucher_code`.
- Thiếu OA hoặc mẫu tin thì app không gửi được mã tới Zalo phụ huynh. Tin nằm chờ ở trạng thái Đang gửi.
- Đề xuất: người có quyền Quản lý voucher trực chat. Cách nối OA nằm ở `docs/zalo-oa.md`.
- Trả lời:

### Câu 6. PVI có nhận học sinh đứng tên đơn không?

Công ty phải hỏi PVI ba ý:

- Học sinh dưới 18 tuổi đứng tên đơn xe máy và đơn điện. Worker ghi tên học sinh ở cả hai loại.
- Xe đứng tên phụ huynh. Worker ghi tên học sinh vào ô chủ xe.
- Học sinh ghi là Chủ hộ ở đơn tai nạn hộ sử dụng điện. Worker làm theo mgst-app.

Trả lời:

### Câu 7. Mã đối tác (CpId), khoá API và hòm thư nhận giấy chứng nhận dùng chung với mgst-app hay PVI cấp riêng?

- Code đọc các giá trị này từ `.env.local`, nên dùng chung hay riêng đều chạy được.
- Đề xuất: xin PVI cấp riêng. Dùng chung thì đơn của mgi-bank lẫn vào đối chiếu đơn của mgst-app.
- Trả lời:

### Câu 8. Đơn xe máy có theo mốc bắt đầu từ 2027-01-01 của mgst-app không?

- mgst-app đặt mốc này vì đã đủ chỉ tiêu.
- Code không theo. Nhân viên chọn được ngày bắt đầu từ ngày tạo đơn.
- Trả lời:

### Câu 9. Nhân viên có được sửa ô Trường ở đơn tai nạn học sinh không?

- Code khoá ô Trường. Trường quyết định mã giới thiệu của hồ sơ, và app không có màn nào đổi trường của hồ sơ.
- Đề xuất: không sửa.
- Trả lời:

### Câu 10. Hồ sơ đã đồng ý điều khoản bản cũ có phải đồng ý lại không?

- Bản điều khoản mới thêm Zalo, PVI và các thông tin của bảo hiểm.
- Code không hỏi lại hồ sơ cũ.
- Đề xuất: hỏi người phụ trách pháp lý trước khi chạy thật.
- Trả lời:

## 2. Hai câu Claude thêm khi review

### Câu 11. Mã cấp trước ngày lên production có gửi Zalo không?

- Mã cũ không có tin Zalo. Nhân viên phải mở từng hồ sơ rồi bấm Gửi mã qua Zalo.
- Nếu phải gửi hết, Claude viết một script tạo tin cho mọi mã cũ.
- Trả lời:

### Câu 12. Có báo người vận hành khi đơn bảo hiểm chờ lâu không?

- mgst-app báo khi đơn chờ PVI quá lâu hoặc khi đơn chuyển sang làm tay.
- mgi-bank chỉ hiện số đơn Chờ làm tay ở mục Bảo hiểm trên sidebar.
- Trả lời:

## 3. Việc phải làm trước khi chạy thật

| Việc | Người làm |
|---|---|
| Đăng ký IP máy chủ `79.108.219.111` với PVI nếu dùng mã đối tác riêng | Công ty |
| Gửi thử một tin qua OA thật rồi đối chiếu `docs/zalo-oa.md` với tài liệu chính thức của Zalo | Người nối OA |
| Tạo thử một đơn ở môi trường test của PVI | Người vận hành |
| Gỡ container `mgi-bank-sms` nếu máy chủ đang có | Người vận hành |
| Quản trị điền Mã mẫu tin ZBS, Link Zalo OA ở trang Cài đặt | Quản trị |
