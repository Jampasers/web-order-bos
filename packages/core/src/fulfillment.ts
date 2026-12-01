import { randomBytes } from 'node:crypto';
import type { OrderLine } from '@shop/shared';
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from './db/client';

const { orders } = schema;

/**
 * Titik integrasi auto-order: panggil API supplier/provider di sini (pulsa, token, voucher, dsb).
 * Lempar error kalau gagal; BullMQ akan retry dengan exponential backoff.
 */
async function deliver(lines: OrderLine[]): Promise<string[]> {
  await new Promise((r) => setTimeout(r, 1500)); // simulasi latensi supplier
  return lines.flatMap((l) => Array.from({ length: l.qty }, () => `${l.productId.toUpperCase()}-${randomBytes(4).toString('hex').toUpperCase()}`));
}

export async function runFulfillment(orderId: string): Promise<void> {
  const [o] = await db.update(orders).set({ status: 'processing' })
    .where(and(eq(orders.id, orderId), inArray(orders.status, ['paid', 'processing']))).returning();
  if (!o) return; // sudah terkirim / dibatalkan
  const deliveries = await deliver(o.lines);
  await db.update(orders).set({ status: 'fulfilled', deliveries, fulfilledAt: new Date() })
    .where(and(eq(orders.id, orderId), eq(orders.status, 'processing')));
}
