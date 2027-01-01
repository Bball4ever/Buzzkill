import { expect, test } from '@playwright/test';
import { steer } from '../../src/ui/steer.js';
import { GAME, expectClean, expectFresh, handButton, hook, open, openMenu, playMove, press, settled, split, startGame, watchErrors } from './helpers.js';

const LAST = `1|MLP|${GAME.slice(0, -1).join(';')}|`; // one move before White wins
const loadLast = async page => { await hook(page, 'load', LAST); await settled(page); };
const key = (page, k) => page.keyboard.press(k);

// Move the ring to a cell with the arrows, by the shortest way a player could see.
async function steerTo(page, cell) {
  if (!await hook(page, 'cursor')) await key(page, 'ArrowUp');
  const marks = (await hook(page, 'marks')).map(m => m.cell), here = await hook(page, 'cursor');
  const cells = marks.length ? marks : await hook(page, 'occupied');
  const spot = async c => ({ cell: c, ...await hook(page, 'screenPoint', c) });
  const spots = await Promise.all(cells.map(spot)), at = new Map([...spots, await spot(here)].map(x => [x.cell, x]));
  const ways = new Map([[here, []]]);
  for (const [c, keys] of ways) for (const k of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
    const next = steer(at.get(c), k, spots);
    if (next && !ways.has(next)) ways.set(next, [...keys, k]);
  }
  expect(ways.has(cell), `a way to ${cell}`).toBe(true);
  for (const k of ways.get(cell)) await key(page, k);
  expect(await hook(page, 'cursor')).toBe(cell);
}

test('a whole game with the keyboard alone', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page), coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  await openMenu(page);
  await page.getByRole('button', { name: 'Same Screen' }).focus();
  await key(page, 'Enter');
  await page.getByRole('button', { name: 'Start game' }).focus();
  await key(page, 'Enter');
  await settled(page);
  await key(page, 'ArrowUp');
  await expect(page.getByText('Press Tab to reach your bugs')).toBeVisible();
  await key(page, 'Tab'); // Re-center, Menu, then the bugs in hand
  await expect(page.getByRole('button', { name: 'Re-center' })).toBeFocused();
  for (const [i, text] of GAME.entries()) {
    const [id, from, to] = split(text);
    if (from) { await steerTo(page, from); await key(page, 'Enter'); }
    else { await handButton(page, id).focus(); await key(page, 'Enter'); }
    await steerTo(page, to);
    await key(page, 'Enter');
    if (coarse) { // the same see-through step as with taps
      expect((await hook(page, 'ghost')).cell).toBe(to);
      await key(page, 'Enter');
    }
    await expect.poll(async () => (await hook(page, 'text')).split('|')[2].split(';').length).toBe(i + 1);
    expect(await hook(page, 'cursor')).toBe(null);
    await settled(page);
  }
  await expect(page.getByRole('heading', { name: /^Player [12] wins!$/ })).toBeVisible();
  expect(await hook(page, 'text')).toBe(`1|MLP|${GAME.join(';')}|`);
  expect(errors).toEqual([]);
});

test('Escape lets go, and Enter on a button only presses that button', async ({ page }) => {
  await open(page);
  await playMove(page, GAME[0]);
  await playMove(page, GAME[1]);
  await page.evaluate(() => localStorage.setItem('buzzkill.settings', '{"confirm":true}'));
  await page.reload();
  await startGame(page);
  await expectFresh(page);
  await handButton(page, 'wA').focus();
  await key(page, 'Enter');
  await steerTo(page, '0,0');
  await key(page, 'Enter');
  expect((await hook(page, 'ghost')).id).toBe('wA1');
  await page.getByRole('button', { name: 'Cancel' }).focus();
  await key(page, 'Enter');
  await expectClean(page);
  expect(await hook(page, 'text')).toBe('1|MLP||');
  await handButton(page, 'wA').focus();
  await key(page, 'Enter');
  await steerTo(page, '0,0');
  await key(page, 'Enter');
  await key(page, 'Escape');
  await expectClean(page);
  expect(await hook(page, 'ghost')).toBe(null);
  await key(page, 'Escape');
  expect(await hook(page, 'cursor')).toBe(null);
  await page.getByRole('button', { name: 'Menu' }).focus();
  await key(page, 'Enter');
  await key(page, 'ArrowUp'); // the table is out of reach while a panel is open
  expect(await hook(page, 'cursor')).toBe(null);
  await key(page, 'Escape');
  await expect(page.locator('dialog')).toHaveCount(0);
});

test('every kind of move has its sound, and Sound off means off', async ({ page }) => {
  await openMenu(page);
  expect(await hook(page, 'sounds')).toEqual([]); // nothing before the first tap
  await startGame(page);
  await hook(page, 'load', '1||wS1@0,0;bS1@1,0;wQ@-1,0;bQ@2,0;wG1@-2,0;bA1@3,0|');
  await settled(page);
  await playMove(page, 'wG1:-2,0>4,0');
  expect(await hook(page, 'sounds')).toEqual(['hop']);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Leave game' }).click();
  await page.getByRole('button', { name: 'Leave', exact: true }).click();
  await startGame(page);
  for (const m of GAME) await playMove(page, m);
  const heard = await hook(page, 'sounds');
  for (const s of ['clack', 'climb', 'throw']) expect(heard).toContain(s);
  expect(heard.length).toBe(GAME.length + 2);
  expect(heard.at(-1)).toBe('win');
  await hook(page, 'load', `1|MLP|${GAME.join(';')}|`); // a finished game being shown again is not news
  await settled(page);
  expect((await hook(page, 'sounds')).length).toBe(heard.length);
  expect(await hook(page, 'party')).toBe(false);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: 'Sound' }).uncheck();
  await page.getByRole('button', { name: 'Done' }).click();
  await loadLast(page);
  await playMove(page, GAME.at(-1));
  expect((await hook(page, 'sounds')).length).toBe(heard.length);
});

test('the winning moment: runs, can be skipped, and leaves nothing behind', async ({ page }) => {
  await openMenu(page);
  const win = async () => { await loadLast(page); const before = await hook(page, 'camera'); const last = playMove(page, GAME.at(-1)); await expect(page.locator('.confetti')).toBeVisible(); return { before, last }; };
  let { last } = await win();
  await last; // waits for the swing
  const turned = await hook(page, 'camera'), q = await hook(page, 'screenPoint', '2,0'), { width, height } = page.viewportSize();
  const [top, bottom] = [await page.locator('.top').boundingBox(), await page.locator('.bottom').boundingBox()];
  expect(q.x > 0 && q.x < width && q.y > top.height && q.y < height - bottom.height).toBe(true); // the trapped queen is in plain view
  await expect(page.locator('.confetti')).toBeHidden();
  expect(await hook(page, 'party')).toBe(false);
  ({ last } = await win());
  await press(page, width / 2, top.height + 60); // any tap skips it, and lands at the same view
  expect(await hook(page, 'party')).toBe(false);
  await expect(page.locator('.confetti')).toBeHidden();
  await last;
  const skipped = await hook(page, 'camera');
  expect(skipped.radius).toBeCloseTo(turned.radius, 0);
  ({ last } = await win());
  await page.getByRole('button', { name: 'Play again' }).click(); // one tap is enough, even in the middle of it
  await last;
  await settled(page);
  await expectFresh(page);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: 'Reduced motion' }).check();
  await page.getByRole('button', { name: 'Done' }).click();
  await loadLast(page);
  const { alpha } = await hook(page, 'camera');
  await playMove(page, GAME.at(-1));
  await expect(page.getByRole('heading', { name: /^Player [12] wins!$/ })).toBeVisible();
  await expect(page.locator('.confetti')).toBeHidden();
  expect((await hook(page, 'camera')).alpha).toBeCloseTo(alpha, 5);
});

test('Low graphics: no shadows, fewer pixels, remembered, and switched to by itself only once', async ({ page }) => {
  await open(page);
  const high = await hook(page, 'quality');
  expect(high.shadows).toBe(true);
  await hook(page, 'tooSlow');
  await expect(page.getByText('graphics are now on Low')).toBeVisible();
  const low = await hook(page, 'quality');
  expect(low.shadows).toBe(false);
  expect(low.width).toBeLessThan(high.width * 0.7);
  await page.reload();
  await startGame(page);
  expect(await hook(page, 'quality')).toEqual(low);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'High' }).check({ force: true });
  await page.getByRole('button', { name: 'Done' }).click();
  expect(await hook(page, 'quality')).toEqual(high);
  await page.reload();
  await startGame(page);
  await hook(page, 'tooSlow'); // the player has had their say
  expect(await hook(page, 'quality')).toEqual(high);
});

test('loading: a bar, under 5 MB, and a plain message when it fails', async ({ page }) => {
  let bytes = 0;
  const sizes = [];
  page.on('response', r => sizes.push(r.body().then(b => { bytes += b.length; }, () => {})));
  await page.route('**/assets/main-*.js', async route => { await new Promise(r => setTimeout(r, 700)); await route.continue(); });
  await page.goto('./', { waitUntil: 'commit' });
  await expect(page.getByRole('progressbar', { name: 'Loading' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play a Bot' })).toBeVisible();
  await expect(page.locator('#loading')).toHaveCount(0);
  await Promise.all(sizes);
  expect(bytes).toBeGreaterThan(500_000);
  expect(bytes).toBeLessThan(5_000_000);
  await page.unroute('**/assets/main-*.js');
  await page.route('**/assets/main-*.js', route => route.abort());
  await page.goto('./?again');
  await expect(page.getByText("The game couldn't load.")).toBeVisible();
  await page.unroute('**/assets/main-*.js');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Play a Bot' })).toBeVisible();
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto('./?blind');
  await expect(page.getByText("This browser can't draw 3D right now.")).toBeVisible();
});
