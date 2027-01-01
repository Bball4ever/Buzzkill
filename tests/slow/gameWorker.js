// Runs part of a slow job in its own thread.
import { parentPort, workerData } from 'node:worker_threads';
import { BOTS } from '../../src/config.js';
import { botSide, playGame } from './games.js';
import { measure } from './style.js';

const { job, a, b, from, count, budget } = workerData;
if (job === 'style') parentPort.postMessage(measure(a, count));
else {
  const [A, B] = [a, b].map(id => BOTS.find(x => x.id === id)), me = botSide(A, A.thinkMs * budget), foe = botSide(B, B.thinkMs * budget), points = [];
  for (let g = from; g < from + count; g++) { // even games: a plays White
    const white = g % 2 === 0, r = playGame(white ? { w: me, b: foe } : { w: foe, b: me }, g + 1);
    points.push(r === (white ? 'w' : 'b') ? 1 : r === 'draw' || r === 'cap' ? 0.5 : 0);
  }
  parentPort.postMessage(points);
}
