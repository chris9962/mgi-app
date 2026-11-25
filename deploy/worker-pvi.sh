#!/usr/bin/env bash
# Dựng lại và thay container mgi-bank-pvi, worker gửi đơn bảo hiểm sang API PVI. Chạy trên máy chủ sau deploy.sh:
#   cd /opt/mgi-bank && ./deploy/worker-pvi.sh
# Cảnh báo: PVI_API_ENV=prod thì worker tạo HỢP ĐỒNG THẬT cho mọi đơn Chờ tạo ngay khi chạy.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

for BIEN in PVI_API_ENV PVI_API_CPID PVI_API_KEY PVI_API_CERTIFICATE_EMAIL; do
  [ -n "$(doc_env "$BIEN" '')" ] || { echo "DỪNG: thiếu $BIEN trong .env.local (docs/pvi-api.md)." >&2; exit 1; }
done

NAME="$TEN-pvi"
IMAGE="$TEN-pvi"
chung

echo "== Dựng image $IMAGE:new =="
echo "  HEAD: $(git log --oneline -1)"
docker build --target pvi-worker -t "$IMAGE:new" .

echo "== Kiểm cấu hình và kết nối PVI, không tạo đơn =="
docker run --rm "${CHUNG[@]}" "$IMAGE:new" --check
# Thiếu pdftoppm thì đơn không bao giờ có ảnh; thiếu phông thì ảnh trắng các ô dữ liệu mà đơn vẫn sang Hoàn thành.
docker run --rm --entrypoint sh "$IMAGE:new" -c 'pdftoppm -v && [ "$(fc-list | wc -l)" -gt 0 ]'

echo "== Thay $NAME =="
# Chờ dừng 150 giây, hơn hạn một đơn đang xử lý (hỏi PVI, tải PDF, dựng ảnh: mỗi bước 30 giây, cộng ghi S3): worker làm nốt đơn đó rồi mới thoát.
dung_container "$NAME" 150
docker run -d --name "$NAME" --restart unless-stopped --stop-timeout 150 --memory 1g \
  "${CHUNG[@]}" "$IMAGE:new" >/dev/null
kiem_worker "$NAME"
docker tag "$IMAGE:new" "$IMAGE:latest"
echo "XONG. $NAME chạy $(git log --oneline -1). Xem log: docker logs -f $NAME"
