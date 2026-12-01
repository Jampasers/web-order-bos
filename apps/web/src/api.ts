import type { CreateOrderInput, Order, Product } from '@shop/shared';

const BASE = import.meta.env.VITE_API_URL ?? '/api';

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, { ...init, headers: { 'content-type': 'application/json', ...init?.headers } });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error ?? 'Terjadi kesalahan', res.status);
  return data as T;
}

export const api = {
  products: () => req<Product[]>('/products'),
  order: (id: string) => req<Order>(`/orders/${id}`),
  createOrder: (body: CreateOrderInput) => req<Order>('/orders', { method: 'POST', body: JSON.stringify(body) }),
  simulatePay: (orderId: string) => req<Order>('/payments/simulate', { method: 'POST', body: JSON.stringify({ orderId }) }),
};
