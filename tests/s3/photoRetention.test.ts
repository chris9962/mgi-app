import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { cleanTestUsers } from "../db/helpers";
import { insertCustomer, setupProgram } from "../db/fixtures";
import { db } from "../../src/server/db/client";
import { proofPhotos } from "../../src/server/db/schema";
import { removeExpiredPhotos } from "../../src/server/photoRetention";
import { deleteImage, readImage, writeImage } from "../../src/server/storage";

if (process.env.S3_BUCKET === "mgst-images")
  throw new Error("Không chạy test trên bucket production của mgst-app.");
const key = `proofs/2099-01-03/${randomUUID()}.webp`;

beforeAll(cleanTestUsers);
afterAll(async () => {
  await deleteImage(key).catch(() => undefined);
  await cleanTestUsers();
});

test("ảnh quá hạn mất trên S3 thật và không còn dòng trong DB", async () => {
  const p = await setupProgram("retens3", ["A"]);
  const c = await insertCustomer(p, {
    fullName: "Retention Trần",
    status: "pending_review",
    banks: [{ key: "A", status: "pending" }],
  });
  await writeImage(key, new Uint8Array([1, 2, 3]));
  await db.insert(proofPhotos).values({
    customerBankId: c.rows.A,
    slotId: p.slot.A,
    s3Key: key,
    sizeBytes: 3,
    createdAt: new Date("2000-01-01T00:00:00Z"),
  });

  const r = await removeExpiredPhotos({ olderThan: new Date("2000-03-01T00:00:00Z") });

  expect(r.removed).toEqual([key]);
  expect(await readImage(key)).toBeNull();
  expect(await db.select().from(proofPhotos).where(eq(proofPhotos.s3Key, key))).toEqual([]);
});
