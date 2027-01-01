import { beforeAll, expect, it } from 'vitest';
import { BOTS } from '../../src/config.js';
import { inThread } from './run.js';

const style = {};
beforeAll(async () => { // every bot plays Doug 20 times
  const queue = BOTS.map(b => b.id);
  await Promise.all([1, 2, 3].map(async () => { while (queue.length) { const id = queue.pop(); style[id] = await inThread({ job: 'style', a: id, count: 20 }); } }));
  process.stdout.write(Object.entries(style).map(([id, s]) => `${id}: ${Object.entries(s).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')}\n`).join(''));
});
const others = (id, k) => BOTS.filter(b => b.id !== id).map(b => style[b.id][k]);
it('Auntie Ant gets her ants out earlier than anyone', () => expect(style.ant.ants).toBeLessThan(Math.min(...others('ant', 'ants'))));
it('Beetle Bailiff sits on the enemy queen more often than anyone', () => expect(style.bailiff.onQueen).toBeGreaterThan(Math.max(...others('bailiff', 'onQueen'))));
it('Sir Hopsalot gets more grasshoppers beside the enemy queen than anyone', () => expect(style.hops.hoppers).toBeGreaterThan(Math.max(...others('hops', 'hoppers'))));
it('The Warden keeps more enemy bugs stuck than anyone', () => expect(style.warden.stuck).toBeGreaterThan(Math.max(...others('warden', 'stuck'))));
