import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "./db/client";
import { releaseNotices, users } from "./db/schema";
import { RELEASES } from "@/lib/releases";
import type { PendingRelease, Release } from "@/lib/releases/types";

export async function announceRelease(
  releaseId: string,
  dryRun = false,
): Promise<{ alreadySent: boolean; recipients: number }> {
  return db.transaction(async (tx) => {
    const [sent] = await tx
      .select({ userId: releaseNotices.userId })
      .from(releaseNotices)
      .where(eq(releaseNotices.releaseId, releaseId))
      .limit(1);
    if (sent) return { alreadySent: true, recipients: 0 };
    const people = await tx.select({ userId: users.id }).from(users).where(eq(users.active, true));
    if (!dryRun && people.length)
      await tx
        .insert(releaseNotices)
        .values(people.map(({ userId }) => ({ userId, releaseId })))
        .onConflictDoNothing();
    return { alreadySent: false, recipients: people.length };
  });
}

// Lọc theo các bản có trong mã nguồn: máy chủ lùi bản thì dòng của bản mới hơn không còn nội dung để mở.
export async function pendingRelease(
  userId: string,
  releases: Release[] = RELEASES,
): Promise<PendingRelease | null> {
  const [row] = await db
    .select({ id: releaseNotices.releaseId })
    .from(releaseNotices)
    .where(
      and(
        eq(releaseNotices.userId, userId),
        isNull(releaseNotices.readAt),
        inArray(
          releaseNotices.releaseId,
          releases.map((r) => r.id),
        ),
      ),
    )
    .orderBy(desc(releaseNotices.createdAt))
    .limit(1);
  const release = row && releases.find((r) => r.id === row.id);
  if (!release) return null;
  const { id, version, title, summary } = release;
  return { id, version, title, summary };
}

// Không ghi audit_log: read_at đã giữ người đọc và giờ đọc.
export async function markReleaseRead(userId: string, releaseId: string): Promise<boolean> {
  const rows = await db
    .update(releaseNotices)
    .set({ readAt: sql`coalesce(${releaseNotices.readAt}, now())` })
    .where(and(eq(releaseNotices.userId, userId), eq(releaseNotices.releaseId, releaseId)))
    .returning({ userId: releaseNotices.userId });
  return rows.length > 0;
}
