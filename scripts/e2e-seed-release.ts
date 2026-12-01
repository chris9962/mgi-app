import { eq } from "drizzle-orm";
import { db, pool } from "../src/server/db/client";
import { releaseNotices, users } from "../src/server/db/schema";
import { RELEASES } from "../src/lib/releases";
import { E2E_PREFIX } from "./e2e-clean";

// Gửi bản mới nhất cho đúng một tài khoản e2e: gửi cho mọi người thì hộp thoại che màn hình của các test khác.
async function main() {
  const username = process.argv[2] ?? "";
  if (!username.startsWith(E2E_PREFIX)) throw new Error("Chỉ gửi cho tài khoản e2e.");
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.username, username));
  if (!user) throw new Error(`Không có tài khoản ${username}.`);
  await db.insert(releaseNotices).values({ userId: user.id, releaseId: RELEASES[0].id });
  console.log(RELEASES[0].id);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
