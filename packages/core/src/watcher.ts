import { and, eq, gt } from 'drizzle-orm';
import { db, schema } from './db/client';
import { markPaid, EXPIRE_GRACE_MS } from './orders';
import { getQrisSettlements } from './payment/gobiz';
import { acquireLock, redis } from './redis';

const { orders } = schema;

/**
 * Satu putaran polling settlement GoPay Merchant → cocokkan ke pesanan pending.
 * Cocok jika: QRIS + SETTLEMENT, nominal persis = harga + kode unik, dan waktu bayar di dalam masa berlaku pesanan.
 */
export async function watchPaymentsOnce(): Promise<{ pending: number; matched: number } | null> {
  if (!(await acquireLock('qris-watcher', 30_000))) return null; // instance lain sedang polling
  try {
    const now = new Date();
    const pending = await db.select().from(orders)
      .where(and(eq(orders.status, 'pending_payment'), gt(orders.expiresAt, new Date(now.getTime() - EXPIRE_GRACE_MS))));
    if (!pending.length) return { pending: 0, matched: 0 };

    const from = new Date(Math.min(...pending.map((o) => o.createdAt.getTime())));
    const txs = await getQrisSettlements(from, now);
    let matched = 0;
    for (const tx of txs) {
      if (tx.paymentType.toUpperCase() !== 'QRIS' || !['SETTLEMENT', 'SETTLED'].includes(tx.status.toUpperCase())) continue;
      const o = pending.find((p) => p.totalAmount === tx.amount && tx.paidAt >= p.createdAt.getTime() && tx.paidAt <= p.expiresAt.getTime());
      if (!o) continue;
      const res = await markPaid(o.id, { transactionId: tx.transactionId, paidAt: tx.paidAt });
      if (res.status !== 'pending_payment') matched++;
    }
    return { pending: pending.length, matched };
  } finally {
    await redis.del('lock:qris-watcher').catch(() => undefined);
  }
}
