import path from "node:path";
import QRCode from "qrcode";
import sharp from "sharp";

const CELL = 48;
const MARGIN = 2;
// qr-logo.png rộng đúng 11 ô, gồm cả nền trắng: khớp lưới thì không cắt ngang ô đen nào.
const LOGO_CELLS = 11;
const LOGO = path.join(process.cwd(), "public", "brand", "qr-logo.png");

// Mức H chịu mất 30% ô: logo che phần giữa mà máy vẫn đọc được.
export async function schoolQr(link: string): Promise<Buffer> {
  const { modules } = QRCode.create(link, { errorCorrectionLevel: "H" });
  const qr = await QRCode.toBuffer(link, {
    scale: CELL,
    margin: MARGIN,
    errorCorrectionLevel: "H",
  });
  const offset = (MARGIN + (modules.size - LOGO_CELLS) / 2) * CELL;
  return sharp(qr)
    .composite([{ input: LOGO, left: offset, top: offset }])
    .png()
    .toBuffer();
}
