import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import sharp from "sharp";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { schoolQr } from "../../src/server/schoolQr";

const LINK = "https://bank.mgst.com.vn/t/c476c976-2999-4d75-b06e-c1e686221e01";

await prepareZXingModule({
  overrides: {
    wasmBinary: await Bun.file(
      join(import.meta.dir, "../../public/zxing_reader.wasm"),
    ).arrayBuffer(),
  },
  fireImmediately: true,
});
const read = async (image: Buffer) =>
  (await readBarcodes(new Blob([new Uint8Array(image)]), { formats: ["QRCode"] }))[0]?.text;

describe("QR của trường có logo công ty", () => {
  test("đọc ra đúng link, kể cả ảnh nhỏ, mờ, nghiêng", async () => {
    const qr = await schoolQr(LINK);
    const shots = {
      full: qr,
      small: await sharp(qr).resize(100).png().toBuffer(),
      blurred: await sharp(qr).resize(300).blur(1.6).jpeg({ quality: 50 }).toBuffer(),
      tilted: await sharp(qr).resize(400).rotate(17, { background: "#fff" }).jpeg().toBuffer(),
    };
    for (const [name, image] of Object.entries(shots))
      expect([name, await read(image)]).toEqual([name, LINK]);
  });

  test("logo có màu nằm giữa, quanh logo trắng như nền QR", async () => {
    const { data, info } = await sharp(await schoolQr(LINK))
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) => [
      ...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3),
    ];
    expect([info.width, info.height]).toEqual([2352, 2352]);
    for (const [x, y] of [
      [1176, 918],
      [1433, 1176],
      [1176, 1433],
      [918, 1176],
      [960, 960],
    ])
      expect([x, y, ...pixel(x, y)]).toEqual([x, y, 255, 255, 255]);
    const [r, , b] = pixel(1176, 975);
    expect(r - b).toBeGreaterThan(80);
  });

  test("link ngắn ở local vẫn chèn được logo", async () => {
    const link = "http://bank.localhost:3100/t/c476c976-2999-4d75-b06e-c1e686221e01";
    expect(await read(await schoolQr(link))).toBe(link);
  });
});
