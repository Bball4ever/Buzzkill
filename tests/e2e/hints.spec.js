import { expect, test } from '@playwright/test';
import { GAME, PASS, handButton, hook, open, openMenu, playMove, settled, tapCell, watchErrors } from './helpers.js';

const tip = page => page.locator('.tip');

test('a tapped bug says how it moves, or why it cannot', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page);
  await handButton(page, 'wA').click();
  await expect(tip(page)).toHaveText('Ant: Moves as far as you like around the edge.');
  await handButton(page, 'wA').click(); // let go
  await expect(tip(page)).toBeHidden();
  await playMove(page, 'wA1@0,0');
  await playMove(page, 'bG1@1,0');
  await expect(tip(page)).toBeHidden();
  await tapCell(page, '0,0');
  await expect(tip(page)).toHaveText("Ant can't move: Your bugs can't move until your queen is down.");
  await tapCell(page, '1,0'); // the other side's
  await expect(tip(page)).toHaveText('Grasshopper: Jumps in a straight line over other bugs.');
  await playMove(page, 'wQ@-1,0');
  await playMove(page, 'bQ@2,0');
  await tapCell(page, '0,0');
  await expect(tip(page)).toHaveText("Ant can't move: Moving it would split the group.");
  // Tips off: reasons stay.
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Tips when you tap a bug').click();
  await page.getByRole('button', { name: 'Done' }).click();
  await handButton(page, 'wB').click();
  await expect(tip(page)).toBeHidden();
  await tapCell(page, '0,0');
  await expect(tip(page)).toContainText('split the group');
  expect(errors).toEqual([]);
});

test('the last move stays marked', async ({ page }) => {
  await open(page);
  expect(await hook(page, 'last')).toEqual([]);
  await playMove(page, GAME[0]);
  expect(await hook(page, 'last')).toEqual([{ cell: '0,0', kind: 'last' }]);
  await hook(page, 'load', PASS);
  await settled(page);
  expect(await hook(page, 'last')).toEqual([{ cell: '0,0', kind: 'trail' }, { cell: '1,-1', kind: 'last' }]);
});

test('taking a move back against a bot, never against a person', async ({ page }) => {
  await openMenu(page);
  const back = page.getByRole('button', { name: 'Take back my move' }), menu = page.getByRole('button', { name: 'Menu' });
  await hook(page, 'sitWithBot', GAME.slice(0, 2).join(';'));
  await settled(page);
  await menu.click();
  await back.click();
  await expect(page.locator('.toast')).toHaveText('Your last move was taken back.');
  expect(await hook(page, 'text')).toBe('1|MLP||');
  expect(await hook(page, 'pieces')).toEqual([]);
  expect(await hook(page, 'last')).toEqual([]);
  await menu.click();
  await expect(page.getByRole('button', { name: 'Resign' })).toBeVisible();
  await expect(back).toHaveCount(0); // nothing left to take back
  await page.getByRole('button', { name: 'Keep playing' }).click();
  await playMove(page, GAME[0]); // and the game goes on
  await menu.click();
  await expect(back).toHaveCount(0); // the bot's turn
  await page.getByRole('button', { name: 'Keep playing' }).click();
  await hook(page, 'load', `1|MLP|${GAME.slice(0, 2).join(';')}|`); // two people
  await menu.click();
  await expect(page.getByRole('button', { name: 'Resign' })).toBeVisible();
  await expect(back).toHaveCount(0);
});

test('a real bot carries on after a move is taken back', async ({ page }) => {
  await openMenu(page);
  await page.getByRole('button', { name: 'Play a Bot' }).click();
  await page.getByRole('button', { name: /Doug the Slug/ }).click();
  await page.getByRole('radio', { name: 'You' }).check();
  await page.getByRole('button', { name: 'Start game' }).click();
  await settled(page);
  const moves = async () => (await hook(page, 'text')).split('|')[2].split(';').filter(Boolean).length;
  for (let i = 0; i < 2; i++) {
    await playMove(page, GAME[0]);
    await expect.poll(moves, { timeout: 15_000 }).toBe(2);
    await settled(page);
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Take back my move' }).click();
    expect(await moves()).toBe(0);
  }
});
