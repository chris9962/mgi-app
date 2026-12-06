// Đổi clip của trang Hỏi đáp (e2e/videos/hoi-dap/<clip>.webm, quay bằng scripts/video-run.sh hoi-dap/) sang mp4 H.264 rồi tải lên S3 khoá qa/<id>.mp4.
// Ảnh bìa là khung ở giây `poster` của clip, tải lên khoá qa/<id>.webp.
// Safari trên iPhone không chắc phát được webm, nên tải mp4. Cách dùng: bun --env-file=.env.local scripts/qa-upload.ts [id...]
// Bucket production: thêm S3_BUCKET=mgi-bank-images trước lệnh.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { QA, qaPosterKey, qaVideoKey } from "../src/lib/qa";
import { writeQaFile } from "../src/server/storage";

const wanted = process.argv.slice(2);
const items = wanted.length ? QA.filter((q) => wanted.includes(q.id)) : QA;
const unknown = wanted.filter((id) => !QA.some((q) => q.id === id));
if (unknown.length) throw new Error(`Không có câu hỏi: ${unknown.join(", ")}`);

const dir = mkdtempSync(join(tmpdir(), "qa-upload-"));
try {
  for (const q of items) {
    const src = join("e2e/videos/hoi-dap", `${q.clip}.webm`);
    if (!existsSync(src)) throw new Error(`Chưa quay clip ${src}.`);
    const out = join(dir, `${q.id}.mp4`);
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-y",
      "-i",
      src,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "20",
      "-movflags",
      "+faststart",
      "-an",
      out,
    ]);
    const frame = execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-ss",
      String(q.poster),
      "-i",
      src,
      "-frames:v",
      "1",
      "-f",
      "image2pipe",
      "-c:v",
      "png",
      "-",
    ]);
    const poster = join(dir, `${q.id}.webp`);
    await sharp(frame).webp({ quality: 90 }).toFile(poster);
    for (const [key, file] of [
      [qaVideoKey(q.id), out],
      [qaPosterKey(q.id), poster],
    ]) {
      const bytes = readFileSync(file);
      await writeQaFile(key, bytes);
      console.log(
        `${process.env.S3_BUCKET}/${key}  ${(bytes.length / 1024).toFixed(0)} KB  ${q.question}`,
      );
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
