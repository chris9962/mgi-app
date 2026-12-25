import { pool } from "../src/server/db/client";
import { backfillCodeDisplay } from "../src/server/banks";

async function main() {
  const url = new URL(process.env.DATABASE_URL!);
  console.log(`Database: ${url.hostname}:${url.port || "5432"}${url.pathname}`);
  const r = await backfillCodeDisplay();
  console.log(
    `Cách hiện mã giới thiệu của hướng dẫn cũ: ${r.required} bắt buộc sao chép, ${r.shown} hiện, ${r.hidden} không hiện, ${r.kept} hướng dẫn giữ nguyên.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
