import { expect, test } from '@playwright/test';
import { drag, expectClean, expectFresh, GAME, handButton, hook, isPhone, open, openMenu, PASS, playMove, settled, startGame, tapCell, watchErrors } from './helpers.js';

const upTo = n => `1|MLP|${GAME.slice(0, n).join(';')}|`;
const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
const leave = async page => { await press(page, 'Menu'); await press(page, 'Leave game'); if (await page.getByRole('button', { name: 'Leave', exact: true }).isVisible()) await press(page, 'Leave'); };

test('three games in a row, start to finish, with nothing left over', async ({ page }) => {
  const errors = watchErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' }); // no animations, so three whole games stay quick
  await open(page);
  for (let game = 0; game < 3; game++) {
    await expectFresh(page);
    for (const t of GAME) await playMove(page, t);
    await expect(page.getByRole('heading', { name: / wins!/ })).toBeVisible();
    await expect(page.getByText("Black's queen is surrounded.")).toBeVisible();
    if (game === 1) { await press(page, 'Main menu'); expect(await hook(page, 'pieces')).toEqual([]); await startGame(page); } else await press(page, 'Play again');
    await settled(page);
  }
  await expectFresh(page);
  expect(errors).toEqual([]);
});

test('a new game clears whatever was going on in the last one', async ({ page }) => {
  await open(page);
  const messes = {
    'a bug picked up and a stack list open': async () => { await hook(page, 'load', upTo(14)); await settled(page); await tapCell(page, '0,0'); await expect(page.locator('.stack')).toBeVisible(); },
    'a bug from the tray half placed': async () => { await hook(page, 'load', upTo(2)); await settled(page); await handButton(page, 'wA').click(); expect((await hook(page, 'marks')).length).toBeGreaterThan(0); },
    'a bug still moving': async () => { await hook(page, 'load', '1|MLP||'); await settled(page); await handButton(page, 'wA').click(); await tapCell(page, '0,0'); if (isPhone(page)) await press(page, 'Confirm'); },
    'a pass about to happen': async () => { await hook(page, 'load', PASS); await expect(page.locator('.toast')).toBeVisible(); },
  };
  for (const [name, make] of Object.entries(messes)) {
    await test.step(name, async () => {
      await make();
      await leave(page);
      expect(await hook(page, 'pieces')).toEqual([]);
      await startGame(page);
      await page.waitForTimeout(1000); // longer than any move or pass takes
      await expectFresh(page);
    });
  }
  await test.step('a player who answers after the game is gone', async () => {
    await hook(page, 'slowPlayer');
    await leave(page);
    await startGame(page);
    expect(await page.evaluate(() => window.buzzkill.answer('wA1@0,0'))).toBe(false);
    await expectFresh(page);
  });
});

test('confirm move: see-through until confirmed', async ({ page }) => {
  await open(page);
  if (!isPhone(page)) { // off for a mouse until switched on
    await playMove(page, 'wS1@0,0');
    expect(await hook(page, 'text')).toBe('1|MLP|wS1@0,0|');
    await press(page, 'Menu');
    await press(page, 'Settings');
    await page.getByRole('switch', { name: 'Confirm each move' }).check();
    await press(page, 'Done');
  }
  await hook(page, 'load', upTo(12));
  await settled(page);
  await drag(page, 30, -50); // a tilted view
  const before = await hook(page, 'text');
  await tapCell(page, '-1,1'); // a white beetle that can climb onto 0,0
  for (const cell of ['0,0', '-1,0', '0,0']) { // onto a bug, onto another, and back
    await tapCell(page, cell);
    expect(await hook(page, 'ghost')).toMatchObject({ id: 'wB1', cell, alpha: 0.55 });
    expect(await hook(page, 'text')).toBe(before);
  }
  await press(page, 'Cancel');
  await expectClean(page);
  expect(await hook(page, 'ghost')).toBe(null);
  expect(await hook(page, 'text')).toBe(before);
  // A bug from the tray vanishes again when cancelled.
  await handButton(page, 'wS').click();
  await tapCell(page, (await hook(page, 'marks'))[0].cell);
  expect((await hook(page, 'ghost')).id).toBe('wS1');
  await press(page, 'Cancel');
  expect(await hook(page, 'pieces')).not.toContain('wS1');
  await tapCell(page, '-1,1');
  await tapCell(page, '0,0');
  await press(page, 'Confirm');
  await settled(page);
  expect(await hook(page, 'text')).toBe(upTo(13));
});

test('setup choices', async ({ page }) => {
  await openMenu(page);
  await expect(page.getByRole('button', { name: 'Play a Friend' })).toHaveCount(0);
  await press(page, 'Same Screen');
  for (const n of ['Mosquito', 'Ladybug', 'Pillbug']) await expect(page.getByRole('switch', { name: n })).toBeChecked();
  await page.getByRole('switch', { name: 'Ladybug' }).uncheck();
  await page.getByRole('radio', { name: 'Player 2' }).check();
  await press(page, 'Start game');
  await expect(page.getByText('Player 2 (White) to move')).toBeVisible();
  expect(await hook(page, 'text')).toBe('1|MP||');
  await expect(handButton(page, 'wL')).toHaveCount(0);
  await expect(handButton(page, 'wM')).toBeVisible();
  // Random gives both players a turn at White.
  const seen = new Set();
  await leave(page);
  await press(page, 'Same Screen');
  await page.getByRole('radio', { name: 'Random' }).check();
  for (const roll of [0.1, 0.9]) {
    await page.evaluate(r => { Math.random = () => r; }, roll);
    await press(page, 'Start game');
    seen.add(await page.locator('.status').textContent());
    await leave(page);
    await press(page, 'Same Screen');
  }
  expect([...seen].sort()).toEqual(['Player 1 (White) to move', 'Player 2 (White) to move']);
});

test('queen reminder, and resigning', async ({ page }) => {
  await open(page);
  await hook(page, 'load', '1||wA1@0,0;bA1@1,0;wA2@-1,0;bA2@2,0;wS1@-1,1;bS1@2,1|');
  await expect(page.getByText('(White) must place the queen now.')).toBeVisible();
  await expect(handButton(page, 'wA')).toBeDisabled();
  await expect(handButton(page, 'wQ')).toBeEnabled();
  await press(page, 'Menu');
  await press(page, 'Resign');
  await press(page, 'Keep playing');
  expect(await hook(page, 'result')).toBe(null);
  await press(page, 'Menu');
  await press(page, 'Resign');
  await press(page, 'Resign');
  expect(await hook(page, 'result')).toEqual({ winner: 'b', reason: 'resign', by: 'w' });
  await expect(page.getByText('(White) resigned.')).toBeVisible();
  expect(await hook(page, 'marks')).toEqual([]); // no queen was surrounded, so no ring
  // Resigning while a pass is pending ends the game right there.
  await hook(page, 'load', PASS);
  await press(page, 'Menu');
  await press(page, 'Resign');
  await press(page, 'Resign');
  await page.waitForTimeout(1000);
  expect(await hook(page, 'text')).toMatch(/resign:[wb]$/);
});

test('settings are remembered, and bad ones ignored', async ({ page }) => {
  await openMenu(page);
  await press(page, 'Settings');
  await page.getByRole('switch', { name: 'Sound' }).uncheck();
  await page.getByRole('switch', { name: 'Reduced motion' }).check();
  await page.getByRole('radio', { name: 'Low' }).check();
  await press(page, 'Done');
  await page.reload();
  await press(page, 'Settings');
  await expect(page.getByRole('switch', { name: 'Sound' })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: 'Reduced motion' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Low' })).toBeChecked();
  await page.evaluate(() => localStorage.setItem('buzzkill.settings', '{"sound":"<b>","graphics":7'));
  await page.reload();
  await press(page, 'Settings');
  await expect(page.getByRole('switch', { name: 'Sound' })).toBeChecked();
});

test('the controls fit and never sit on each other', async ({ page }) => {
  await open(page);
  await hook(page, 'load', upTo(12));
  await settled(page);
  const { width, height } = page.viewportSize(), boxes = [];
  for (const b of await page.locator('.hud button:visible').all()) boxes.push(await b.boundingBox());
  expect(boxes.length).toBe(18); // two trays of 8, Re-center, Menu
  for (const [i, a] of boxes.entries()) {
    expect(Math.min(a.width, a.height)).toBeGreaterThanOrEqual(44);
    expect(a.x >= 0 && a.y >= 0 && a.x + a.width <= width && a.y + a.height <= height).toBe(true);
    for (const b of boxes.slice(i + 1)) expect(a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5 || a.y + a.height <= b.y + 0.5 || b.y + b.height <= a.y + 0.5).toBe(true);
  }
  // Every bug sits in the open part of the screen.
  const top = await page.locator('.top').boundingBox(), bottom = await page.locator('.bottom').boundingBox();
  for (const cell of ['0,0', '-1,-2', '3,-1', '2,1']) {
    const p = await hook(page, 'screenPoint', cell);
    expect(p.y > top.y + top.height && p.y < bottom.y && p.x > 0 && p.x < width).toBe(true);
  }
});
