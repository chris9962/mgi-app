import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { zaloTokens } from "../db/schema";
import { requestToken, type ZaloConfig, type ZaloTokenPair } from "./api";

// Làm mới sớm 10 phút để token không hết hạn giữa một lượt gửi.
const EARLY_MS = 10 * 60 * 1000;

type Refresh = (config: ZaloConfig, refreshToken: string) => Promise<ZaloTokenPair>;

export const NO_TOKEN = "Chưa nạp token của Zalo OA. Chạy bun run zalo:token.";

// Khoá dòng token lúc làm mới: refresh token dùng một lần, hai worker cùng làm mới thì một bên mất token.
export async function accessToken(
  config: ZaloConfig,
  opts: { stale?: string; now?: Date; refresh?: Refresh } = {},
): Promise<string> {
  const now = opts.now ?? new Date();
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(zaloTokens).where(eq(zaloTokens.id, 1)).for("update");
    if (!row) throw new Error(NO_TOKEN);
    const rejected = opts.stale !== undefined && row.accessToken === opts.stale;
    if (!rejected && row.expiresAt.getTime() - now.getTime() > EARLY_MS) return row.accessToken;
    const next = await (opts.refresh ?? requestToken)(config, row.refreshToken);
    await tx
      .update(zaloTokens)
      .set({ ...next, updatedAt: now })
      .where(eq(zaloTokens.id, 1));
    return next.accessToken;
  });
}

export async function storeToken(token: ZaloTokenPair): Promise<void> {
  await db
    .insert(zaloTokens)
    .values({ id: 1, ...token })
    .onConflictDoUpdate({ target: zaloTokens.id, set: { ...token, updatedAt: new Date() } });
}
