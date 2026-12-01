import type { OrderLine } from '@shop/shared';
import { boolean, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

export const products = pgTable('products', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  price: integer('price').notNull(),
  stock: integer('stock').notNull(),
  category: text('category').notNull().default(''),
  active: boolean('active').notNull().default(true),
});

export const orders = pgTable('orders', {
  id: text('id').primaryKey(),
  status: text('status').notNull(),
  customer: jsonb('customer').$type<{ name: string; email: string; phone: string }>().notNull(),
  lines: jsonb('lines').$type<OrderLine[]>().notNull(),
  subtotal: integer('subtotal').notNull(),
  uniqueCode: integer('unique_code').notNull(),
  totalAmount: integer('total_amount').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  fulfilledAt: timestamp('fulfilled_at', { withTimezone: true }),
  deliveries: jsonb('deliveries').$type<string[]>().notNull().default([]),
});

// Satu nominal final (harga + kode unik) hanya boleh dipegang satu pesanan aktif.
export const paymentAmounts = pgTable('payment_amounts', {
  amount: integer('amount').primaryKey(),
  orderId: text('order_id').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

// Satu transaksi settlement hanya boleh diklaim sekali (anti double-credit).
export const settlementClaims = pgTable('settlement_claims', {
  transactionId: text('transaction_id').primaryKey(),
  orderId: text('order_id').notNull(),
  paidAt: timestamp('paid_at', { withTimezone: true }).notNull(),
  claimedAt: timestamp('claimed_at', { withTimezone: true }).notNull().defaultNow(),
});
