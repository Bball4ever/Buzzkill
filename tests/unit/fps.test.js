import { expect, it } from 'vitest';
import { watchSpeed } from '../../src/view/fps.js';

const run = (...parts) => { // [seconds, frames per second, is it drawing?]
  let calls = 0, now = 0;
  const tick = watchSpeed(() => calls++);
  for (const [seconds, fps, drawn = true] of parts) for (let i = 0; i < seconds * fps; i++) tick(now += 1000 / fps, drawn);
  return calls;
};
it('says so once after 5 slow seconds in a row', () => {
  expect(run([4, 20])).toBe(0);
  expect(run([7, 20])).toBe(1);
  expect(run([60, 20])).toBe(1);
  expect(run([60, 60])).toBe(0);
  expect(run([60, 31])).toBe(0);
  expect(run([4, 20], [2, 60], [4, 20])).toBe(0); // it recovered in between
});
it('an idle table or a sleeping tab is not slow', () => {
  expect(run([60, 10, false])).toBe(0);
  expect(run([60, 0.5])).toBe(0);
  expect(run([3, 20], [30, 60, false], [3, 20])).toBe(1); // but short slow spells add up across a pause
});
