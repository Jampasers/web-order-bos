import dotenv from 'dotenv';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';

function findEnv(): string | undefined {
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    const p = join(dir, '.env');
    if (existsSync(p)) return p;
    if (dirname(dir) === dir) return undefined;
  }
}
dotenv.config({ path: findEnv(), quiet: true });

const schema = z
  .object({
    DATABASE_URL: z.string().default('postgres://shop:shop@localhost:5432/shop'),
    REDIS_URL: z.string().default('redis://localhost:6379'),
    PAYMENT_MODE: z.enum(['mock', 'qris']).default('mock'),
    ORDER_TTL_MINUTES: z.coerce.number().int().min(1).default(15),
    ADMIN_API_KEY: z.string().default('dev-admin-key'),
    ALLOWED_ORIGIN: z.string().default('http://localhost:5173'),
    QRIS_STATIC_PAYLOAD: z.string().optional(),
    QRIS_IMAGE_PATH: z.string().optional(),
    GOPAY_MERCHANT_ID: z.string().optional(),
    GOJEK_EMAIL: z.string().optional(),
    GOJEK_PASSWORD: z.string().optional(),
    // --- GPT API (gpt.dankastur.com) ---
    GPT_API_URL: z.string().default('https://gpt.dankastur.com'),
    GPT_API_KEY: z.string().default(''),
  })
  .superRefine((v, ctx) => {
    if (v.PAYMENT_MODE !== 'qris') return;
    const need = (ok: unknown, msg: string) => ok || ctx.addIssue({ code: 'custom', message: msg });
    need(v.QRIS_STATIC_PAYLOAD || v.QRIS_IMAGE_PATH, 'QRIS_STATIC_PAYLOAD atau QRIS_IMAGE_PATH wajib diisi');
    need(v.GOPAY_MERCHANT_ID && v.GOJEK_EMAIL && v.GOJEK_PASSWORD, 'GOPAY_MERCHANT_ID, GOJEK_EMAIL, GOJEK_PASSWORD wajib diisi');
  });

export const env = schema.parse(process.env);
