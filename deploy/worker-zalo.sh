#!/usr/bin/env bash
# Dựng lại và thay container mgi-bank-zalo, worker gửi mã voucher qua Zalo OA. Chạy trên máy chủ sau deploy.sh:
#   cd /opt/mgi-bank && ./deploy/worker-zalo.sh
# Trước lần chạy đầu: nạp refresh token bằng bun run zalo:token (docs/zalo-oa.md). Thiếu token hay mã mẫu tin thì worker vẫn chạy mà không gửi.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

for BIEN in ZALO_APP_ID ZALO_APP_SECRET; do
  [ -n "$(doc_env "$BIEN" '')" ] || { echo "DỪNG: thiếu $BIEN trong .env.local (docs/zalo-oa.md)." >&2; exit 1; }
done

NAME="$TEN-zalo"
IMAGE="$TEN-zalo"
chung

echo "== Dựng image $IMAGE:new =="
echo "  HEAD: $(git log --oneline -1)"
docker build --target zalo-worker -t "$IMAGE:new" .

echo "== Thay $NAME =="
# Chờ dừng 90 giây, hơn hạn một tin (gửi, làm mới token, gửi lại: mỗi bước 20 giây): dừng giữa lúc đổi refresh token dùng một lần thì mất token.
dung_container "$NAME" 90
docker run -d --name "$NAME" --restart unless-stopped --stop-timeout 90 --memory 512m \
  "${CHUNG[@]}" "$IMAGE:new" >/dev/null
kiem_worker "$NAME"
docker tag "$IMAGE:new" "$IMAGE:latest"
echo "XONG. $NAME chạy $(git log --oneline -1). Xem log: docker logs -f $NAME"
