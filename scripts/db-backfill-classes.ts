import { pool } from "../src/server/db/client";
import { backfillClasses } from "../src/server/classes";

async function main() {
  const url = new URL(process.env.DATABASE_URL!);
  console.log(`Database: ${url.hostname}:${url.port || "5432"}${url.pathname}`);
  const r = await backfillClasses();
  console.log(
    `Gắn lớp cho hồ sơ cũ: ${r.classes} lớp mới, ${r.customers} hồ sơ, ${r.skipped} hồ sơ bỏ qua (Đơn vị dài quá 30 ký tự).`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
