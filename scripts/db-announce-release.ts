import { RELEASES } from "../src/lib/releases";
import { pool } from "../src/server/db/client";
import { announceRelease } from "../src/server/releases";

// Chạy tay sau khi deploy, không tự chạy lúc app khởi động: mở app local nối nhầm database thật thì gửi cho nhân viên thật.
async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const release = RELEASES[0];
  if (!release) throw new Error("RELEASES rỗng, chưa có bản nào để gửi.");
  const url = new URL(process.env.DATABASE_URL!);
  console.log(`Database: ${url.hostname}:${url.port || "5432"}${url.pathname}`);
  const name = `Bản ${release.id} v${release.version}`;
  const { alreadySent, recipients } = await announceRelease(release.id, dryRun);
  if (alreadySent) console.log(`${name} đã gửi rồi, không gửi lại.`);
  else if (dryRun) console.log(`${name} sắp gửi cho ${recipients} tài khoản. Chưa ghi gì.`);
  else console.log(`${name} đã gửi cho ${recipients} tài khoản.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
