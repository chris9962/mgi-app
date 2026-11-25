import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { putImage } from "../storage";

const run = promisify(execFile);
const DOWNLOAD_TIMEOUT_MS = 30_000;
// PDF hỏng làm pdftoppm chạy mãi thì cả worker đứng theo.
const RENDER_TIMEOUT_MS = 30_000;
// A4 ở 200 DPI cao 2339 px; putImage thu cạnh dài về 1600 px như mọi ảnh của app.
const RENDER_DPI = "200";

// pviFault: lỗi bên PVI, cộng số lần thử. Lỗi ở máy mình không cộng: đơn không bị bỏ vì thiếu pdftoppm hay kho ảnh lỗi.
export type CertificateResult =
  { ok: true; key: string } | { ok: false; pviFault: boolean; reason: string };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Chỉ trang đầu: giấy chứng nhận của PVI một trang.
export async function firstPageImage(pdf: Uint8Array): Promise<Uint8Array> {
  const dir = await mkdtemp(path.join(tmpdir(), "pvi-certificate-"));
  try {
    const source = path.join(dir, "in.pdf");
    await writeFile(source, pdf);
    await run(
      "pdftoppm",
      [
        "-png",
        "-r",
        RENDER_DPI,
        "-f",
        "1",
        "-l",
        "1",
        "-singlefile",
        source,
        path.join(dir, "page"),
      ],
      { timeout: RENDER_TIMEOUT_MS },
    );
    // Phải await trong try: không thì finally xoá thư mục trước khi đọc xong.
    return await readFile(path.join(dir, "page.png"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Chỉ lưu ảnh, không lưu link của PVI: link chứa CpId và chữ ký.
export async function saveCertificate(url: string): Promise<CertificateResult> {
  let bytes: Uint8Array;
  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
    if (!response.ok)
      return { ok: false, pviFault: true, reason: `file trả HTTP ${response.status}` };
    bytes = new Uint8Array(await response.arrayBuffer());
  } catch (e) {
    // Lỗi của fetch có thể kèm nguyên link, nên chỉ ghi tên lỗi.
    const name = e instanceof Error ? e.name : "lỗi mạng";
    return { ok: false, pviFault: true, reason: `không tải được file: ${name}` };
  }
  // File chưa sinh xong thì PVI trả trang HTML với mã 200.
  if (Buffer.from(bytes.subarray(0, 5)).toString("latin1") !== "%PDF-")
    return { ok: false, pviFault: true, reason: "PVI chưa sinh file PDF" };
  try {
    const put = await putImage(await firstPageImage(bytes), "certificates");
    return put.ok
      ? { ok: true, key: put.key }
      : { ok: false, pviFault: false, reason: `không lưu được ảnh: ${put.message}` };
  } catch (e) {
    return { ok: false, pviFault: false, reason: `không đổi được PDF sang ảnh: ${message(e)}` };
  }
}
