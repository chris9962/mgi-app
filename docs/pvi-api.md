# API PVI: tạo đơn bảo hiểm

Ngày lập: 2026-11-25.

Worker PVI (`scripts/pvi-worker.ts`) gửi đơn ở trang Bảo hiểm sang API đối tác của PVI, rồi lấy số và ảnh giấy chứng nhận. Code chép từ mgst-app 506ce1e vào `src/server/pvi`. Hai hệ dùng hai bản riêng.

Cảnh báo: `PVI_API_ENV=prod` thì worker tạo hợp đồng thật cho mọi đơn Chờ tạo ngay khi worker chạy.
Cảnh báo: chưa ai gọi API PVI từ mgi-bank. Trước khi chạy thật, phải chạy `bun run pvi:check` trên máy chủ.

## 1. Cấu hình

| Biến | Nghĩa |
|---|---|
| `PVI_API_ENV` | `prod` là hợp đồng thật; để trống hoặc giá trị khác là test |
| `PVI_API_CPID` | Mã đối tác |
| `PVI_API_KEY` | Khoá ký |
| `PVI_API_CERTIFICATE_EMAIL` | Hòm thư nhận giấy chứng nhận, nằm trong chữ ký nên bắt buộc |
| `PVI_API_TIMEOUT_MS` | Hạn một lời gọi, mặc định 30000 |
| `PVI_API_SIGN_UPPERCASE` | `1` thì chữ ký viết hoa |

PVI chặn theo IP. IP của máy chạy worker phải nằm trong danh sách cho phép của PVI.

| Lệnh | Kết quả |
|---|---|
| `bun run pvi:check` | Kiểm cấu hình, kết nối và chữ ký, không tạo đơn |
| `bun run pvi:worker` | Chạy thường trực |
| `bash deploy/worker-pvi.sh` | Dựng image, chạy kiểm, thay container |

## 1b. Proxy gọi bản test từ máy cá nhân

PVI chỉ nhận IP của máy chủ. Máy cá nhân gọi `POST https://admin.mgst.com.vn/api/admin/pvi-test/<API>`, máy chủ chuyển nguyên văn body tới `piastest.pvi.com.vn`.

- Proxy luôn gọi bản test, không đọc `PVI_API_ENV`. CpId và Key của bản test và bản thật là cùng một bộ (đối chiếu 2026-12-16), nên chỉ địa chỉ quyết định đơn là thử hay thật.
- Bản test phải gọi bằng `https`. Tài liệu PVI ghi `http`, nhưng `http` trả `-404` "Khong ton tai du lieu" cho mọi lệnh (đo 2026-12-17).
- API được phép: `TaoDon_TNCN_HSGV`, `TaoDon_XeMay`, `TaoDon_HSDD_CP`, `GetPolicyNumber`, `Get_DanhMuc`.
- Máy gọi gửi token ở header `x-pvi-proxy-token`. Token sai, API lạ hoặc máy chủ chưa đặt token thì proxy trả 404.

| Máy | Biến trong `.env.local` |
|---|---|
| Máy chủ | `PVI_TEST_PROXY_TOKEN` |
| Máy cá nhân | `PVI_API_ENV=test`, `PVI_TEST_PROXY_URL=https://admin.mgst.com.vn/api/admin/pvi-test`, `PVI_TEST_PROXY_TOKEN` giống máy chủ, cùng `PVI_API_CPID`, `PVI_API_KEY`, `PVI_API_CERTIFICATE_EMAIL` |

Kiểm từ máy cá nhân: `bun run pvi:check`. Tắt proxy: xoá `PVI_TEST_PROXY_TOKEN` trên máy chủ rồi dựng lại container app.

## 2. Loại bảo hiểm

| Loại | Cách tạo | Số in trên giấy |
|---|---|---|
| Xe máy | `TaoDon_XeMay` | Số seri |
| Tai nạn hộ sử dụng điện | `TaoDon_HSDD_CP` | Số GCN |
| Tai nạn học sinh | `TaoDon_TNCN_HSGV`, sản phẩm HSSV 24/24 `010301` | Số hợp đồng `PolicyNumber`, đúng số in trên giấy (bản test, 2026-12-17) |

Có ba sản phẩm, đều 1 năm, không có gói. Phí và số tiền bảo hiểm nằm ở `PRODUCT_PRICE` trong `src/lib/insurance.ts`.

Đơn tai nạn học sinh:

- Mã quyền lợi `ma_dkbh` là `030202`, tên trong danh mục PVI là "Phạm vi bảo hiểm B - Bảo hiểm Tai nạn cá nhân" (đổi từ `030308` ngày 2026-12-22). `030308` là mã quy tắc bảo hiểm, PVI tự điền ở cấp đơn. Số tiền bảo hiểm 50.000.000 đồng, phí 100.000 đồng (chủ dự án chốt 2026-12-17). Mã nằm ở `src/server/pvi/orders.ts`.
- `ma_dd` là nhóm đối tượng bảo hiểm, nằm ở object lớn: `0407` Khối trường THPT (Cấp 3), `0408` Khối trường đại học, cao đẳng, TH chuyên nghiệp. Nhân viên chọn nhóm ở form trường, app chép vào đơn lúc tạo hoặc sửa đơn (chủ dự án chốt 2026-12-22, việc #126).
- `NguoiDinhKem` gửi `ma_ctrinh` là `CT01` và `QuyenLoi_DinhKem` một dòng: `ma_dkbh` là `030202`, `mtn` là số tiền bảo hiểm, `phi_bh` là phí. App không gửi `HangMuc_BH`. `quan_he` là `Con` khi dưới 18 tuổi, `Ban than` khi đủ 18 tuổi (chủ dự án chốt 2026-12-22, việc #126).
- `dia_chi` ở object lớn và ở `NguoiDinhKem` là ô Địa chỉ của đơn. Form điền sẵn "Đơn vị, Trường", người nhập sửa được. Bỏ trống Đơn vị thì chỉ có tên trường (chủ dự án chốt 2026-12-23, việc #126).
- Cảnh báo: bản test nhận cả `ma_dk` là `xxxx` (2026-12-17). PVI không báo lỗi khi mã sai.
- Chữ ký là HMAC_SHA256 của ngày bắt đầu, ngày kết thúc, mã giao dịch. Hai loại kia ký MD5.
- Học sinh dưới 18 tuổi thì phụ huynh đứng tên mua. Học sinh đủ 18 tuổi thì tự đứng tên mua.
- App bắt buộc nhập CCCD của học sinh, đủ 12 số. Worker gửi số vào `cmt_hc`, PVI in ở trang 2 của giấy. PVI không bắt buộc trường này.
- Ô CCCD người mua `CMT_HC_NguoiMua_BH` luôn để trống. PVI in ô này ở trang 1, app lưu ảnh trang 1 và cho mọi người có quyền Bảo hiểm xem.
- App chỉ lưu CCCD ở đơn bảo hiểm, không lưu ở hồ sơ học sinh. Nhân viên phải có quyền Xem CCCD mới xem được (chủ dự án chốt 2026-12-17). Nhật ký, Excel, danh sách đơn không có CCCD.
- Gửi trùng mã giao dịch thì PVI trả `-503` "ma giao dich da ton tai". Tài liệu của PVI không ghi mã này. Worker coi `-503` như `-555` của hai loại kia.
- Đo ở bản test 2026-12-17: `GetPolicyNumber` trả số và link giấy sau khi gửi đơn khoảng 3 phút. Trước đó PVI trả `-500` "Khong ton tai requestId".
- File giấy của bản test chỉ tải được từ IP của máy chủ.

Hộp Tặng bảo hiểm chỉ có loại xe 1002 (từ 50 cc trở lên), như mgst-app.

## 3. Trạng thái đơn

| Trạng thái | Nghĩa | Sang trạng thái |
|---|---|---|
| Chờ tạo | Worker chưa gửi | Đang tạo, Chờ làm tay, Huỷ đơn |
| Đang tạo | Worker đang gọi PVI | Đợi GCN, Chờ tạo, Chờ làm tay |
| Đợi GCN | PVI đã nhận, chưa có giấy | Hoàn thành, Huỷ đơn |
| Chờ làm tay | Nhân viên phải làm trên cổng PVI | Đang làm tay, Chờ tạo, Huỷ đơn |
| Đang làm tay | Có người nhận làm | Hoàn thành, Chờ tạo, Huỷ đơn |
| Hoàn thành | Có số và ảnh giấy | Huỷ đơn |
| Huỷ đơn | Mã voucher tạo được đơn khác | không |

- Lỗi mạng: thử tối đa 5 lượt, rồi sang Chờ làm tay. Đơn CÓ THỂ đã có trên PVI, nhân viên phải tra PVI trước khi làm tay.
- PVI từ chối rõ: sang Chờ làm tay ngay.
- PVI trả -555, hoặc -503 với đơn tai nạn học sinh: PVI đã có đơn từ lượt trước, sang Đợi GCN.
- Hỏi giấy chứng nhận 30 giây một lần trong 60 lần đầu, sau đó 5 phút một lần.
- Đơn Đợi GCN không chuyển sang làm tay được: PVI đã có hợp đồng, làm tay nữa là hai hợp đồng.
- Đơn Đang làm tay chỉ người giữ đơn gửi lại PVI được.
- Đơn chờ qua đêm bắt đầu từ ngày gửi. Lượt gửi trước không rõ kết quả thì app giữ ngày cũ, tới khi PVI nhận đơn mới ghi ngày mới.
- Ngày kết thúc không được sau 2079-06-06, PVI từ chối.
- Huỷ đơn ở app không huỷ hợp đồng ở PVI. Nhân viên phải huỷ trên cổng PVI. Worker vẫn lấy số của đơn đã gửi rồi huỷ, để đối soát.

### Công tắc Gửi đơn qua API PVI

Quản trị bật hoặc tắt API cho từng loại ở trang Cài đặt (việc #115, chủ dự án duyệt 2026-12-18). Công tắc lưu ở bảng `settings`, khoá `pvi_route_motorbike`, `pvi_route_electric`, `pvi_route_student`, giá trị `api` hoặc `manual`. Chưa có dòng thì Xe máy và Tai nạn điện gửi API, Tai nạn học sinh làm tay.

- Loại tắt API: đơn mới (nhân viên tạo, học sinh tự lấy, cấp lại) vào thẳng Chờ làm tay. Dòng thời gian ghi "API PVI đang tắt cho …". App báo Đơn cần làm tay.
- Lúc Quản trị tắt API: đơn Chờ tạo của loại đó sang Chờ làm tay. App báo Đơn cần làm tay. Đơn Đang tạo để worker gửi xong. Đơn Đợi GCN vẫn được hỏi giấy.
- Worker đọc công tắc mỗi vòng và chỉ gửi đơn Chờ tạo của loại đang bật API. Đơn Chờ tạo của loại đang tắt thì worker chuyển sang Chờ làm tay và báo. Đơn vào Chờ tạo theo cách này lúc deploy, khi worker trả đơn về để gửi lại sau lỗi, hoặc khi worker dừng lúc đang gửi.
- Loại tắt API: không có nút Gửi lại PVI, máy chủ từ chối gửi lại và từ chối đặt tay về Chờ tạo.
- Bật lại API: đơn Chờ làm tay giữ nguyên. Nhân viên có thể đang lập đơn trên cổng PVI, app tự chuyển thì ra hai hợp đồng.

`insurance_orders.pvi_sent_at` có giá trị nghĩa là PVI đã nhận hoặc có thể đã nhận đơn. Khi đó app khoá sửa. Khi PVI từ chối rõ, dữ liệu đơn sai hoặc cấu hình sai, worker trả giá trị này về như trước lượt gửi đó: lượt trước không rõ kết quả thì đơn vẫn khoá sửa.

Giấy chứng nhận lưu dạng ảnh WebP ở S3, thư mục `certificates/`. App không lưu link của PVI, vì link chứa mã đối tác và chữ ký.

## 4. Câu phải hỏi PVI trước khi chạy thật

1. Học sinh dưới 18 tuổi đứng tên người thụ hưởng ở đơn xe máy và đơn điện có được không.
2. Đơn xe máy: worker gửi tên học sinh vào ô chủ xe, trong khi xe thường đứng tên phụ huynh.
3. Đơn điện: worker ghi học sinh là Chủ hộ, theo mgst-app.
4. Mã đối tác, khoá, hòm thư dùng chung với mgst-app hay cấp riêng.
5. Tai nạn học sinh `010301`: giấy bản test ghi đơn "thông qua ứng dụng qua" FE Credit và để trống "tại phần … của Chương trình bảo hiểm". Bản thật có in như vậy không.
