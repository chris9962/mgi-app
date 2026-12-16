import { PROOF_PHOTO_DAYS } from "../src/lib/consent";
import { pool } from "../src/server/db/client";
import { photoCutoff, removeExpiredPhotos } from "../src/server/photoRetention";

// Xoá ảnh chụp màn hình app ngân hàng quá số ngày ghi trong điều khoản, chạy 03:00 mỗi ngày bằng mgi-bank-photo-retention.timer.
// Cờ --dry-run: chỉ liệt kê.
async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const r = await removeExpiredPhotos({ olderThan: photoCutoff(), dryRun });
  for (const key of dryRun ? r.expired : r.removed)
    console.log(`[photo-retention] ${dryRun ? "sẽ xoá" : "đã xoá"} ${key}`);
  console.log(
    `[photo-retention] ${r.expired.length} ảnh quá ${PROOF_PHOTO_DAYS} ngày, xoá ${r.removed.length}, lỗi ${r.failed.length}.`,
  );
  if (r.failed.length) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error("[photo-retention] HỎNG:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
