# Lapak Kilat: auto-order e-commerce

Monorepo npm workspaces. Stack: **React + Vite + TypeScript** (web), **Astro SSR** (API), **PostgreSQL + Drizzle**, **Redis + BullMQ**, **zod**.

| Paket | Isi |
|---|---|
| `apps/web` | React 19 + Vite: katalog, keranjang, checkout, halaman pesanan dengan QRIS + status live |
| `apps/api` | Astro (adapter Node): endpoint `/api/*`, tipis, semua logika ada di `@shop/core` |
| `apps/worker` | Proses terpisah: polling pembayaran QRIS, worker BullMQ (fulfillment), sweep pesanan kedaluwarsa |
| `packages/core` | Domain logic: DB (Drizzle), Redis, orders, pembayaran QRIS/GoPay Merchant, queue, watcher |
| `packages/shared` | Tipe + skema zod yang dipakai web, api, core |

## Jalankan

```bash
npm install
cp .env.example .env
npm run infra          # postgres + redis via docker compose
npm run db:setup       # buat tabel + seed produk
npm run dev            # web :5173, api :4321, worker
```

Buka http://localhost:5173. Default `PAYMENT_MODE=mock`: di halaman pesanan ada tombol **Simulasi bayar**.

## Alur auto-order

1. `POST /api/orders` (rate limit Redis 10/menit/IP). Dalam satu transaksi Postgres: stok dikurangi atomik (`UPDATE ... WHERE stock >= qty`), harga dihitung server, **kode unik 1..999** dicadangkan supaya nominal final (harga + kode) tidak sama dengan pesanan aktif lain.
2. Halaman pesanan menampilkan **QRIS dinamis** (dari QRIS statis merchant) dengan nominal tepat.
3. Worker polling settlement GoPay Merchant tiap 5 detik. Cocok bila: QRIS + SETTLEMENT, nominal sama persis, waktu bayar dalam masa berlaku pesanan. Satu `transactionId` hanya bisa diklaim sekali (`settlement_claims`).
4. Pesanan jadi `paid` → job BullMQ `fulfillment` (`jobId` = id pesanan, retry 5x exponential backoff) → `fulfilled` + kode terkirim.
5. Pesanan yang tidak dibayar kedaluwarsa (default 15 menit + toleransi 2 menit), stok dikembalikan.

Pola pembayaran ini mengikuti modul `Payment/` di repo Jampasers/bot-tele (QRIS dinamis + GoPay Merchant settlement), dengan kode unik, klaim settlement, dan lock Redis ditambahkan.

## Mode QRIS (production)

Isi di `.env`: `PAYMENT_MODE=qris`, `QRIS_STATIC_PAYLOAD` (atau `QRIS_IMAGE_PATH`), `GOPAY_MERCHANT_ID`, `GOJEK_EMAIL`, `GOJEK_PASSWORD`.

Catatan penting:
- Client GoBiz ini memakai **API tidak resmi**. Bisa berubah/diblokir sewaktu-waktu dan bisa melanggar ketentuan layanan. Pakai akun khusus, simpan kredensial hanya di `.env`/secret manager.
- Pelanggan harus membayar **nominal persis** (termasuk kode unik). Pembayaran dengan nominal lain tidak akan terdeteksi otomatis.
- Pembayaran yang masuk setelah pesanan kedaluwarsa tidak dicocokkan; tangani manual (refund/buat ulang).
- Untuk gateway resmi (Midtrans/Xendit/Tripay), ganti `packages/core/src/payment` dan `watcher.ts` dengan webhook.

## Hal yang perlu dilengkapi

- `packages/core/src/fulfillment.ts`: sambungkan ke API supplier (sekarang kode dummy).
- Auth admin yang proper (sekarang `x-admin-key`), migrasi pakai `drizzle-kit` bila skema mulai sering berubah.
- Notifikasi (email/WA/Telegram) setelah `fulfilled`, dan alert untuk job fulfillment yang gagal total.
