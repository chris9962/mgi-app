import { pool } from "../src/server/db/client";
import { copyLegacyCustomerTokens } from "../src/server/customerSessions";

async function main() {
  const url = new URL(process.env.DATABASE_URL!);
  console.log(`Database: ${url.hostname}:${url.port || "5432"}${url.pathname}`);
  console.log(`Chép token cũ sang phiên đăng nhập: ${await copyLegacyCustomerTokens()} hồ sơ.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
