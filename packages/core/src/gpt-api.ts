/**
 * gpt-api.ts — thin client for gpt.dankastur.com
 * Base URL and API key taken from env.
 */
import { env } from './env';

export const GPT_PRODUCT_ID = 'chatgpt-free-plan-verify-codex';

function headers() {
  return {
    'Content-Type': 'application/json',
    'X-API-Key': env.GPT_API_KEY,
  };
}

/** Returns how many non-expired accounts are available. Used as virtual stock. */
export async function getGptStock(): Promise<number> {
  const res = await fetch(`${env.GPT_API_URL}/accounts?include_expired=false`, {
    headers: headers(),
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`GPT API /accounts failed: ${res.status}`);
  const body = await res.json() as { total: number };
  return body.total;
}

/** Submit a create job to GPT API. Returns job_id. */
export async function submitGptCreateJob(count: number): Promise<string> {
  const res = await fetch(`${env.GPT_API_URL}/jobs/create`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ account_count: count }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`GPT API /jobs/create failed: ${res.status} — ${await res.text()}`);
  const body = await res.json() as { job_id: string };
  return body.job_id;
}

/** Pick `count` valid (non-expired) accounts. Returns emails. */
export async function pickGptAccounts(count: number): Promise<string[]> {
  const res = await fetch(`${env.GPT_API_URL}/accounts?include_expired=false`, {
    headers: headers(),
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`GPT API /accounts failed: ${res.status}`);
  const body = await res.json() as { accounts: { email: string }[] };
  return body.accounts.slice(0, count).map((a) => a.email);
}
