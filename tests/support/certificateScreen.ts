import sharp from "sharp";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Ảnh minh hoạ của video: giấy thật có dữ liệu khách nên không đưa vào repo, và không vẽ logo, con dấu của PVI.
export async function certificateScreen(
  product: string,
  rows: [string, string][],
): Promise<Uint8Array> {
  const text = rows
    .map(
      ([label, value], i) =>
        `<text x="90" y="${430 + i * 120}" font-size="30" fill="#666666">${escape(label)}</text><text x="90" y="${476 + i * 120}" font-size="38" font-weight="bold" fill="#111111">${escape(value)}</text>`,
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1300" font-family="Arial"><rect width="100%" height="100%" fill="#ffffff"/><rect x="30" y="30" width="940" height="1240" fill="none" stroke="#1f6feb" stroke-width="6"/><text x="500" y="150" font-size="34" fill="#666666" text-anchor="middle">ẢNH MINH HOẠ</text><text x="500" y="230" font-size="52" font-weight="bold" fill="#1f6feb" text-anchor="middle">GIẤY CHỨNG NHẬN BẢO HIỂM</text><text x="500" y="290" font-size="36" fill="#111111" text-anchor="middle">${escape(product)}</text><line x1="90" y1="340" x2="910" y2="340" stroke="#cccccc" stroke-width="2"/>${text}</svg>`;
  return new Uint8Array(await sharp(Buffer.from(svg)).webp({ quality: 85 }).toBuffer());
}
