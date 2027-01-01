import { expect, test } from '@playwright/test';
import { GAME, hook, openMenu, playMove, settled, watchErrors } from './helpers.js';
import { WAIT, meet, press } from './friends.js';

const clock = (page, side) => page.getByRole('timer', { name: `${side}'s time` });

test('same screen with a time limit: clocks wait, run, warn and end the game', async ({ page }) => {
  const errors = watchErrors(page);
  await openMenu(page);
  await press(page, 'Same Screen');
  await expect(page.getByText('Take as long as you like.')).toBeVisible();
  await page.getByRole('radio', { name: '5 min' }).check();
  await expect(page.getByText('5 minutes each for the whole game')).toBeVisible();
  await press(page, 'Start game');
  await settled(page);
  for (const s of ['White', 'Black']) await expect(clock(page, s)).toHaveText('5:00');
  for (const m of GAME.slice(0, 2)) await playMove(page, m);
  await expect(clock(page, 'White')).toHaveText(/^4:5/);
  await expect(clock(page, 'Black')).toHaveText('5:00');
  await hook(page, 'setClock', 'w', 15_000);
  await expect(clock(page, 'White')).toHaveClass(/danger/);
  await playMove(page, GAME[2]);
  await hook(page, 'setClock', 'b', 500);
  await expect(page.getByText(/^Player [12] \(Black\) ran out of time\.$/)).toBeVisible();
  expect(await hook(page, 'result')).toEqual({ winner: 'w', reason: 'time', by: 'b' });
  await press(page, 'Play again'); // everything fresh
  await settled(page);
  for (const s of ['White', 'Black']) await expect(clock(page, s)).toHaveText('5:00');
  await press(page, 'Menu');
  await press(page, 'Leave game');
  await press(page, 'Leave');
  await press(page, 'Same Screen');
  await page.getByRole('radio', { name: 'No limit' }).check();
  await press(page, 'Start game');
  await settled(page);
  await expect(clock(page, 'White')).toBeHidden();
  expect(errors).toEqual([]);
});

test('a friend game with a time limit: both clocks agree, and time runs out for both', async ({ browser, page }) => {
  const { friend } = await meet(browser, page, { time: '10 min' });
  await playMove(page, GAME[0]);
  await playMove(friend, GAME[1]);
  await settled(page);
  await playMove(page, GAME[2]);
  await settled(friend);
  const [a, b] = await Promise.all([page, friend].map(p => hook(p, 'clock')));
  expect(a.w).toBeGreaterThan(600_000 - 20_000);
  expect(Math.abs(a.w - b.w)).toBeLessThan(1500);
  expect(Math.abs(a.b - b.b)).toBeLessThan(3000);
  await friend.reload(); // the time survives a refresh
  await expect(friend.locator('.hud')).toBeVisible(WAIT);
  await expect.poll(async () => (await hook(friend, 'clock'))?.b ?? 0, WAIT).toBeLessThan(600_000);
  await expect(page.locator('.notice')).toBeHidden(WAIT);
  await hook(friend, 'setClock', 'b', 300);
  for (const p of [page, friend]) await expect(p.getByText(/ran out of time/)).toBeVisible(WAIT);
  await expect(page.getByRole('heading', { name: 'You win!' })).toBeVisible();
  for (const p of [page, friend]) await press(p, 'Rematch');
  for (const p of [page, friend]) { await expect(p.locator('.winner')).toBeHidden(WAIT); await expect(clock(p, 'White')).toHaveText('10:00'); }
});
