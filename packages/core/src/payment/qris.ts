import QRCode from 'qrcode';
import { env } from '../env';
import { readQrCodeImage } from './qr-reader';

let staticPayload: Promise<string> | undefined;
export const qrisConfigured = () => Boolean(env.QRIS_STATIC_PAYLOAD || env.QRIS_IMAGE_PATH);

function loadStatic(): Promise<string> {
  staticPayload ??= env.QRIS_STATIC_PAYLOAD
    ? Promise.resolve(env.QRIS_STATIC_PAYLOAD.trim())
    : readQrCodeImage(env.QRIS_IMAGE_PATH!);
  return staticPayload;
}

/** QRIS statis → QRIS dinamis dengan nominal tertentu (tag 54 + CRC16-CCITT). */
export function createDynamicPayload(staticQris: string, amount: number): string {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Nominal QRIS harus bilangan bulat > 0.');
  const crcAt = staticQris.lastIndexOf('6304');
  const body = (crcAt === -1 ? staticQris : staticQris.slice(0, crcAt)).replace('010211', '010212');
  const withoutAmount = removeTag(body, '54');
  const insertAt = withoutAmount.indexOf('5802');
  if (insertAt === -1) throw new Error('QRIS static payload tidak valid.');
  const tag = `54${String(amount).length.toString().padStart(2, '0')}${amount}`;
  const input = `${withoutAmount.slice(0, insertAt)}${tag}${withoutAmount.slice(insertAt)}6304`;
  return input + crc16(input);
}

export async function generateQris(amount: number): Promise<{ payload: string; dataUri: string }> {
  const payload = createDynamicPayload(await loadStatic(), amount);
  const dataUri = await QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', margin: 2, width: 512 });
  return { payload, dataUri };
}

function removeTag(payload: string, id: string): string {
  let i = 0, out = '';
  while (i + 4 <= payload.length) {
    const len = Number.parseInt(payload.slice(i + 2, i + 4), 10);
    const end = i + 4 + len;
    if (!Number.isInteger(len) || len < 0 || end > payload.length) throw new Error('QRIS static payload tidak valid.');
    if (payload.slice(i, i + 2) !== id) out += payload.slice(i, end);
    i = end;
  }
  if (i !== payload.length) throw new Error('QRIS static payload tidak valid.');
  return out;
}

function crc16(s: string): string {
  let crc = 0xffff;
  for (const ch of s) {
    crc ^= ch.charCodeAt(0) << 8;
    for (let b = 0; b < 8; b++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
