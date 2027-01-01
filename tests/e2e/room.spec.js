import { expect, test } from '@playwright/test';
import { LINES } from '../../src/bots/lines.js';
import { GAME, hook, openMenu, settled } from './helpers.js';

const lines = x => (typeof x === 'string' ? [x] : Object.values(x).flatMap(lines));
const LONG = Object.values(LINES).flatMap(({ intro, ...said }) => (intro, lines(said))).reduce((a, b) => (b.length > a.length ? b : a)); // the longest thing any bot says
// Every empty space next to the group, by its own outline, must be clear of the trays, the speech bubble and the buttons.
async function covered(page) {
  return page.evaluate(() => {
    const b = window.buzzkill, taken = new Set(b.occupied()), around = new Set();
    for (const c of taken) { const [q, r] = c.split(',').map(Number); for (const [dq, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]]) { const n = `${q + dq},${r + dr}`; if (!taken.has(n)) around.add(n); } }
    if (!taken.size) around.add('0,0');
    const boxes = ['.top', '.bottom', '.speech', '.confirm', '.chat-open'].map(s => [s, document.querySelector(s)]).filter(([, e]) => e.offsetParent && e.offsetHeight).map(([s, e]) => [s, e.getBoundingClientRect()]);
    const out = [];
    for (const c of around) for (const p of b.outline(c)) {
      if (p.x < 0 || p.x > innerWidth) out.push(`${c} off the side`);
      for (const [s, r] of boxes) if (p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom) out.push(`${c} under ${s}`);
    }
    return [...new Set(out)];
  });
}
test('there is room to play all around the group, whatever is on screen', async ({ page }) => {
  await openMenu(page);
  for (const n of [0, 1, 2, 4, 7, 10, 13, 16]) {
    await hook(page, 'sitWithBot', GAME.slice(0, n).join(';'));
    await settled(page);
    await hook(page, 'showAll', LONG);
    await expect(page.locator('.speech')).toBeVisible();
    await expect(page.locator('.confirm')).toBeVisible();
    expect.soft(await covered(page), `after ${n} moves`).toEqual([]);
  }
});
