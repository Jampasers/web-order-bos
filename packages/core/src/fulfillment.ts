import { randomBytes } from 'node:crypto';
import type { OrderLine } from '@shop/shared';
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from './db/client';
import { GPT_PRODUCT_ID, deliverGptAccounts } from './gpt-api';

const { orders } = schema;

async function deliver(lines: OrderLine[]): Promise<string[]> {
  const results: string[] = [];

  for (const line of lines) {
    if (line.productId === GPT_PRODUCT_ID) {
      // Full flow: create → check-offers → oauth (dengan retry kalau ada offer)
      const accounts = await deliverGptAccounts(line.qty);

      if (accounts.length === 0) {
        throw new Error('GPT API: tidak ada akun berhasil dibuat. Coba lagi dalam beberapa menit.');
      }

      // Format delivery string: "GPT:email|accessToken|idToken"
      results.push(...accounts.map(
        (a) => `GPT:${a.email}|${a.accessToken}|${a.idToken}`
      ));
    } else {
      // Default simulated delivery — ganti dengan supplier call yang sebenarnya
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
