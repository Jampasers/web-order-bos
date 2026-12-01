// Client GoPay Merchant (GoBiz) untuk membaca settlement QRIS. Port ringkas dari Jampasers/bot-tele.
// CATATAN: ini API tidak resmi. Pakai akun khusus, simpan kredensial hanya di .env, dan siap-siap kalau endpoint berubah.
import { z } from 'zod';
import { env } from '../env';

export interface Settlement { transactionId: string; amount: number; paidAt: number; status: string; paymentType: string; merchantId: string }

const TOKEN_URL = 'https://api.gobiz.co.id/goid/token';
const TX_URL = 'https://api.gojekapi.com/merchant-analytics/v2/merchants/transactions';
const PAGE = 20;
let token: string | null = null;

async function timedFetch(url: string, init: RequestInit): Promise<Response> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 10_000);
  try { return await fetch(url, { ...init, signal: c.signal }); } finally { clearTimeout(t); }
}

async function login(): Promise<string> {
  const res = await timedFetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json', 'Content-Type': 'application/json', 'Authentication-Type': 'go-id',
      'User-Agent': 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36',
      'X-Platform': 'Web', 'X-User-Type': 'merchant', 'X-User-Locale': 'en-GB', 'x-DeviceOS': 'Web',
      'x-appId': 'go-biz-web-dashboard', 'X-AppVersion': 'platform-v3.108.0-c57184d1',
      'x-uniqueid': '248da1f2-55b6-46d7-be48-eb5861c447f3',
    },
    body: JSON.stringify({ client_id: 'go-biz-web-new', grant_type: 'password', data: { email: env.GOJEK_EMAIL!.trim(), password: env.GOJEK_PASSWORD! } }),
  });
  if (!res.ok) throw new Error(`GoBiz login gagal (${res.status})`);
  const body = z.object({ access_token: z.string().min(1) }).parse(await res.json());
  return (token = body.access_token.trim());
}

const Tx = z.object({}).passthrough();
const pick = (r: Record<string, unknown>, keys: string[]) => keys.map((k) => r[k]).find((v) => v !== undefined && v !== null && v !== '');
const toInt = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' ? Number.parseInt(v.replace(/[^\d]/g, ''), 10) : NaN);

function normalize(raw: unknown): Settlement | null {
  const r = Tx.safeParse(raw);
  if (!r.success) return null;
  const v = r.data as Record<string, unknown>;
  const id = pick(v, ['transaction_id', 'transactionId', 'id', 'payment_id']);
  const status = pick(v, ['status', 'transaction_status']);
  const type = pick(v, ['payment_type', 'paymentType']);
  const gross = toInt(pick(v, ['gross_amount', 'grossAmount', 'real_gross_amount']));
  const plain = toInt(pick(v, ['amount', 'total_amount', 'totalAmount', 'payment_amount']));
  const amount = Number.isInteger(gross) && gross > 0 && gross % 100 === 0 ? gross / 100 : plain;
  const t = pick(v, ['paid_at', 'paidAt', 'settlement_time', 'transaction_time', 'created_at']);
  const paidAt = typeof t === 'number' ? t : Date.parse(String(t));
  if (!id || !status || !type || !Number.isInteger(amount) || amount <= 0 || !Number.isFinite(paidAt)) return null;
  return { transactionId: String(id), amount, paidAt, status: String(status), paymentType: String(type), merchantId: env.GOPAY_MERCHANT_ID! };
}

function rows(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;
  const b = body as { data?: unknown; transactions?: unknown; items?: unknown } | null;
  const d = b?.data as { transactions?: unknown; items?: unknown } | unknown[] | undefined;
  const c = [Array.isArray(d) ? d : undefined, (d as { transactions?: unknown })?.transactions, (d as { items?: unknown })?.items, b?.transactions, b?.items];
  return (c.find(Array.isArray) as unknown[] | undefined) ?? [];
}

async function page(start: Date, end: Date, from: number, retry = true): Promise<Settlement[]> {
  const qs = new URLSearchParams({
    end_time: end.toISOString(), start_time: start.toISOString(), from: String(from), size: String(PAGE),
    merchant_ids: env.GOPAY_MERCHANT_ID!, payment_types: 'QRIS', statuses: 'SETTLEMENT',
  });
  const res = await timedFetch(`${TX_URL}?${qs}`, { headers: { Accept: 'application/json', Authorization: `Bearer ${token ?? (await login())}` } });
  if ((res.status === 401 || res.status === 403) && retry) { token = null; await login(); return page(start, end, from, false); }
  if (res.status === 429) throw new Error('GoPay Merchant API rate limited.');
  if (!res.ok) throw new Error(`GoPay Merchant API error ${res.status}`);
  return rows(await res.json()).map(normalize).filter((x): x is Settlement => x !== null);
}

export async function getQrisSettlements(start: Date, end: Date): Promise<Settlement[]> {
  const all: Settlement[] = [];
  for (let from = 0; ; from += PAGE) {
    const p = await page(start, end, from);
    all.push(...p);
    if (p.length < PAGE) return all;
  }
}
