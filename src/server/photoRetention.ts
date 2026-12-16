import { asc, eq, lt } from "drizzle-orm";
import { PROOF_PHOTO_DAYS } from "@/lib/consent";
import { db } from "./db/client";
import { proofPhotos } from "./db/schema";
import { deleteImage } from "./storage";

export const photoCutoff = (now = new Date()) =>
  new Date(now.getTime() - PROOF_PHOTO_DAYS * 24 * 60 * 60 * 1000);

// Xoá S3 trước, xoá dòng sau: S3 lỗi thì dòng còn đó để lượt sau xoá lại, ảnh không nằm lại quá hạn mà không ai biết.
export async function removeExpiredPhotos(opts: {
  olderThan: Date;
  dryRun?: boolean;
  remove?: (key: string) => Promise<void>;
}): Promise<{ expired: string[]; removed: string[]; failed: string[] }> {
  const remove = opts.remove ?? deleteImage;
  const rows = await db
    .select({ id: proofPhotos.id, key: proofPhotos.s3Key })
    .from(proofPhotos)
    .where(lt(proofPhotos.createdAt, opts.olderThan))
    .orderBy(asc(proofPhotos.createdAt));
  const removed: string[] = [];
  const failed: string[] = [];
  if (!opts.dryRun)
    for (const row of rows) {
      try {
        await remove(row.key);
        await db.delete(proofPhotos).where(eq(proofPhotos.id, row.id));
        removed.push(row.key);
      } catch (e) {
        console.error("[photo-retention] không xoá được ảnh:", row.key, e);
        failed.push(row.key);
      }
    }
  return { expired: rows.map((r) => r.key), removed, failed };
}
