import { randomBytes } from 'node:crypto';
import type { OrderLine } from '@shop/shared';
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from './db/client';
import { GPT_PRODUCT_ID, pickGptAccounts, submitGptCreateJob } from './gpt-api';

const { orders } = schema;

/**
 * Deliver lines:
 * - GPT product → fetch accounts from gpt.dankastur.com
 * - Everything else → simulated token (replace with real supplier call)
 */
async function deliver(lines: OrderLine[]): Promise<string[]> {
  const results: string[] = [];

  for (const line of lines) {
    if (line.productId === GPT_PRODUCT_ID) {
      // Try to pick existing verified accounts
      let accounts = await pickGptAccounts(line.qty);

      // Not enough — trigger create job, wait briefly, retry once
      if (accounts.length < line.qty) {
        await submitGptCreateJob(line.qty - accounts.length);
        await new Promise((r) => setTimeout(r, 3_000));
        accounts = await pickGptAccounts(line.qty);
      }

      if (accounts.length === 0) {
        throw new Error('GPT API: tidak ada akun tersedia untuk dikirim. Coba lagi dalam beberapa menit.');
      }

      results.push(...accounts.map((email) => `GPT:${email}`));
    } else {
      // Default simulated delivery
      await new Promise((r) => setTimeout(r, 1500));
      results.push(...Array.from({ length: line.qty }, () =>
        `${line.productId.toUpperCase()}-${randomBytes(4).toString('hex').toUpperCase()}`));
    }
  }

  return results;
}

export async function runFulfillment(orderId: string): Promise<void> {
  const [o] = await db.update(orders).set({ status: 'processing' })
    .where(and(eq(orders.id, orderId), inArray(orders.status, ['paid', 'processing']))).returning();
  if (!o) return;
  const deliveries = await deliver(o.lines);
  await db.update(orders).set({ status: 'fulfilled', deliveries, fulfilledAt: new Date() })
    .where(and(eq(orders.id, orderId), eq(orders.status, 'processing')));
}
