import { Worker } from 'node:worker_threads';

export const inThread = workerData => new Promise((done, fail) => {
  const w = new Worker(new URL('./gameWorker.js', import.meta.url), { workerData });
  w.once('message', done);
  w.once('error', fail);
});
// Points for bot a over 20 games against bot b, ten with each colour. A draw or a 300-turn game is half a point.
export async function score(a, b, budget) {
  const parts = await Promise.all([0, 5, 10, 15].map(from => inThread({ a, b, from, count: 5, budget }))), points = parts.flat();
  const total = points.reduce((x, y) => x + y, 0);
  process.stdout.write(`${a} v ${b}: ${total} of 20 (${points.join(' ')})\n`);
  return total;
}
