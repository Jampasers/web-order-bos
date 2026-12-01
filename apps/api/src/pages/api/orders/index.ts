import { AppError, createOrder, env, listOrders, rateLimit } from '@shop/core';
import { CreateOrderInput } from '@shop/shared';
import { handle, json } from '../../../lib/http';

export const POST = handle(async ({ request, clientAddress }) => {
  if (!(await rateLimit(`orders:${clientAddress}`, 10, 60))) throw new AppError(429, 'Terlalu banyak percobaan, coba lagi sebentar.');
  const input = CreateOrderInput.parse(await request.json());
  return json(await createOrder(input), 201);
});

// Daftar semua pesanan (admin).
export const GET = handle(async ({ request }) => {
  if (request.headers.get('x-admin-key') !== env.ADMIN_API_KEY) throw new AppError(401, 'Unauthorized');
  return json(await listOrders());
});
