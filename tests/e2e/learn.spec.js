import { expect, test } from '@playwright/test';
import { expectFresh, handButton, hook, isPhone, openMenu, playMove, press, settled, startGame, tapCell, watchErrors } from './helpers.js';

const ANSWERS = ['wA1@0,0', 'wA1@-1,0', 'wQ@-1,2', 'wQ:-1,1>0,1', 'wA1:-1,0>1,1', 'wS1:-1,1>2,1', 'wG1:-1,0>3,0', 'wB1:-1,1>0,0', 'wL:-1,1>1,1', 'wM:-1,0>3,0', 'wQ:-1,0>0,1', null, 'wA1:0,-3>3,0'];
const click = (page, name) => page.getByRole('button', { name, exact: true }).click();

test('the whole tutorial, by hand', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = watchErrors(page), notice = page.locator('.notice');
  await openMenu(page);
  await click(page, 'Tutorial');
  for (const [i, answer] of ANSWERS.entries()) {
    await expect(page.getByText(`Lesson ${i + 1} of ${ANSWERS.length}`)).toBeVisible();
    await settled(page);
    // Everything that can light up is clear of the message and the trays.
    const box = await notice.boundingBox(), bottom = await page.locator('.bottom').boundingBox();
    for (const cell of await hook(page, 'occupied')) { const p = await hook(page, 'screenPoint', cell); expect(p.y, `lesson ${i + 1}, ${cell}`).toBeGreaterThan(box.y + box.height); expect(p.y).toBeLessThan(bottom.y); }
    if (answer) await playMove(page, answer);
    else await tapCell(page, '-1,0'); // the lesson where nothing may move
    if (i < ANSWERS.length - 1) { await expect(notice).toContainText('Well done!'); await click(page, 'Next'); }
  }
  await expect(page.getByRole('heading', { name: 'You win!' })).toBeVisible();
  await expect(notice).toBeHidden();
  await expect(page.getByRole('button', { name: 'Play again' })).toHaveCount(0);
  await click(page, 'Play a Bot');
  await expect(page.getByRole('heading', { name: 'Pick an opponent' })).toBeVisible();
  await expect(page.getByText('You won', { exact: false })).toHaveCount(0); // it doesn't count as a win against anyone
  expect(errors).toEqual([]);
});

test('a wrong answer can be tried again, and leaving clears everything', async ({ page }) => {
  await openMenu(page);
  await click(page, 'Tutorial');
  for (let i = 0; i < 3; i++) await click(page, 'Skip');
  await settled(page);
  await handButton(page, 'wG').click(); // legal, but not what this lesson is about
  const spot = (await hook(page, 'marks'))[0].cell;
  await tapCell(page, spot);
  if (isPhone(page)) await click(page, 'Confirm');
  await expect(page.getByText('This one is about the queen.')).toBeVisible();
  await settled(page);
  expect(await hook(page, 'marks')).toEqual([]);
  await click(page, 'Try again');
  await settled(page);
  await playMove(page, 'wQ:-1,1>-2,1');
  await expect(page.locator('.notice')).toContainText('Well done!');
  await click(page, 'Menu');
  await expect(page.getByRole('button', { name: 'Resign' })).toHaveCount(0);
  await click(page, 'Leave tutorial');
  await expect(page.getByRole('heading', { name: 'Buzzkill' })).toBeVisible();
  await startGame(page);
  await expectFresh(page);
  await expect(page.getByText('Tutorial')).toBeHidden();
});

test('How to Play: every bug, from the menu and in the middle of a game', async ({ page }) => {
  const errors = watchErrors(page);
  await openMenu(page);
  await click(page, 'How to Play');
  for (const name of ['Queen', 'Beetle', 'Spider', 'Grasshopper', 'Ant', 'Ladybug', 'Mosquito', 'Pillbug']) await expect(page.getByRole('heading', { name, exact: true })).toHaveCount(1);
  await expect(page.getByRole('img', { name: /^The ant can move to 12 spaces here$/ })).toBeVisible();
  const { width } = page.viewportSize();
  for (const b of await page.locator('.how-picture').all()) { const r = await b.boundingBox(); expect(r.x >= 0 && r.x + r.width <= width && r.height > 40).toBe(true); }
  await expect(page.getByRole('button', { name: 'Try the tutorial' })).toBeInViewport(); // always in reach
  await expect(page.getByRole('heading', { name: 'How to Play' })).toBeInViewport();
  await click(page, 'Back');
  await startGame(page);
  await playMove(page, 'wA1@0,0');
  await click(page, 'Menu');
  await click(page, 'How to Play');
  const box = page.locator('dialog');
  await expect(box.getByRole('heading', { name: 'The goal' })).toBeInViewport(); // starts at the top
  await expect(box.getByRole('button', { name: 'Back to the game' })).toBeInViewport();
  await press(page, 2, 2).catch(() => {});
  await click(page, 'Back to the game');
  await expect(box).toHaveCount(0);
  expect(await hook(page, 'text')).toBe('1|MLP|wA1@0,0|');
  await playMove(page, 'bA1@1,0');
  expect(errors).toEqual([]);
});
