// Membuat tabel + seed produk. Jalankan: npm run db:setup
import { sql as raw } from 'drizzle-orm';
import { db, sql } from './client';
import { products } from './schema';

await db.execute(raw`
  CREATE TABLE IF NOT EXISTS products (
    id text PRIMARY KEY, name text NOT NULL, description text NOT NULL DEFAULT '',
    price integer NOT NULL CHECK (price > 0), stock integer NOT NULL CHECK (stock >= 0),
    category text NOT NULL DEFAULT '', active boolean NOT NULL DEFAULT true
  );
  CREATE TABLE IF NOT EXISTS orders (
    id text PRIMARY KEY, status text NOT NULL, customer jsonb NOT NULL, lines jsonb NOT NULL,
    subtotal integer NOT NULL, unique_code integer NOT NULL, total_amount integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
    paid_at timestamptz, fulfilled_at timestamptz, deliveries jsonb NOT NULL DEFAULT '[]'
  );
  CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (status, expires_at);
  CREATE TABLE IF NOT EXISTS payment_amounts (
    amount integer PRIMARY KEY, order_id text NOT NULL, expires_at timestamptz NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settlement_claims (
    transaction_id text PRIMARY KEY, order_id text NOT NULL, paid_at timestamptz NOT NULL,
    claimed_at timestamptz NOT NULL DEFAULT now()
  );
`);

await db.insert(products).values([
  { id: 'pulsa-25', name: 'Pulsa 25.000', description: 'Semua operator, masuk dalam hitungan detik.', price: 26500, stock: 200, category: 'Pulsa' },
  { id: 'data-10gb', name: 'Paket Data 10 GB', description: 'Berlaku 30 hari, semua jaringan.', price: 54000, stock: 80, category: 'Paket Data' },
  { id: 'token-50', name: 'Token Listrik 50.000', description: 'Kode token dikirim langsung ke halaman pesanan.', price: 52500, stock: 120, category: 'PLN' },
  { id: 'game-100', name: 'Voucher Game 100.000', description: 'Kode voucher sekali pakai.', price: 98000, stock: 40, category: 'Game' },
  { id: 'premium-1m', name: 'Akun Premium 1 Bulan', description: 'Aktivasi otomatis setelah pembayaran.', price: 39000, stock: 15, category: 'Langganan' },
]).onConflictDoNothing();

console.log('DB siap.');
await sql.end();
