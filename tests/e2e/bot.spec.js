import { expect, test } from '@playwright/test';
import { drag, expectFresh, handButton, hook, isPhone, openMenu, settled, tapCell, watchErrors } from './helpers.js';

const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
async function start(page, white) {
  await openMenu(page);
  await press(page, 'Play a Bot');
  await page.getByRole('radio', { name: white }).check();
  await press(page, 'Start game');
}
const plies = async page => (await hook(page, 'text')).split('|')[2].split(';').filter(Boolean).length;

test('a game against a bot', async ({ page }) => {
  const errors = watchErrors(page);
  await start(page, 'You');
  for (let turn = 0; turn < 4; turn++) {
    await settled(page);
    const move = (await hook(page, 'moves')).find(m => m.from === null && (turn < 1 || m.id === 'wQ' || turn > 1));
    await handButton(page, move.id).click();
    await tapCell(page, move.to);
    if (isPhone(page)) await press(page, 'Confirm');
    await expect(page.getByText('is thinking')).toBeVisible();
    // The view answers while the bot thinks, and the bot's bugs are not yours to move.
    const { alpha } = await hook(page, 'camera');
    await drag(page, 40, 0);
    expect((await hook(page, 'camera')).alpha).not.toBe(alpha);
    await expect(handButton(page, 'bA')).toBeDisabled();
    await expect.poll(() => plies(page), { timeout: 15_000 }).toBe(turn * 2 + 2);
    const { lastMs, thinkMs } = await hook(page, 'bot');
    expect(lastMs).toBeLessThan(thinkMs + 300); // timed inside the worker, from the question to the answer
  }
  await expect(page.getByText('Your turn (White)')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the bot can go first, and leaving stops it at once', async ({ page }) => {
  await start(page, 'Bot');
  await expect.poll(() => plies(page), { timeout: 15_000 }).toBe(1);
  await expect(page.getByText('Your turn (Black)')).toBeVisible();
  // Your bugs are at the bottom whichever colour you are.
  const mine = await handButton(page, 'bA').boundingBox(), its = await handButton(page, 'wA').boundingBox();
  expect(mine.y).toBeGreaterThan(its.y);
  await settled(page);
  const move = (await hook(page, 'moves'))[0];
  await handButton(page, move.id).click();
  await tapCell(page, move.to);
  if (isPhone(page)) await press(page, 'Confirm');
  await expect(page.getByText('is thinking')).toBeVisible();
  expect(page.workers().length).toBe(1);
  await press(page, 'Menu');
  await press(page, 'Leave game');
  await press(page, 'Leave');
  await expect.poll(() => page.workers().length).toBe(0);
  await press(page, 'Same Screen');
  await press(page, 'Start game');
  await page.waitForTimeout(2000); // longer than the bot would have taken
  await expectFresh(page);
});

test('you can resign while the bot is thinking, and it is you who resigns', async ({ page }) => {
  await start(page, 'Bot');
  await press(page, 'Menu');
  await press(page, 'Resign');
  await press(page, 'Resign');
  expect(await hook(page, 'result')).toEqual({ winner: 'w', reason: 'resign', by: 'b' });
  await expect(page.getByRole('heading', { name: 'Bot wins!' })).toBeVisible();
  await expect.poll(() => page.workers().length).toBe(0);
});
