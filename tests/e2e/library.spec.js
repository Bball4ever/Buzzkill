import { expect, test } from '@playwright/test';
import { GAME, handButton, hook, open, openMenu, playMove, settled, startGame, tapCell, watchErrors } from './helpers.js';
import { meet } from './friends.js';

const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
const note = page => page.locator('.replay-note');
const rows = page => page.locator('.daily .open');
const ids = n => [...new Set(GAME.slice(0, n).map(t => t.split(/[@:]/)[0]))].sort();
const menu = async (page, name) => { await press(page, 'Menu'); await press(page, name); };

test('a finished game: watch it, find it in the library later, remove it', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page);
  for (const m of GAME) await playMove(page, m);
  await expect(page.getByRole('heading', { name: /wins!/ })).toBeVisible();
  await press(page, 'Watch replay');
  await expect(note(page)).toHaveText(`Move 0 of ${GAME.length} The start`);
  expect(await hook(page, 'pieces')).toEqual([]);
  await press(page, 'Next move');
  await settled(page);
  await expect(note(page)).toContainText('White placed: Ladybug');
  expect(await hook(page, 'pieces')).toEqual(ids(1));
  await press(page, 'Last move');
  await press(page, 'Back one move');
  await settled(page);
  expect(await hook(page, 'pieces')).toEqual(ids(GAME.length - 1));
  await press(page, 'Done');
  await expect(page.getByRole('heading', { name: /wins!/ })).toBeVisible();
  expect((await hook(page, 'marks')).map(m => m.kind)).toEqual(['ring']);
  // Later, after closing the page.
  await openMenu(page);
  await press(page, 'Game Library');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText(`${GAME.length} moves`);
  await rows(page).click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await settled(page);
  await expect(note(page)).toContainText('Move 2 of');
  await press(page, 'Done');
  await expect(rows(page)).toHaveCount(1); // watching doesn't add it again
  await page.getByRole('button', { name: /^Remove the game/ }).click();
  await press(page, 'Remove it');
  await expect(page.getByText('Games you finish are kept here')).toBeVisible();
  expect(errors).toEqual([]);
});

test('it plays by itself, and can be paused', async ({ page }) => {
  await openMenu(page);
  await hook(page, 'load', `1|MLP|${GAME.slice(0, 4).join(';')}|resign:w`);
  await press(page, 'Watch replay');
  await press(page, 'Play');
  await expect(note(page)).toContainText('Move 2 of 4');
  await press(page, 'Pause');
  await settled(page);
  const still = await note(page).textContent();
  await page.waitForTimeout(1500);
  await expect(note(page)).toHaveText(still);
  await press(page, 'Play');
  await expect(note(page)).toContainText('Move 4 of 4');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible(); // stopped at the end
  expect(await hook(page, 'pieces')).toEqual(ids(4));
});

test('looking back during a game changes nothing in it', async ({ page }) => {
  await open(page);
  for (const m of GAME.slice(0, 4)) await playMove(page, m);
  const before = await hook(page, 'text');
  await menu(page, 'Look back');
  await press(page, 'Back one move');
  await press(page, 'Back one move');
  await settled(page);
  expect(await hook(page, 'pieces')).toEqual(ids(2));
  await tapCell(page, '0,0'); // can be looked at, not moved
  await expect(page.locator('.tip')).toContainText('Ladybug:');
  expect(await hook(page, 'marks')).toEqual([]);
  await expect(handButton(page, 'wA')).toBeDisabled();
  await press(page, 'Done');
  expect(await hook(page, 'text')).toBe(before);
  expect(await hook(page, 'pieces')).toEqual(ids(4));
  await playMove(page, GAME[4]);
  // Leaving mid-replay leaves nothing behind.
  await menu(page, 'Look back');
  await press(page, 'Play');
  await menu(page, 'Leave game');
  await press(page, 'Leave');
  await startGame(page);
  await expect(page.locator('.replay')).toBeHidden();
  expect(await hook(page, 'pieces')).toEqual([]);
});

test("a friend's move brings you back, and a game they resign is kept by both", async ({ browser, page }) => {
  const { friend } = await meet(browser, page);
  await playMove(page, GAME[0]);
  await expect.poll(() => hook(friend, 'text')).toContain(GAME[0]);
  await settled(friend);
  await menu(page, 'Look back');
  await press(page, 'First move');
  expect(await hook(page, 'pieces')).toEqual([]);
  await playMove(friend, GAME[1]);
  await expect(page.locator('.replay')).toBeHidden();
  await settled(page);
  expect(await hook(page, 'pieces')).toEqual(ids(2));
  await menu(page, 'Look back');
  await menu(friend, 'Resign');
  await press(friend, 'Resign');
  await expect(page.getByRole('heading', { name: 'You win!' })).toBeVisible();
  await expect(page.locator('.replay')).toBeHidden();
  for (const [p, name, how] of [[page, 'Finn', 'You won'], [friend, 'Hana', 'You lost']]) {
    await press(p, 'Main menu');
    await press(p, 'Game Library');
    await expect(rows(p)).toHaveCount(1);
    await expect(rows(p)).toContainText(name + how);
    await rows(p).click();
    await expect(p.locator('.bottom .name')).toHaveText(p === page ? 'You (White)' : 'You (Black)');
    await expect(p.locator('.top .name')).toHaveText(p === page ? 'Finn (Black)' : 'Hana (White)');
  }
});

test('damaged and hostile entries do no harm', async ({ page }) => {
  await openMenu(page);
  await page.evaluate(() => localStorage.setItem('buzzkill.library', JSON.stringify([null, 5, { id: 'x' },
    { id: 'a', kind: 'bot', at: 1, mine: 'w', names: { w: 'You', b: '<img src=x>' }, text: '1||wA1@5,5|', end: { winner: 'w', reason: 'resign', by: 'b' } }])));
  await press(page, 'Game Library');
  await expect(rows(page)).toHaveCount(1);
  await expect(page.locator('.page img')).toHaveCount(0);
  await rows(page).click();
  await expect(page.getByRole('heading', { name: "This game can't be opened" })).toBeVisible();
});
