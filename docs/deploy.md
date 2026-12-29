# Triển khai mgi-bank lên máy chủ

Ghi ngày 2026-11-05. File này mô tả cách dựng và cập nhật mgi-bank trên máy chủ FPT Cloud, cùng kiểu máy và cùng cách làm với mgst-app.
Tới ngày ghi, chưa lệnh nào trong file chạy trên máy chủ thật. Mọi lệnh đã chạy thử ở máy local: dựng image, chạy container thử, Nginx thử, sao lưu và khôi phục vào database tạm.

Người vận hành đọc hết mục 0 trước khi gõ lệnh đầu tiên.

## 0. Cảnh báo trước khi thao tác

- Agent không SSH vào máy chủ khi chủ dự án chưa cho phép trong chính lượt đó. Câu hỏi không phải cho phép.
- Dựng từng image một: app trước, rồi worker kiểm ảnh, rồi worker Zalo, rồi worker PVI, rồi job. Không dựng hai image cùng lúc trên máy chủ: lượt dựng chiếm CPU và production chậm theo.
- Docker trên máy FPT thiếu plugin `compose`. Script dùng `docker run`, không dùng `docker compose`.
- Mọi lệnh chạy bằng `root`, trong thư mục `/opt/mgi-bank`.
- Cổng của container chỉ mở ở `127.0.0.1`. Mở ra mọi giao diện thì Docker tự thêm luật iptables, đi vòng qua tường lửa.
- `PVI_API_ENV=prod` làm worker PVI tạo hợp đồng thật cho mọi đơn Chờ tạo ngay khi worker chạy.
- Không đổi `VOUCHER_SECRET` sau khi cấp voucher đầu tiên. Đổi khoá thì mã voucher cũ không kiểm lại được.
- Không chạy `bun run build` trên máy chủ. `Dockerfile` tự dựng bên trong image.
- `DATABASE_URL` đặt trong shell thắng `.env.local`. Các script trong `deploy/` tự đặt lại biến này theo `.env.local` của chính thư mục đó. Khi gõ tay `bun run db:migrate` hay `db:seed`, người vận hành chạy `unset DATABASE_URL` trước rồi đọc dòng `Database:` mà `db:migrate` in ra.

## 1. Thành phần trên máy chủ

| Thành phần | Tên | Cổng trên máy chủ | Dựng bằng |
|---|---|---|---|
| Nginx | `/etc/nginx/sites-available/mgi-bank.conf` | 80, 443 | mục 6 |
| App (Next standalone, `bun server.js`) | container `mgi-bank-app`, image `mgi-bank-app` | `127.0.0.1:3200` | `deploy/deploy.sh` |
| Worker kiểm ảnh (Python OCR) | container `mgi-bank-photo`, image `mgi-bank-photo` | không mở | `deploy/worker-photo.sh` |
| Worker Zalo | container `mgi-bank-zalo`, image `mgi-bank-zalo` | không mở | `deploy/worker-zalo.sh` |
| Worker PVI | container `mgi-bank-pvi`, image `mgi-bank-pvi` | không mở | `deploy/worker-pvi.sh` |
| Postgres 16 | container `mgi-bank-db`, volume `mgi-bank-db-data` | `127.0.0.1:5436` | `deploy/db.sh` |
| Mạng Docker | `mgi-bank-net` | | `deploy/db.sh` |
| Đo máy chủ cho Trang 18 | `mgi-bank-ops-watch.service` | | `deploy/jobs.sh` |
| Sao lưu, kiểm sao lưu | `mgi-bank-backup.timer`, `mgi-bank-backup-check.timer` | | `deploy/jobs.sh` |
| Dọn ảnh mồ côi | `mgi-bank-s3-orphans.timer` | | `deploy/jobs.sh` |
| Bản test | `mgi-bank-test-app`, `mgi-bank-test-db` | `127.0.0.1:3210`, `127.0.0.1:5437` | `deploy/test-env.sh` |

Cổng chọn để không trùng mgst-app (app 3000, demo 3100, Postgres 5433 và 5434) khi hai hệ chạy chung một máy.

App và worker gọi Postgres bằng tên container `mgi-bank-db` trong mạng `mgi-bank-net`. Lệnh chạy thẳng trên máy chủ (migrate, ops-watch, sao lưu) gọi `127.0.0.1:5436`. `deploy/lib.sh` đổi địa chỉ trong `DATABASE_URL` khi chạy container, người vận hành không sửa tay.

Bốn container chạy thường trực: `mgi-bank-app`, `mgi-bank-zalo`, `mgi-bank-pvi`, `mgi-bank-photo`. Ảnh đi qua API của app như mgst-app: app đổi mọi ảnh sang WebP lúc nhận bằng `sharp` và `heic-convert` (`src/server/toWebpOnServer.ts`), rồi mới ghi S3.

## 2. Việc chủ dự án phải làm

Làm đúng thứ tự. Mỗi bước có lệnh đầy đủ ở mục được chỉ.

1. Trỏ DNS hai tên miền về máy chủ (mục 3).
2. Tạo bucket ảnh production và bucket sao lưu (mục 3b).
3. Chuẩn bị máy chủ, clone repo, viết `.env.local` có `VOUCHER_SECRET` (mục 4).
4. Dựng database, chạy migrate, seed tỉnh xã, tạo Quản trị đầu tiên (mục 5).
5. Cấu hình Nginx và xin chứng chỉ HTTPS bằng certbot (mục 6).
6. Deploy app, worker kiểm ảnh, job (mục 7). Worker Zalo chờ tới khi có Zalo OA (`docs/zalo-oa.md`). Worker PVI chờ tới khi có tài khoản API PVI (`docs/pvi-api.md`).
7. Viết `.env.backup`, chạy sao lưu lần đầu, diễn tập khôi phục (mục 8).
8. Dựng bản test khi cần (mục 12).

## 3. DNS

mgi-bank dùng tên con của `mgst.com.vn` và chạy chung máy chủ với mgst-app (`79.108.219.111`). Chủ dự án chốt ngày 2026-11-16. DNS do PA Việt Nam quản lý. Bản ghi đã thêm ngày 2026-11-16:

| Host | Loại | Giá trị |
|---|---|---|
| `admin` | A | `79.108.219.111` |
| `bank` | A | `79.108.219.111` |
| `admin` | CAA | `0 issue "letsencrypt.org"` |
| `bank` | CAA | `0 issue "letsencrypt.org"` |

Kiểm:

```bash
dig +short admin.mgst.com.vn
dig +short bank.mgst.com.vn
dig +short CAA admin.mgst.com.vn
dig +short CAA bank.mgst.com.vn
```

Bản ghi CAA bắt buộc phải có. Tên cha `mgst.com.vn` mang CAA `0 issue "sectigo.com"`. Thiếu CAA riêng thì certbot dừng với lỗi `CAA record ... prevents issuance`. Giá trị phải đúng `letsencrypt.org`, ghi `letsencrypt` không có `.org` cũng bị từ chối. Không đụng bản ghi của `mgst.com.vn` và `app`.

## 3b. Bucket S3

mgi-bank dùng hai bucket riêng trên FPT Object Storage, cả hai để private:

| Bucket | Ví dụ tên | Dùng cho |
|---|---|---|
| Ảnh production | `mgi-bank-images` | ảnh học sinh, ảnh mẫu, ảnh QR |
| Sao lưu | `mgi-bank-backup` | bản dump database |

Không bao giờ dùng `mgst-images`: đó là bucket production của mgst-app. Code từ chối bucket này ở mọi chỗ ghi.

Bucket sao lưu phải khác bucket ảnh. App có quyền xoá trong bucket ảnh, một lỗi ở đường xoá ảnh không được chạm bản sao lưu. Script sao lưu dừng khi hai tên trùng nhau.

Tạo bucket trên console FPT, hoặc bằng script của repo sau khi có `.env.local` (mục 4). Script chỉ tạo bucket khi chưa có:

```bash
cd /opt/mgi-bank
bun --env-file=.env.local scripts/s3-create-bucket.ts
S3_BUCKET=mgi-bank-backup bun --env-file=.env.local scripts/s3-create-bucket.ts
```

Biến đặt trước lệnh thắng `.env.local`, nên dòng thứ hai tạo bucket sao lưu bằng cùng khoá.

Kiểm bucket private, cả hai lệnh phải in `403`:

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://s3-han02.fptcloud.com/mgi-bank-images/
curl -s -o /dev/null -w "%{http_code}\n" https://s3-han02.fptcloud.com/mgi-bank-backup/
```

Ảnh học sinh là dữ liệu cá nhân. Mở bucket ra public là bỏ chốt kiểm quyền xem ảnh của Trang 4.

## 4. Chuẩn bị máy chủ

Máy chủ cần Docker, Bun, Git, Nginx, Certbot. Máy đã chạy mgst-app thì đã có đủ. Kiểm:

```bash
docker --version && bun --version && git --version && nginx -v && certbot --version
```

Thiếu gói nào thì cài:

```bash
apt-get update && apt-get install -y git nginx certbot python3-certbot-nginx
curl -fsSL https://bun.sh/install | bash && ln -sf /root/.bun/bin/bun /usr/local/bin/bun
```

Unit systemd gọi `/root/.bun/bin/bun`. Cài Bun ở chỗ khác thì sửa dòng `ExecStart` của các file trong `deploy/systemd/`.

Clone repo nhánh `main`. Repo GitHub tên `chris9962/mgi-app`, khác tên thư mục `mgi-bank`. Repo để public theo quyết định của chủ dự án ngày 2026-11-16, nên máy chủ clone bằng HTTPS, không cần deploy key. Repo chuyển sang private thì máy chủ phải có deploy key và đổi remote sang SSH.

```bash
git clone -b main https://github.com/chris9962/mgi-app.git /opt/mgi-bank
cd /opt/mgi-bank
bun install --frozen-lockfile
```

Tạo hai khoá ngẫu nhiên. Mật khẩu DB chỉ gồm chữ và số để không phải mã hoá trong URL:

```bash
openssl rand -hex 24   # mật khẩu DB
openssl rand -hex 32   # VOUCHER_SECRET
```

Viết `/opt/mgi-bank/.env.local`. Không đặt giá trị trong dấu nháy: `docker run --env-file` giữ nguyên dấu nháy trong giá trị.

```bash
cat > /opt/mgi-bank/.env.local <<'EOF'
DATABASE_URL=postgres://mgibank:<mật khẩu DB>@127.0.0.1:5436/mgibank
ADMIN_HOST=admin.mgst.com.vn
STUDENT_HOST=bank.mgst.com.vn
STUDENT_ORIGIN=https://bank.mgst.com.vn
S3_ENDPOINT=https://s3-han02.fptcloud.com
S3_REGION=han02
S3_BUCKET=mgi-bank-images
S3_ACCESS_KEY_ID=<access key FPT Object Storage>
S3_SECRET_ACCESS_KEY=<secret key FPT Object Storage>
S3_QUOTA_GB=500
VOUCHER_SECRET=<chuỗi openssl rand -hex 32>
ZALO_APP_ID=<app id>
ZALO_APP_SECRET=<secret key>
PVI_API_ENV=<test hoặc prod>
PVI_API_CPID=<mã đối tác>
PVI_API_KEY=<khoá>
PVI_API_CERTIFICATE_EMAIL=<hòm thư nhận giấy chứng nhận>
VAPID_PUBLIC_KEY=<khoá công khai, mục 13>
VAPID_PRIVATE_KEY=<khoá riêng, mục 13>
APP_MEMORY=3g
PHOTO_CHECK_MEMORY=4g
PHOTO_CHECK_CPUS=2
EOF
chmod 600 /opt/mgi-bank/.env.local
```

Ý nghĩa từng biến ở mục 13. `deploy/deploy.sh` dừng khi thiếu biến bắt buộc, kể cả `VOUCHER_SECRET`.

Không đặt `COOKIE_SECURE`. Máy chủ chạy HTTPS nên cookie phiên mang `Secure` và tên `__Host-mgi_session`. Chỉ khi chạy tạm bằng HTTP thuần mới đặt `COOKIE_SECURE=false`, khi đó token phiên đi qua mạng dạng chữ thường.

## 5. Database lần đầu

`deploy/db.sh` tạo mạng `mgi-bank-net` và container `mgi-bank-db` khi chưa có, rồi chờ Postgres nhận kết nối. User, mật khẩu, tên database lấy từ `DATABASE_URL`. Chạy lại không sao.

Cảnh báo trước khi migrate: dòng `Database:` phải là `127.0.0.1:5436/mgibank`. Dòng khác nghĩa là shell đang có `DATABASE_URL` khác, migrate sẽ chạy nhầm database.

```bash
cd /opt/mgi-bank
unset DATABASE_URL
./deploy/db.sh
bun run db:migrate
bun run db:seed
bun run db:create-admin -- --username <tên đăng nhập> --full-name "<Họ tên>"
```

- `db:migrate` in `Database: 127.0.0.1:5436/mgibank` và `Migrate xong: N migration mới, tổng N.`
- `db:seed` nạp 34 tỉnh, 3.321 xã. Bảng tỉnh đã có dữ liệu thì script bỏ qua.
- `db:seed` thêm 12 ngân hàng còn thiếu và tải logo có sẵn lên bucket ảnh cho ngân hàng chưa có logo. Logo do Quản trị tải lên thì giữ nguyên. Script cần biến S3 ở mục 3b.
- `db:seed` điền hướng dẫn 4 bước cho ngân hàng chưa có hướng dẫn: link tải app của 13 ngân hàng, clip bước 3 của TPBank và MB Bank. Ngân hàng đã có hướng dẫn thì giữ nguyên. Dữ liệu ở `scripts/data/bank-guide-steps.json`.
- Hai clip đó chỉ có trên bucket `mgi-bank-images` và `mgi-bank-dev` (tải lên 2026-12-08). Bucket khác phải tải clip lên đúng khoá trong file dữ liệu trước khi chạy `db:seed`.
- `db:create-admin` in mật khẩu một lần. Chủ dự án lưu ngay, rồi đổi mật khẩu ở trang Cá nhân sau lần đăng nhập đầu.

Migration `0000` chạy `CREATE EXTENSION pg_trgm`, migration `0003` chạy `CREATE EXTENSION unaccent`. User do container Postgres tạo là superuser nên hai lệnh chạy được. Nếu sau này chuyển sang Postgres có role thường, role đó phải sở hữu database: Postgres 16 coi `unaccent` và `pg_trgm` là extension tin cậy, chủ database tạo được. Không thì superuser chạy hai lệnh `CREATE EXTENSION` đó trước khi migrate.

## 6. Nginx và HTTPS

Phần cấu hình thuộc về app nằm trong repo:

| File | Nội dung |
|---|---|
| `deploy/nginx/limits.conf` | vùng giới hạn request theo IP, nạp ở khối `http` |
| `deploy/nginx/app.conf` | các khối `location`, trần body, chế độ bảo trì |
| `deploy/nginx/proxy.conf` | header chuyển tiếp dùng chung |
| `deploy/nginx/site.conf.example` | mẫu file site cho hai tên miền production |

File site trên máy chủ không nằm trong repo. Certbot ghi khối HTTPS vào file đó, `git reset --hard` lúc deploy sẽ xoá mất.

Cài một lần:

```bash
ln -s /opt/mgi-bank/deploy/nginx/limits.conf /etc/nginx/conf.d/mgi-bank-limits.conf
cp /opt/mgi-bank/deploy/nginx/site.conf.example /etc/nginx/sites-available/mgi-bank.conf
ln -s /etc/nginx/sites-available/mgi-bank.conf /etc/nginx/sites-enabled/mgi-bank.conf
nginx -t && systemctl reload nginx
certbot --nginx -d admin.mgst.com.vn -d bank.mgst.com.vn \
  --non-interactive --agree-tos -m <email nhận thông báo> --redirect
nginx -t && systemctl reload nginx
curl -s -o /dev/null -w "%{http_code}\n" https://admin.mgst.com.vn/login
```

Lệnh cuối in `502` khi app chưa chạy, in `200` sau mục 7.

Certbot xác minh qua cổng 80 mỗi lần gia hạn, nên Security Group phải giữ cổng 80 mở. Gia hạn tự động bằng `certbot.timer`. Kiểm bằng `certbot renew --dry-run`.

Cấu hình làm các việc sau:

- Chuyển đúng header `Host`. `src/proxy.ts` chọn trang quản lý hay web học sinh theo Host, thiếu header thì mọi trang trả 404.
- Ghi đè `X-Forwarded-For` bằng địa chỉ thật của kết nối. App lấy địa chỉ cuối của header này cho `audit_log.ip` và `customers.created_ip` (`src/server/http/ip.ts`). Học sinh tự khai header thì bị Nginx ghi đè.
- Giới hạn request theo IP với ngưỡng cao, vì cả trường dùng chung một IP Wi-Fi: 30 request mỗi giây, dồn được 600. File tĩnh `/_next/static/` không tính. Vượt ngưỡng thì trả 429.
- Đường gửi ảnh `/api/customers/me/photos` có vùng riêng: 10 request mỗi giây, dồn được 300. Mỗi ảnh là một request. Cách tính: 300 học sinh chung một IP, mỗi em 3 tới 6 ảnh trong 10 phút là tới 1.800 request; một lớp 40 em gửi cùng lúc là tới 240.
- Đường tạo hồ sơ `POST /api/customers` (B1) có thêm vùng riêng: 2 request mỗi giây, dồn được 100. Cách tính: 300 em tạo hồ sơ trong 10 phút, một lớp 40 em cùng lúc. Vùng này chặn một máy đổ hàng nghìn hồ sơ rác.
- HSTS: qua https, mọi phản hồi mang `Strict-Transport-Security: max-age=31536000` (giá trị đặt ở `deploy/nginx/limits.conf`, header ở `deploy/nginx/app.conf`). Trình duyệt đã vào https một lần thì trong một năm không gọi http nữa, Wi-Fi trường không hạ được kết nối xuống http. Không bật `includeSubDomains` vì tên miền con khác của `mgst.com.vn` có thể chưa có https. Không dùng cờ `--hsts` của certbot để cấu hình nằm trong repo.
- Trần body 22 MB ở cả hai tên miền (`client_max_body_size 22m` trong `deploy/nginx/app.conf`): ảnh tối đa 20 MB cộng phần bao của multipart. Trong app có thêm hai trần. `next.config.ts` đặt `experimental.proxyClientMaxBodySize` là 22 MB, vì `src/proxy.ts` chạy cho mọi đường dẫn và Next chỉ giữ 10 MB body khi có proxy, ảnh lớn hơn bị cắt. `putImage` từ chối file quá 20 MB.
- Bảo trì: file `deploy/maintenance/on` có thì trang trả 503 với trang bảo trì, API trả 503 với JSON. `deploy/maintenance-on.sh` và `deploy/maintenance-off.sh` bật tắt, không cần reload Nginx.

Đặt thêm proxy khác (Cloudflare, cân bằng tải) trước Nginx thì `$remote_addr` thành địa chỉ của proxy đó. Khi đó phải cấu hình module `real_ip` trước, không thì mọi học sinh chung một IP và chung một ngưỡng.

Đã kiểm ngày 2026-11-05 bằng `nginx:alpine` nạp đúng ba file của repo, phía sau là một máy chủ in lại header. Bốn dòng về ảnh và hồ sơ đo lại sau khi đổi ngưỡng theo review:

| Ca | Kết quả |
|---|---|
| `nginx -t` | đạt |
| Request kèm `X-Forwarded-For: 6.6.6.6` | app nhận `Host` đúng, `X-Forwarded-For` là địa chỉ thật, không còn `6.6.6.6` |
| Body 21 MB vào đường gửi ảnh | 200 |
| Body 23 MB | 413 |
| Bảo trì bật: trang, API | 503 `text/html`, 503 JSON đọc được |
| Bảo trì tắt | 200 |
| 800 request API liền nhau từ một IP | 695 qua, 105 nhận 429 |
| 800 request file tĩnh | 800 qua |
| 240 ảnh gửi cùng lúc (một lớp) | 240 qua |
| 4 ảnh mỗi giây trong 60 giây | 240 qua |
| 40 hồ sơ tạo cùng lúc | 40 qua |
| 300 hồ sơ liền nhau từ một máy | 103 qua, 197 nhận 429 |

## 7. Deploy app, worker, job

Thứ tự cố định, từng lệnh một, lệnh trước xong mới chạy lệnh sau:

```bash
cd /opt/mgi-bank && git pull && ./deploy/deploy.sh
./deploy/worker-photo.sh
./deploy/jobs.sh
```

`git pull` đứng trước để lấy chính bản `deploy/deploy.sh` mới nhất. Script tự `git reset --hard origin/main` lần nữa ở bên trong.

Container app có trần RAM `APP_MEMORY`, mặc định `3g`. App đổi mọi ảnh sang WebP lúc nhận; một ảnh HEIC 48 MP qua `heic-convert` đo được 1,22 GB ngày 2026-11-05. Trần 3 GB đủ cho hai ảnh như vậy cùng lúc. Vượt trần thì Docker chỉ dừng container app rồi chạy lại, request đang dở trả lỗi, Postgres và worker không bị kéo theo.

`deploy/deploy.sh` chỉ đụng container app, làm bảy bước:

| Pha | Bước | Bảo trì |
|---|---|---|
| 1 | lấy code, kiểm `.env.local`, cài gói, dựng image `mgi-bank-app:new`, thử image ở cổng 3201, sao lưu DB vào `/root/mgi-bank-truoc-deploy-<ngày giờ>.dump` | không |
| 2 | bật bảo trì, migrate, đổi container, kiểm, gắn tag `:latest`, tắt bảo trì | vài chục giây |

Bước thử image chạy `sharp` đổi một ảnh nhỏ sang WebP trong image mới trước. Image thiếu thư viện native của `sharp` thì script dừng ở đây, chưa đụng container đang chạy. Sau đó bước thử đòi ba điều: `/login` trả 200 với Host quản lý, API quản lý chưa đăng nhập trả 401, web học sinh trả 200 với Host học sinh. Ba đường này không đọc DB. Log container thử không được có `ECONNREFUSED`, `ERR_DLOPEN`, `Failed query`.

Bước thử image không gọi đường đọc DB, vì lúc đó DB chưa migrate. Code mới đọc cột mà migration mới thêm thì trả 500, và deploy sẽ dừng ở bước này mãi.

Bước kiểm sau khi migrate và đổi container đòi thêm điều thứ tư: đăng nhập sai trả 401. Điều này chứng minh code mới đọc được DB đã migrate. Không đạt thì script tự lùi về container cũ rồi mới tắt bảo trì, thoát mã 1. Lượt deploy đầu tiên không có container cũ để lùi.

`deploy/worker-photo.sh` dựng image tầng `photo-check`, thử tiến trình OCR trả `{"ready": true}`, rồi thay container `mgi-bank-photo`. Container có trần `PHOTO_CHECK_MEMORY` (mặc định `4g`) và `PHOTO_CHECK_CPUS` (mặc định `2`), chờ dừng 150 giây để làm nốt ảnh đang đọc. Lần dựng đầu tải khoảng 1,5 GB gói và model. Worker hết RAM giữa chừng thì lượt đang đọc được nhận lại tối đa 3 lần rồi ghi Lỗi kiểm.

`deploy/worker-zalo.sh` dựng image tầng `zalo-worker` và thay container `mgi-bank-zalo`. Script dừng khi `.env.local` thiếu `ZALO_APP_ID` hoặc `ZALO_APP_SECRET`. Thiếu token hoặc mã mẫu tin thì worker vẫn chạy, ghi lý do vào log và để tin nằm chờ. Cách nạp token ở `docs/zalo-oa.md`.

Cảnh báo: `PVI_API_ENV=prod` thì worker PVI tạo hợp đồng thật. `deploy/worker-pvi.sh` dựng image tầng `pvi-worker`, chạy `--check` để kiểm cấu hình và kết nối PVI mà không tạo đơn, rồi thay container `mgi-bank-pvi`. Script dừng khi `.env.local` thiếu một trong bốn biến `PVI_API_ENV`, `PVI_API_CPID`, `PVI_API_KEY`, `PVI_API_CERTIFICATE_EMAIL`. Chi tiết ở `docs/pvi-api.md`.

Sau bước migrate, `deploy/deploy.sh` chạy `bun run db:backfill-classes`. Script gắn hồ sơ tạo trước migration `0044` vào lớp có cùng tên với Đơn vị, trong cùng trường. Trường chưa có lớp đó thì script tạo lớp nguồn Hồ sơ, lấy cách viết của hồ sơ tạo sớm nhất. Script bỏ qua hồ sơ có Đơn vị dài quá 30 ký tự. Script in số lớp mới, số hồ sơ đã gắn và số hồ sơ bỏ qua. Chạy lại không tạo lớp trùng.

Sau đó `deploy/deploy.sh` chạy `bun run db:backfill-code-display`. Hướng dẫn lưu trước bản 2026-12-25 chưa có lựa chọn ở ô Mã giới thiệu trên web học sinh. Script đặt lựa chọn theo luật cũ trong code: hướng dẫn của VPBank và VPBank NEO là Hiện, bắt buộc sao chép; hướng dẫn của ví là Hiện; hướng dẫn còn lại là Không hiện. Script giữ nguyên hướng dẫn đã có lựa chọn, nên chạy lại không đổi gì. Script in số hướng dẫn của từng lựa chọn.

Tiếp theo `deploy/deploy.sh` chạy `bun run db:seed-bank-done-texts`. Script tạo 2 bộ câu có sẵn của hộp Hoàn thành trên web học sinh: Quỹ khuyến học và Quỹ công tác Đoàn. Hai bộ mang id cố định trong `src/lib/bankDoneTextForm.ts`. Bộ đã có thì script giữ nguyên tên và câu Quản trị đã sửa ở trang Cài đặt. Trường chưa có bộ câu thì script gán bộ Quỹ khuyến học. Script in số bộ mới và số trường vừa gán. Chạy lại không tạo trùng. DB local phải chạy script này một lần trước `bun test:db`: test tạo trường chọn bộ Quỹ khuyến học.

Migration `0018_voucher_zalo_insurance` chỉ thêm cột và bảng. Bảng `sms_messages` ở lại để container cũ chạy được khi `deploy.sh` tự lùi; lượt deploy sau mới xoá bảng này.

Sau lượt deploy đầu tiên có migration `0018`, người vận hành gỡ worker SMS cũ nếu máy chủ còn container đó.

```bash
docker rm -f mgi-bank-sms
```

`deploy/jobs.sh` chép unit trong `deploy/systemd/` vào `/etc/systemd/system/`, chạy lại `mgi-bank-ops-watch.service`, bật timer dọn ảnh mồ côi. Có `.env.backup` thì bật luôn hai timer sao lưu. Chạy lại mỗi khi `deploy/systemd/` đổi.

Cập nhật bản mới dùng đúng ba lệnh đầu mục này. Worker và job chỉ cần chạy lại khi code của chúng đổi, nhưng chạy lại cũng vô hại.

`deploy/lib.sh` là phần dùng chung của các script trên: đọc `.env.local`, đổi địa chỉ DB cho container, cờ `docker run` chung. Không chạy trực tiếp.

Deploy xong, nếu bản này có mục mới trong `src/lib/releases/index.ts` thì gửi bản cập nhật cho nhân viên. Dòng `Database:` phải là `127.0.0.1:5436/mgibank`. Lệnh gửi xong thì mọi tài khoản đang hoạt động thấy hộp thoại trong vòng một phút. Bản đã gửi thì lệnh không gửi lại.

```bash
cd /opt/mgi-bank
unset DATABASE_URL
bun run db:announce-release -- --dry-run   # xem số tài khoản sắp nhận
bun run db:announce-release
```

Dọn sau khi chắc bản mới ổn:

```bash
docker rm $(docker ps -aq --filter "name=^mgi-bank-app-cu-")
docker image prune -f
```

## 8. Sao lưu và khôi phục

Timer `mgi-bank-backup.timer` chạy `scripts/db-backup.ts` đầu mỗi giờ từ 06:00 đến 23:00. Script dump database bằng `pg_dump` trong container `mgi-bank-db`, kiểm file dump đọc được, đẩy lên bucket sao lưu ở khoá `<ngày>/mgi-bank-<ngày>-<giờ>.dump`, đọc lại dung lượng trên S3. Đĩa giữ 18 file mới nhất ở `/root/mgi-bank-backup`. S3 giữ 7 ngày.

Bản dump mới nhỏ hơn nửa bản mới nhất trên S3 thì script dừng trước khi đẩy lên và trước khi dọn bản cũ, unit hỏng và báo động. DB bị xoá dữ liệu (tạo lại rỗng, script dọn chạy nhầm) vẫn dump ra file hợp lệ; đẩy bản đó lên đều đặn thì sau 7 ngày mọi bản tốt bị dọn. Dữ liệu giảm là thật (chủ dự án xoá hàng loạt) thì người vận hành chạy tay một lần `BACKUP_ALLOW_SHRINK=1 bun run db:backup`.

Timer `mgi-bank-backup-check.timer` chạy `scripts/db-backup-check.ts` lúc 08:00. Bản mới nhất cũ hơn 10 giờ thì unit hỏng. Unit hỏng nào cũng gọi `mgi-bank-alert@.service`, dòng báo động nằm trong journal mức `err`.

Viết `.env.backup` một lần:

```bash
cat > /opt/mgi-bank/.env.backup <<'EOF'
BACKUP_S3_BUCKET=mgi-bank-backup
EOF
chmod 600 /opt/mgi-bank/.env.backup
```

Không khai khoá riêng thì sao lưu dùng khoá S3 của app. Cấp được cặp khoá chỉ có quyền trên bucket sao lưu thì thêm hai dòng `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`.

Chạy lần đầu bằng tay, rồi bật timer:

```bash
cd /opt/mgi-bank
bun run db:backup
bun run db:backup:check
./deploy/jobs.sh
journalctl -p err -t mgi-bank --since today --no-pager
```

Khôi phục dùng `scripts/db-restore.ts`. Mặc định khôi phục thử vào database riêng: dump hỏng mà khôi phục đè thì mất cả hai thứ cùng lúc.

Cảnh báo: `DATABASE_URL` của shell thắng `.env.local`, và script khôi phục vào database ghi trong biến đó. Người vận hành chạy `unset DATABASE_URL` trước mọi lệnh `db:restore`.

```bash
cd /opt/mgi-bank
unset DATABASE_URL
bun run db:restore                              # liệt kê 30 bản mới nhất
bun run db:restore -- <khoá> --thu              # khôi phục vào mgibank_thu, in số dòng hai database cạnh nhau
docker exec mgi-bank-db psql -U mgibank -d postgres -c "drop database mgibank_thu"
```

Diễn tập khôi phục mỗi quý: chạy lệnh `--thu` với bản mới nhất, so số dòng từng bảng với database thật, rồi xoá `mgibank_thu`. Số dòng lệch nhiều hơn lượng nhập liệu từ giờ sao lưu tới lúc so là bản sao lưu có vấn đề.

Khôi phục đè database thật. Cảnh báo trước khi chạy:

- Mọi dữ liệu nhập sau giờ của bản dump sẽ mất.
- Máy chủ chạy chung mgst-app: thư mục `/root/` có cả bản dump `mgst-truoc-deploy-*.dump` của hệ đó. Gõ đúng tên file, đừng tin phím Tab.
- App, hai worker, ops-watch và timer dọn ảnh phải dừng trước. Ops-watch ghi `host_metrics`, job dọn ảnh đọc `proof_photos`: chạy trên database đang khôi phục thì ghi lẫn hoặc xoá nhầm.

Script kiểm theo thứ tự, sai một điều thì dừng trước khi xoá gì:

1. Tên gõ lại ở `--that=<tên>` phải đúng tên database trong `DATABASE_URL`.
2. App và worker không còn chạy.
3. File đọc được bằng `pg_restore --list` và có dữ liệu các bảng `users`, `proof_photos`, `host_metrics`, `drizzle.__drizzle_migrations` của mgi-bank. Bản dump của mgst-app bị từ chối.

Qua đủ ba điều thì script chờ 10 giây, xoá hẳn database và tạo lại, rồi khôi phục trong một transaction, dừng ở lỗi đầu tiên. Xoá hẳn chứ không dùng `pg_restore --clean`, vì `--clean` chỉ xoá object có trong bản dump: bảng do migration sau giờ dump tạo ra nằm lại, lượt migrate kế tiếp báo `already exists`. Khôi phục lỗi giữa chừng (file cắt cụt, đĩa đầy) thì transaction lùi hết: script in `KHÔNG ĐẠT`, báo database đang rỗng, thoát mã 1. Khi đó người vận hành không bật app, mà chạy lại lệnh với bản sao lưu khác.

```bash
cd /opt/mgi-bank
unset DATABASE_URL
./deploy/maintenance-on.sh
docker stop mgi-bank-app mgi-bank-zalo mgi-bank-pvi mgi-bank-photo
systemctl stop mgi-bank-ops-watch.service mgi-bank-s3-orphans.timer
bun run db:restore -- <khoá hoặc đường dẫn file .dump> --that=mgibank
systemctl start mgi-bank-ops-watch.service mgi-bank-s3-orphans.timer
docker start mgi-bank-app mgi-bank-zalo mgi-bank-pvi mgi-bank-photo
./deploy/maintenance-off.sh
```

Bản dump vừa khôi phục cũ hơn và nhỏ hơn nửa bản mới nhất trên S3 thì lượt sao lưu kế tiếp dừng với báo động "nhỏ hơn nửa bản trước" (mục 8 đầu). Sau khi kiểm database đúng, người vận hành chạy tay một lần `BACKUP_ALLOW_SHRINK=1 bun run db:backup`.

## 9. Lùi lại

`deploy/deploy.sh` giữ đúng một container cũ tên `mgi-bank-app-cu-<ngày giờ>` và bản dump trước deploy ở `/root/mgi-bank-truoc-deploy-<ngày giờ>.dump`.

Cảnh báo trước khi lùi: khôi phục database làm mất dữ liệu nhập trong lúc bản mới chạy. Lùi code mà không lùi database thì bản cũ đọc schema mới: thêm cột thường vẫn chạy, xoá cột thì hỏng. Người vận hành cân nhắc trước khi chạy phần có `--that`, và đọc cảnh báo của khôi phục đè ở mục 8 (gõ đúng file `mgi-bank-truoc-deploy-*`, không phải `mgst-truoc-deploy-*`).

Lùi tay:

```bash
cd /opt/mgi-bank
unset DATABASE_URL
./deploy/maintenance-on.sh
docker stop mgi-bank-app && docker rm mgi-bank-app
docker rename "$(docker ps -a --format '{{.Names}}' --filter 'name=^mgi-bank-app-cu-')" mgi-bank-app
# Chỉ khi lượt deploy có migration mới: dừng worker, ops-watch, timer dọn ảnh rồi khôi phục bản dump trước deploy.
docker stop mgi-bank-zalo mgi-bank-pvi mgi-bank-photo
systemctl stop mgi-bank-ops-watch.service mgi-bank-s3-orphans.timer
bun run db:restore -- /root/mgi-bank-truoc-deploy-<ngày giờ>.dump --that=mgibank
systemctl start mgi-bank-ops-watch.service mgi-bank-s3-orphans.timer
docker start mgi-bank-zalo mgi-bank-pvi mgi-bank-photo
# Hết phần chỉ khi có migration.
docker start mgi-bank-app
./deploy/maintenance-off.sh
```

Lệnh `db:restore` báo `KHÔNG ĐẠT` thì dừng ở đó: database đang rỗng, không chạy các dòng `start` phía sau.

## 10. Trang 18 và ops-watch

`scripts/ops-watch.ts` chạy thẳng trên máy chủ bằng `mgi-bank-ops-watch.service`, không chạy trong container: trong container thì `df` ra ổ đĩa của container. Mỗi 60 giây script đo CPU, RAM, ổ đĩa rồi ghi một dòng `host_metrics`. Mỗi giờ script cộng dung lượng bucket ảnh. Mỗi vòng script xoá số đo cũ hơn 7 ngày và phiên đăng nhập đã hết hạn.

Mỗi vòng script gửi hai loại thông báo cho Quản trị, mỗi loại tối đa một thông báo:

- Worker không chạy: container trong `OPS_WORKERS` dừng, không có, hoặc khởi động lại. Vẫn dừng thì nhắc lại sau 30 phút.
- Đơn chờ giấy chứng nhận quá lâu: đơn Đợi GCN quá 10 phút thì báo, quá 15 phút thì nhắc. Mỗi mốc báo một lần.

Mốc đã báo nằm ở bảng `ops_alerts`. Worker PVI tự gửi Đơn cần làm tay và Gọi PVI không được. Worker Zalo tự gửi Tin Zalo cho phụ huynh lỗi.

Trang 18 Vận hành hệ thống ở nhóm Hệ thống, chỉ Quản trị mở được. Ô S3 hiện "đã dùng / tổng" khi có `S3_QUOTA_GB`. Ô nào vượt 80% thì có nhãn "Vượt 80%".

```bash
cd /opt/mgi-bank && bun run ops:watch -- --mot-vong     # chạy một vòng để xem trước
systemctl status mgi-bank-ops-watch.service
journalctl -u mgi-bank-ops-watch.service -n 50 --no-pager
```

## 11. Dọn ảnh mồ côi

Ảnh ghi lên S3 xong mà transaction ghi dòng `proof_photos` lỗi thì nằm lại, không dòng nào trỏ tới. `mgi-bank-s3-orphans.timer` chạy `scripts/s3-orphans.ts` lúc 03:30 mỗi ngày. Script xoá object trong `proofs/` cũ hơn 24 giờ mà không dòng `proof_photos` nào trỏ tới. Object mới hơn 24 giờ thì giữ, vì transaction có thể chưa commit.

Script có chốt chặn. DB không có dòng `proof_photos` nào mà bucket còn ảnh cũ, hoặc hơn 20 ảnh và hơn 10% ảnh cũ không dòng nào trỏ tới, thì script dừng, không xoá ảnh nào, thoát mã 1. Unit hỏng nên `mgi-bank-alert@` ghi dòng báo động vào journal. Tình huống đó thường là DB sai: tạo lại rỗng, khôi phục nhầm bản, nối nhầm DB. Người vận hành xem danh sách bằng `--dry-run`. Chắc chắn số ảnh đó là rác thì chạy một lần với `--bo-chan`.

Chạy khô trước khi tin script, lệnh chỉ liệt kê:

```bash
cd /opt/mgi-bank && bun run s3:orphans -- --dry-run
journalctl -u mgi-bank-s3-orphans.service -n 50 --no-pager
```

## 12. Bản test

Bản test chạy chung máy chủ production, bật khi cần và tắt khi xong. Bản test có clone, container, database, bucket và tên miền riêng, lấy nhánh `dev`. Bản test không chạy worker: lượt kiểm ảnh, tin Zalo và đơn gửi PVI nằm chờ.

Chủ dự án chọn hai tên miền, ví dụ `admin-test.mgst.com.vn` và `bank-test.mgst.com.vn`, rồi trỏ DNS như mục 3. Tạo một bucket ảnh riêng cho bản test, ví dụ `mgi-bank-test-images`. `deploy/test-env.sh` dừng khi bucket trùng bucket production.

Dựng lần đầu:

```bash
git clone -b dev https://github.com/chris9962/mgi-app.git /opt/mgi-bank-test
cd /opt/mgi-bank-test
cat > .env.local <<'EOF'
DATABASE_URL=postgres://mgibank_test:<mật khẩu DB test>@127.0.0.1:5437/mgibank_test
ADMIN_HOST=admin-test.mgst.com.vn
STUDENT_HOST=bank-test.mgst.com.vn
STUDENT_ORIGIN=https://bank-test.mgst.com.vn
S3_ENDPOINT=https://s3-han02.fptcloud.com
S3_REGION=han02
S3_BUCKET=mgi-bank-test-images
S3_ACCESS_KEY_ID=<access key>
S3_SECRET_ACCESS_KEY=<secret key>
VOUCHER_SECRET=<chuỗi openssl rand -hex 32, khác production>
EOF
chmod 600 .env.local
./deploy/test-env.sh update
bun run db:seed
bun run db:create-admin -- --username <tên đăng nhập> --full-name "<Họ tên>"
cp /opt/mgi-bank-test/deploy/nginx/test-site.conf.example /etc/nginx/sites-available/mgi-bank-test.conf
ln -s /etc/nginx/sites-available/mgi-bank-test.conf /etc/nginx/sites-enabled/mgi-bank-test.conf
nginx -t && systemctl reload nginx
certbot --nginx -d admin-test.mgst.com.vn -d bank-test.mgst.com.vn --non-interactive --agree-tos -m <email> --redirect
```

Chọn tên miền khác thì sửa hai dòng `server_name` trong file site và hai biến `ADMIN_HOST`, `STUDENT_HOST`.

Dùng hằng ngày:

```bash
cd /opt/mgi-bank-test
./deploy/test-env.sh update   # lấy nhánh dev mới nhất, migrate, dựng lại app
./deploy/test-env.sh off      # tắt app và DB, dữ liệu giữ trong volume
./deploy/test-env.sh on       # bật lại
```

Script dừng khi chạy ngoài `/opt/mgi-bank-test` hoặc khi `DATABASE_URL` không trỏ `127.0.0.1:5437`. Container app của bản test có trần `APP_MEMORY` của `/opt/mgi-bank-test/.env.local`, mặc định `2g`: đủ đổi một ảnh HEIC 48 MP. Dựng image bản test chiếm CPU vài phút, nên chạy `update` ngoài giờ học sinh nộp hồ sơ.

## 13. Biến môi trường

`.env.local` của production:

| Biến | Bắt buộc | Nghĩa |
|---|---|---|
| `DATABASE_URL` | có | Postgres ở `127.0.0.1:5436`. Container nhận bản đổi sang `mgi-bank-db:5432` |
| `ADMIN_HOST` | có | tên miền trang quản lý |
| `STUDENT_HOST` | có | tên miền web học sinh |
| `STUDENT_ORIGIN` | có | gốc link QR in cho trường, `https://bank.mgst.com.vn` |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | có | bucket ảnh production |
| `VOUCHER_SECRET` | có | khoá HMAC của 4 ký tự kiểm trong mã voucher, không đổi sau mã đầu tiên |
| `ZALO_APP_ID`, `ZALO_APP_SECRET` | worker Zalo | ứng dụng Zalo nối với OA (`docs/zalo-oa.md`) |
| `PVI_API_ENV`, `PVI_API_CPID`, `PVI_API_KEY`, `PVI_API_CERTIFICATE_EMAIL` | worker PVI | API đối tác PVI, `prod` tạo hợp đồng thật (`docs/pvi-api.md`) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | thông báo đẩy | cặp khoá Web Push cho app, worker PVI, worker Zalo, ops-watch. Thiếu thì thông báo vẫn ghi vào chuông, không đẩy về điện thoại, và khối Thông báo ở trang Cá nhân ẩn. Sinh một lần bằng `bunx web-push generate-vapid-keys`; đổi khoá thì mọi máy phải bật lại thông báo |
| `VAPID_SUBJECT` | không | địa chỉ liên hệ gửi kèm khoá, mặc định `mailto:admin@mgst.com.vn` |
| `PVI_API_TIMEOUT_MS`, `PVI_API_SIGN_UPPERCASE` | không | hạn một lời gọi PVI, mặc định 30000; chữ ký viết hoa khi đặt `1` |
| `PVI_TEST_PROXY_TOKEN` | không | mở proxy gọi bản test của PVI (`docs/pvi-api.md` mục 1b). Trống thì proxy trả 404 |
| `S3_QUOTA_GB` | không | hạn mức bucket ảnh, ô S3 của Trang 18 hiện phần trăm |
| `S3_TIMEOUT_MS` | không | hạn giờ mỗi lệnh S3, mặc định 60000 |
| `OCR_TIMEOUT_MS` | không | hạn đọc một ảnh của worker kiểm ảnh, mặc định 120000 |
| `APP_MEMORY` | không | trần RAM container app, mặc định `3g` (bản test `2g`) |
| `PHOTO_CHECK_MEMORY`, `PHOTO_CHECK_CPUS` | không | trần container kiểm ảnh, mặc định `4g` và `2` |
| `COOKIE_SECURE` | không | chỉ đặt `false` khi chạy tạm bằng HTTP |
| `OPS_WATCH_SLEEP`, `OPS_S3_EVERY_MINUTES`, `OPS_DISK_PATH`, `OPS_KEEP_DAYS` | không | nhịp đo của ops-watch: 60 giây, 60 phút, `/`, 7 ngày |
| `OPS_WORKERS` | không | container ops-watch theo dõi, mặc định `mgi-bank-pvi,mgi-bank-zalo` |
| `ORPHAN_MIN_AGE_HOURS` | không | tuổi tối thiểu của ảnh mồ côi trước khi xoá, mặc định 24 |

`.env.backup`:

| Biến | Nghĩa |
|---|---|
| `BACKUP_S3_BUCKET` | bucket sao lưu, bắt buộc, khác bucket ảnh |
| `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | khoá riêng, thiếu thì dùng khoá S3 của app |
| `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION` | thiếu thì dùng của app |
| `BACKUP_KEEP_DAYS`, `BACKUP_KEEP_LOCAL`, `BACKUP_MAX_AGE_HOURS` | 7 ngày trên S3, 18 file trên đĩa, ngưỡng tuổi 10 giờ |
| `BACKUP_ALLOW_SHRINK` | đặt `1` cho một lượt chạy tay khi dữ liệu giảm hơn nửa là thật |
| `BACKUP_LOCAL_DIR`, `BACKUP_DB_CONTAINER` | `/root/mgi-bank-backup`, `mgi-bank-db` |

## 14. Lệnh thường dùng

```bash
docker ps --filter "name=^mgi-bank-" --format "table {{.Names}}\t{{.Status}}"
docker logs -f mgi-bank-app
docker logs -f mgi-bank-photo
docker exec -it mgi-bank-db psql -U mgibank -d mgibank
systemctl list-timers "mgi-bank-*"
journalctl -p err -t mgi-bank --since today --no-pager
nginx -t && systemctl reload nginx
tail -f /var/log/nginx/error.log
```

Image app khai `HEALTHCHECK` gọi `/login` với Host quản lý mỗi 30 giây. Cột trạng thái của `docker ps` hiện `healthy` hoặc `unhealthy`.

## 15. Việc chưa làm

- Chưa gửi thử tin Zalo bằng OA thật và chưa tạo thử đơn bằng API PVI thật từ mgi-bank.
- Security Group chỉ nên mở cổng 22, 80, 443. Cổng 22 nên siết về IP cố định của người vận hành.
- Chưa có backup job cho cả VM trên console FPT. Sao lưu mục 8 chỉ giữ database, không giữ `.env.local`, `.env.backup` và file site Nginx. Chủ dự án giữ bản sao ba file đó ở nơi an toàn ngoài máy chủ.
