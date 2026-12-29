import { pool } from "../src/server/db/client";
import { seedBankDoneTexts } from "../src/server/bankDoneTexts";

async function main() {
  const url = new URL(process.env.DATABASE_URL!);
  console.log(`Database: ${url.hostname}:${url.port || "5432"}${url.pathname}`);
  const r = await seedBankDoneTexts();
  console.log(`Bộ câu tạo sẵn: ${r.texts} bộ mới, ${r.schools} trường nhận bộ Quỹ khuyến học.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
