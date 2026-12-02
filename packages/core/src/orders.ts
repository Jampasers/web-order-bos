import { randomBytes, randomInt } from 'node:crypto';
import type { CreateOrderInput, Order, OrderLine, OrderStatus, Product } from '@shop/shared';
import { and, desc, eq, gte, lt, lte, sql as dsql } from 'drizzle-orm';
import { db, schema } from './db/client';
import { env } from './env';
import { AppError } from './errors';
import { GPT_PRODUCT_ID, getGptStock } from './gpt-api';
import { enqueueFulfillment } from './queue';
import { redis } from './redis';
import { generateQris, qrisConfigured } from './payment/qris';

const { products, orders, paymentAmounts, settlementClaims } = schema;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Row = typeof orders.$inferSelect;

export const EXPIRE_GRACE_MS = 2 * 60_000;
const RESERVATION_EXTRA_MS = 15 * 60_000;
const CATALOG_KEY = 'cache:products';

/** Virtual product — stock is live from gpt.dankastur.com, not from DB. */
const GPT_VIRTUAL_PRODUCT: Omit<Product, 'stock'> = {
  id: GPT_PRODUCT_ID,
  name: 'ChatGPT Free Plan Verify Codex',
  description: 'Akun ChatGPT Free Plan yang sudah terverifikasi. Dikirim otomatis setelah pembayaran.',
  price: 1,
  category: 'Digital',
  active: true,
};

const toOrder = (r: Row): Order => ({
  id: r.id, status: r.status as OrderStatus, customer: r.customer, lines: r.lines, subtotal: r.subtotal,
  payment: { mode: env.PAYMENT_MODE, baseAmount: r.subtotal, uniqueCode: r.uniqueCode, totalAmount: r.totalAmount },
  createdAt: r.createdAt.toISOString(), expiresAt: r.expiresAt.toISOString(),
  paidAt: r.paidAt?.toISOString(), fulfilledAt: r.fulfilledAt?.toISOString(), deliveries: r.deliveries,
});

export async function listProducts(): Promise<Product[]> {
  // DB products (cached in Redis)
  let dbProducts: Product[];
  try {
    const hit = await redis.get(CATALOG_KEY);
    if (hit) {
      dbProducts = JSON.parse(hit) as Product[];
    } else {
      const rows = await db.select().from(products).where(eq(products.active, true)).orderBy(products.name);
      dbProducts = rows as Product[];
      try { await redis.set(CATALOG_KEY, JSON.stringify(rows), 'EX', 30); } catch { /* ignore */ }
    }
  } catch {
    const rows = await db.select().from(products).where(eq(products.active, true)).orderBy(products.name);
    dbProducts = rows as Product[];
  }

  // Live stock from GPT API
  const gptStockRaw = await getGptStock();
  // -1 = API unreachable → tampilkan 99 (on-demand, selalu bisa order)
  const gptStock = gptStockRaw < 0 ? 99 : gptStockRaw;

  return [{ ...GPT_VIRTUAL_PRODUCT, stock: gptStock }, ...dbProducts];
}

const invalidateCatalog = () => redis.del(CATALOG_KEY).catch(() => undefined);

async function reserveAmount(tx: Tx, orderId: string, base: number, until: Date) {
  const start = randomInt(999);
  for (let i = 0; i < 999; i++) {
    const uniqueCode = ((start + i) % 999) + 1;
    const amount = base + uniqueCode;
    const got = await tx.insert(paymentAmounts).values({ amount, orderId, expiresAt: until })
      .onConflictDoUpdate({ target: paymentAmounts.amount, set: { orderId, expiresAt: until }, setWhere: lte(paymentAmounts.expiresAt, new Date()) })
      .returning({ amount: paymentAmounts.amount });
    if (got.length) return { uniqueCode, totalAmount: amount };
  }
  throw new AppError(503, 'Slot nominal pembayaran penuh, coba lagi sebentar lagi.');
}

export async function createOrder(input: CreateOrderInput): Promise<Order> {
  await sweepExpired();
  const qty = new Map<string, number>();
  for (const i of input.items) qty.set(i.productId, (qty.get(i.productId) ?? 0) + i.qty);

  const gptQty = qty.get(GPT_PRODUCT_ID) ?? 0;
  const dbItems = [...qty].filter(([id]) => id !== GPT_PRODUCT_ID).sort(([a], [b]) => a.localeCompare(b));

  // Pre-check GPT stock before entering transaction
  if (gptQty > 0) {
    let stock = 0;
    try { stock = await getGptStock(); } catch { /* treat as 0 */ }
    if (stock < gptQty) throw new AppError(409, `Stok ChatGPT Free Plan Verify Codex tidak cukup (sisa ${stock})`);
  }

  const id = `ORD-${Date.now().toString(36).toUpperCase()}${randomBytes(3).toString('hex').toUpperCase()}`;
  const expiresAt = new Date(Date.now() + env.ORDER_TTL_MINUTES * 60_000);

  const row = await db.transaction(async (tx) => {
    const lines: OrderLine[] = [];

    // DB products — atomic stock decrement
    for (const [productId, q] of dbItems) {
      const [p] = await tx.update(products).set({ stock: dsql`${products.stock} - ${q}` })
        .where(and(eq(products.id, productId), eq(products.active, true), gte(products.stock, q)))
        .returning({ name: products.name, price: products.price });
      if (!p) {
        const [x] = await tx.select({ name: products.name, stock: products.stock }).from(products).where(eq(products.id, productId));
        throw x ? new AppError(409, `Stok ${x.name} tidak cukup (sisa ${x.stock})`) : new AppError(404, `Produk ${productId} tidak ditemukan`);
      }
      lines.push({ productId, name: p.name, unitPrice: p.price, qty: q });
    }

    // Virtual GPT product — no DB stock touch
    if (gptQty > 0) {
      lines.push({
        productId: GPT_PRODUCT_ID,
        name: GPT_VIRTUAL_PRODUCT.name,
        unitPrice: GPT_VIRTUAL_PRODUCT.price,
        qty: gptQty,
      });
    }

    const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
    const { uniqueCode, totalAmount } = await reserveAmount(tx, id, subtotal, new Date(expiresAt.getTime() + RESERVATION_EXTRA_MS));
    const [o] = await tx.insert(orders).values({
      id, status: 'pending_payment', customer: input.customer, lines, subtotal, uniqueCode, totalAmount, expiresAt,
    }).returning();
    return o!;
  });

  await invalidateCatalog();
  return toOrder(row);
}

export async function getOrder(id: string): Promise<Order> {
  const [r] = await db.select().from(orders).where(eq(orders.id, id));
  if (!r) throw new AppError(404, 'Pesanan tidak ditemukan');
  return toOrder(r);
}

export async function getOrderView(id: string): Promise<Order> {
  const o = await getOrder(id);
  if (o.status === 'pending_payment' && qrisConfigured()) {
    o.payment.qrisDataUri = (await generateQris(o.payment.totalAmount)).dataUri;
  }
  return o;
}

export async function listOrders(limit = 100): Promise<Order[]> {
  return (await db.select().from(orders).orderBy(desc(orders.createdAt)).limit(limit)).map(toOrder);
}

export async function markPaid(orderId: string, claim?: { transactionId: string; paidAt: number }): Promise<Order> {
  const paid = await db.transaction(async (tx) => {
    if (claim) {
      const c = await tx.insert(settlementClaims)
        .values({ transactionId: claim.transactionId, orderId, paidAt: new Date(claim.paidAt) })
        .onConflictDoNothing().returning({ id: settlementClaims.transactionId });
      if (!c.length) return false;
    }
    const u = await tx.update(orders).set({ status: 'paid', paidAt: new Date() })
      .where(and(eq(orders.id, orderId), eq(orders.status, 'pending_payment'))).returning({ id: orders.id });
    return u.length > 0;
  });
  if (paid) await enqueueFulfillment(orderId);
  return getOrder(orderId);
}

export async function sweepExpired(): Promise<number> {
  const cutoff = new Date(Date.now() - EXPIRE_GRACE_MS);
  const n = await db.transaction(async (tx) => {
    const dead = await tx.update(orders).set({ status: 'expired' })
      .where(and(eq(orders.status, 'pending_payment'), lt(orders.expiresAt, cutoff))).returning({ lines: orders.lines });
    for (const o of dead)
      for (const l of o.lines) {
        if (l.productId === GPT_PRODUCT_ID) continue; // virtual — no DB stock to restore
        await tx.update(products).set({ stock: dsql`${products.stock} + ${l.qty}` }).where(eq(products.id, l.productId));
      }
    return dead.length;
  });
  if (n) await invalidateCatalog();
  return n;
}
