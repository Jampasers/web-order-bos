import { readFile } from 'node:fs/promises';
import jpeg from 'jpeg-js';
import jsQRDefault from 'jsqr';
import { PNG } from 'pngjs';

type JsQR = (d: Uint8ClampedArray, w: number, h: number) => { data: string } | null;
const jsQR = ((jsQRDefault as unknown as { default?: JsQR }).default ?? jsQRDefault) as unknown as JsQR;

/** Baca payload teks dari gambar QR (PNG/JPEG), mis. QRIS statis milik merchant. */
export async function readQrCodeImage(path: string): Promise<string> {
  const buf = await readFile(path);
  const isPng = buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const img = isPng ? PNG.sync.read(buf) : jpeg.decode(buf, { useTArray: true });
  const code = jsQR(new Uint8ClampedArray(img.data), img.width, img.height);
  if (!code?.data) throw new Error('QR Code tidak ditemukan di gambar QRIS.');
  return code.data;
}
