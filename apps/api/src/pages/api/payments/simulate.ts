import { AppError, env, markPaid } from '@shop/core';
import { z } from 'zod';
import { handle, json } from '../../../lib/http';

// Hanya aktif saat PAYMENT_MODE=mock. Di mode qris, pembayaran dicocokkan otomatis oleh worker.
export const POST = handle(async ({ request }) => {
  if (env.PAYMENT_MODE !== 'mock') throw new AppError(404, 'Not found');
  const { orderId } = z.object({ orderId: z.string() }).parse(await request.json());
  return json(await markPaid(orderId));
});
