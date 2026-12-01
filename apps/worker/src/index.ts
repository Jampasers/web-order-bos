import { env, redis, startFulfillmentWorker, sql, sweepExpired, watchPaymentsOnce } from '@shop/core';

const worker = startFulfillmentWorker();
let stopped = false;
let backoff = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

console.log(`[worker] jalan. PAYMENT_MODE=${env.PAYMENT_MODE}`);

// Loop utama: polling pembayaran QRIS (mode qris) + batalkan pesanan kedaluwarsa.
async function loop() {
  while (!stopped) {
    try {
      if (env.PAYMENT_MODE === 'qris') {
        const r = await watchPaymentsOnce();
        if (r?.matched) console.log(`[watcher] ${r.matched} pembayaran cocok`);
      }
      const n = await sweepExpired();
      if (n) console.log(`[sweep] ${n} pesanan kedaluwarsa, stok dikembalikan`);
      backoff = 0;
      await sleep(5_000);
    } catch (e) {
      backoff = Math.min(backoff ? backoff * 2 : 5_000, 60_000); // exponential backoff, maks 60 dtk
      console.error(`[worker] error, coba lagi ${backoff / 1000}s:`, (e as Error).message);
      await sleep(backoff);
    }
  }
}

async function shutdown() {
  stopped = true;
  await worker.close();
  await sql.end({ timeout: 5 });
  redis.disconnect();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
void loop();
