import { Redis } from 'ioredis';
import { env } from './env';

const g = globalThis as unknown as { __redis?: Redis };
/** Koneksi umum (cache, rate limit, lock). */
export const redis = (g.__redis ??= new Redis(env.REDIS_URL, { lazyConnect: false, maxRetriesPerRequest: 2 }));
/** BullMQ Worker mewajibkan maxRetriesPerRequest: null, jadi koneksinya dipisah. */
export const newQueueConnection = () => new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });

/** Rate limit sederhana (fixed window). Fail-open kalau Redis bermasalah. */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<boolean> {
  try {
    const k = `rl:${key}`;
    const n = await redis.incr(k);
    if (n === 1) await redis.expire(k, windowSec);
    return n <= limit;
  } catch { return true; }
}

/** Lock terdistribusi: hanya satu instance worker yang polling pembayaran. */
export async function acquireLock(name: string, ttlMs: number): Promise<boolean> {
  return (await redis.set(`lock:${name}`, '1', 'PX', ttlMs, 'NX')) === 'OK';
}
