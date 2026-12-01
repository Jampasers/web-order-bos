import { Queue, Worker } from 'bullmq';
import { runFulfillment } from './fulfillment';
import { newQueueConnection } from './redis';

const g = globalThis as unknown as { __fq?: Queue };
const queue = () => (g.__fq ??= new Queue('fulfillment', { connection: newQueueConnection() }));

export const enqueueFulfillment = (orderId: string) =>
  queue().add('fulfill', { orderId }, {
    jobId: orderId, attempts: 5, backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: 1000, removeOnFail: false,
  });

export function startFulfillmentWorker() {
  const w = new Worker<{ orderId: string }>('fulfillment', (job) => runFulfillment(job.data.orderId), {
    connection: newQueueConnection(), concurrency: 5,
  });
  w.on('failed', (job, err) => console.error(`[fulfillment] ${job?.data.orderId} gagal (percobaan ${job?.attemptsMade}):`, err.message));
  return w;
}
