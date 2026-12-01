import { z } from 'zod';

export type OrderStatus = 'pending_payment' | 'paid' | 'processing' | 'fulfilled' | 'cancelled' | 'expired';

export const ORDER_STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'pending_payment', label: 'Menunggu pembayaran' },
  { status: 'paid', label: 'Pembayaran diterima' },
  { status: 'processing', label: 'Pesanan diproses' },
  { status: 'fulfilled', label: 'Terkirim' },
];

export interface Product {
  id: string; name: string; description: string;
  price: number; stock: number; category: string; active: boolean;
}
export interface OrderLine { productId: string; name: string; unitPrice: number; qty: number }
export interface OrderPayment {
  mode: 'qris' | 'mock';
  baseAmount: number;   // total harga barang
  uniqueCode: number;   // kode unik 1..999 supaya nominal tiap pesanan berbeda
  totalAmount: number;  // nominal yang HARUS dibayar persis (baseAmount + uniqueCode)
  qrisDataUri?: string; // gambar QRIS dinamis (PNG data URI)
}
export interface Order {
  id: string; status: OrderStatus;
  customer: { name: string; email: string; phone: string };
  lines: OrderLine[]; subtotal: number; payment: OrderPayment;
  createdAt: string; expiresAt: string; paidAt?: string; fulfilledAt?: string;
  deliveries: string[]; // kode voucher / token hasil auto-fulfillment
}

export const CreateOrderInput = z.object({
  customer: z.object({
    name: z.string().trim().min(2, 'Nama minimal 2 karakter'),
    email: z.string().trim().email('Email tidak valid'),
    phone: z.string().trim().min(8, 'Nomor HP tidak valid').max(20),
  }),
  items: z.array(z.object({ productId: z.string(), qty: z.number().int().min(1).max(99) })).min(1).max(50),
});
export type CreateOrderInput = z.infer<typeof CreateOrderInput>;
