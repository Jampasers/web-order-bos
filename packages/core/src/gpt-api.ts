/**
 * gpt-api.ts — client for gpt.dankastur.com
 *
 * Delivery flow per akun yang diminta:
 *   1. POST /jobs/create        → { job_id }
 *   2. Poll GET /jobs/{id}      → tunggu status "success" | "failed"
 *   3. Kalau job result punya offer (dari check-offers):
 *        → save email ke offer.json di server (best-effort, via /jobs/check-offers)
 *        → ulangi dari step 1
 *   4. Kalau bersih → POST /jobs/oauth (filter = email baru)
 *   5. Poll GET /jobs/{id}      → tunggu success
 *   6. Return result.accounts[] dari job oauth
 */

import { env } from './env';

export const GPT_PRODUCT_ID = 'chatgpt-free-plan-verify-codex';

// ── Shapes dari api/models.py ─────────────────────────────────────────────────

interface JobSubmitResponse {
  job_id: string;
  type: string;
  status: string;
  created_at: string;
}

interface JobProgress {
  lines_total: number;
  last_line: string | null;
}

interface RouterEntry {
  email: string;
  accessToken: string;
  refreshToken: string;
  idToken: string;
}

interface AccountDetail {
  email: string;
  expires: string | null;
  is_expired: boolean;
  plan_type: string | null;
  country: string | null;
}

interface JobCreateResult {
  new_count: number;
  total_tokens: number;
  router_entries: RouterEntry[];
  accounts: AccountDetail[];
}

interface CheckOfferItem {
  email: string;
  ok: boolean;
  account: boolean;
  plus: boolean;
  business: boolean;
}

type JobResult = JobCreateResult | CheckOfferItem[] | null;

interface Job {
  id: string;
  type: string;
  status: 'queued' | 'running' | 'success' | 'failed' | 'cancelled';
  progress: JobProgress;
  result: JobResult;
  error: string | null;
}

interface AccountListResponse {
  total: number;
  accounts: AccountDetail[];
}

// ── HTTP helpers ──────────────────────────────────────────────────────────────

function h(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'X-API-Key': env.GPT_API_KEY,
  };
}

async function gptFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${env.GPT_API_URL}${path}`;
  const res = await fetch(url, { ...init, headers: h(), signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`GPT API ${path} → ${res.status}: ${body}`);
  }
  return res.json() as Promise<T>;
}

// ── Polling ───────────────────────────────────────────────────────────────────

const POLL_INTERVAL_MS = 3_000;
const POLL_TIMEOUT_MS  = 5 * 60_000; // 5 menit max per job

async function pollJob(jobId: string): Promise<Job> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const job = await gptFetch<Job>(`/jobs/${jobId}`);
    if (job.status === 'success') return job;
    if (job.status === 'failed' || job.status === 'cancelled') {
      throw new Error(`Job ${jobId} ${job.status}: ${job.error ?? '(no error)'}`);
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
  throw new Error(`Job ${jobId} timed out after ${POLL_TIMEOUT_MS / 1000}s`);
}

// ── Offer check ──────────────────────────────────────────────────────────────

/**
 * Jalankan check-offers untuk filter email tertentu.
 * Return email-email yang punya offer (plus/business tersedia untuk upgrade).
 * Email-email ini sebaiknya di-skip / di-flag — jangan dipakai untuk delivery.
 */
async function checkOffers(filterEmail: string): Promise<string[]> {
  const submit = await gptFetch<JobSubmitResponse>('/jobs/check-offers', {
    method: 'POST',
    body: JSON.stringify({ filter: filterEmail, include_expired: false }),
  });
  const done = await pollJob(submit.job_id);
  const items = done.result as CheckOfferItem[];
  if (!Array.isArray(items)) return [];
  // Email yang punya offer (account/plus/business = true berarti bisa upgrade → jadikan flag)
  return items.filter((i) => i.ok && (i.account || i.plus || i.business)).map((i) => i.email);
}

// ── Core: satu putaran create → check → oauth ─────────────────────────────────

interface GptAccount {
  email: string;
  accessToken: string;
  refreshToken: string;
  idToken: string;
  plan_type: string | null;
  expires: string | null;
}

/**
 * Satu siklus:
 *   POST /jobs/create → poll → check-offers untuk email baru →
 *   kalau ada offer: return { accounts: [], hasOffer: true, offerEmails }
 *   kalau bersih:    POST /jobs/oauth(filter=emails) → poll → return accounts
 */
async function createAndOauth(count: number): Promise<{ accounts: GptAccount[]; hasOffer: boolean; offerEmails: string[] }> {
  // 1. Create
  const createSubmit = await gptFetch<JobSubmitResponse>('/jobs/create', {
    method: 'POST',
    body: JSON.stringify({ account_count: count }),
  });
  const createJob = await pollJob(createSubmit.job_id);
  const createResult = createJob.result as JobCreateResult;

  if (!createResult || createResult.new_count === 0) {
    return { accounts: [], hasOffer: false, offerEmails: [] };
  }

  const newEmails = createResult.accounts.map((a) => a.email);

  // 2. Check offers untuk semua email baru
  const offerEmails: string[] = [];
  for (const email of newEmails) {
    const offers = await checkOffers(email);
    offerEmails.push(...offers);
  }

  // 3. Kalau ada offer → sinyal ke caller untuk retry
  if (offerEmails.length > 0) {
    return { accounts: [], hasOffer: true, offerEmails };
  }

  // 4. Semua bersih → jalankan oauth untuk semua email baru sekaligus
  const filterStr = newEmails.join(',');
  const oauthSubmit = await gptFetch<JobSubmitResponse>('/jobs/oauth', {
    method: 'POST',
    body: JSON.stringify({ filter: filterStr }),
  });
  const oauthJob = await pollJob(oauthSubmit.job_id);
  const oauthResult = oauthJob.result as JobCreateResult;

  const accounts: GptAccount[] = (oauthResult?.router_entries ?? []).map((r, i) => ({
    email: r.email,
    accessToken: r.accessToken,
    refreshToken: r.refreshToken,
    idToken: r.idToken,
    plan_type: oauthResult.accounts?.[i]?.plan_type ?? null,
    expires: oauthResult.accounts?.[i]?.expires ?? null,
  }));

  return { accounts, hasOffer: false, offerEmails: [] };
}

// ── Public API ────────────────────────────────────────────────────────────────

const MAX_RETRIES = 3;

/**
 * Delivery utama: buat `count` akun GPT via create → check-offers → oauth.
 * Kalau check-offers nemu offer, retry create (max 3x).
 * Return array credentials siap kirim ke buyer.
 */
export async function deliverGptAccounts(count: number): Promise<GptAccount[]> {
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const { accounts, hasOffer, offerEmails } = await createAndOauth(count);

    if (!hasOffer) return accounts;

    // Ada offer — log dan retry
    console.warn(`[gpt-api] attempt ${attempt}/${MAX_RETRIES}: ${offerEmails.length} email punya offer (${offerEmails.join(', ')}), retry create...`);

    if (attempt === MAX_RETRIES) {
      throw new Error(`GPT API: gagal dapat akun bersih setelah ${MAX_RETRIES} percobaan. Email ber-offer: ${offerEmails.join(', ')}`);
    }
  }

  throw new Error('GPT API: deliverGptAccounts — exhausted retries');
}

/**
 * Stock check: jumlah akun valid (non-expired) di server.
 * Dipakai untuk menampilkan "stok" virtual di halaman produk.
 * Karena produk ini on-demand (create saat order), nilai ini hanya indikatif.
 * Return -1 kalau API tidak terjangkau (frontend bebas tampilkan "tersedia").
 */
export async function getGptStock(): Promise<number> {
  try {
    const res = await gptFetch<AccountListResponse>('/accounts?include_expired=false');
    return res.total;
  } catch {
    return -1;
  }
}
