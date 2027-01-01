import { expect, it } from 'vitest';
import { BOTS } from '../../src/config.js';
import { botSide, playGame, randomSide } from './games.js';

it('beats a random player in at least 19 of 20 games', () => {
  const bot = botSide(BOTS.at(-1), 3000), results = [];
  for (let g = 0; g < 20; g++) { // ten games with each colour
    const me = 'wb'[g % 2], other = randomSide(g + 1);
    const r = playGame(me === 'w' ? { w: bot, b: other } : { w: other, b: bot }, g + 1);
    results.push(r === me ? 'won' : r);
  }
  process.stdout.write(`bot v random: ${results.join(' ')}\n`);
  expect(results.filter(r => r === 'won').length).toBeGreaterThanOrEqual(19);
});
