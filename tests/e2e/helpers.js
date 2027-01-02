import { expect } from '@playwright/test';

export const hook = (page, name, ...args) => page.evaluate(([n, a]) => window.buzzkill[n](...a), [name, args]);
export const settled = page => page.waitForFunction(() => window.buzzkill.settled(), null, { timeout: 20_000 });

// Fails the test on any console error.
export function watchErrors(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  return errors;
}
const NAMES = { Q: 'Queen', B: 'Beetle', S: 'Spider', G: 'Grasshopper', A: 'Ant', M: 'Mosquito', L: 'Ladybug', P: 'Pillbug' };
const SIDES = { w: 'White', b: 'Black' };
export const isPhone = page => page.viewportSize().width < 600;
export async function openMenu(page) {
  await page.goto('./?test');
  await page.waitForFunction(() => window.buzzkill);
  await expect(page.locator('#loading')).toHaveCount(0);
}
export async function startGame(page) { // from the main menu
  await page.getByRole('button', { name: 'Same Screen' }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await settled(page);
}
export async function open(page) {
  await openMenu(page);
  await startGame(page);
}
// A bug in a side's tray: handButton(page, 'wA')
export const handButton = (page, kind) => page.getByRole('group', { name: `${SIDES[kind[0]]} bugs in hand` }).getByRole('button', { name: new RegExp(`^${SIDES[kind[0]]} ${NAMES[kind[1]]},`) });
export const split = text => (text.includes('@') ? [text.split('@')[0], null, text.split('@')[1]] : [text.slice(0, text.indexOf(':')), ...text.split(':')[1].split('>')]);
// Make a move by hand. On a phone that includes pressing Confirm, which is on by default there.
export async function playMove(page, text) {
  const [id, from, to] = split(text);
  if (from) await tapCell(page, from);
  else await handButton(page, id).click();
  await tapCell(page, to);
  if (isPhone(page)) await page.getByRole('button', { name: 'Confirm' }).click();
  await settled(page);
}
// A 17-turn game with a throw and stacks, ending with black's queen surrounded.
export const GAME = 'wL@0,0;bM@1,0;wB1@-1,1;bP@2,-1;wA1@-1,0;bQ@2,0;wQ@-1,-1;bB1@2,1;wG1@0,-1;bP:2,-1>1,1;wP@-1,-2;bG1@3,-1;wB1:-1,1>0,0;bB2@2,-1;wA1:-1,0>0,-3;bL@4,-1;wA1:0,-3>3,0'.split(';');
// White's beetle covers black's, and black has nothing left to do.
export const PASS = '1||wB1@0,0;bB1@1,-1;wB2@-1,0;bQ@1,-2;wQ@-1,-1;bQ:1,-2>0,-1;wB1:0,0>1,-1|';
// A brand new game, with nothing left over from the last one.
export async function expectFresh(page) {
  await expectClean(page);
  expect(await hook(page, 'pieces')).toEqual([]);
  expect(await hook(page, 'ghost')).toBe(null);
  expect(await hook(page, 'cursor')).toBe(null);
  expect(await hook(page, 'last')).toEqual([]);
  expect(await hook(page, 'party')).toBe(false);
  await expect(page.locator('.confetti')).toBeHidden();
  expect(await hook(page, 'text')).toBe('1|MLP||');
  for (const s of ['.notice', '.toast', '.speech', '.stack', '.confirm', '.tip', '.winner', 'dialog']) await expect(page.locator(s)).toBeHidden();
  await expect(page.getByText('Turn 1', { exact: true })).toBeVisible();
  await expect(page.getByText('Queen in hand')).toHaveCount(2);
  await expect(page.locator('.count')).toHaveText([...'12233111', ...'12233111']);
}
export const press = (page, x, y) => (isPhone(page) ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
export async function drag(page, dx, dy) {
  const { width, height } = page.viewportSize(), x = width / 2, y = height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
}
// Tap a cell the way a person would: where it is on screen, turning the view if something is in the way.
export async function tapCell(page, cell) {
  for (let i = 0; i < 8; i++) {
    const p = await hook(page, 'screenPoint', cell);
    const clear = await page.evaluate(([c, x, y]) => document.elementFromPoint(x, y)?.tagName === 'CANVAS' && window.buzzkill.cellAt(x, y) === c, [cell, p.x, p.y]);
    if (clear) return press(page, p.x, p.y);
    await drag(page, i % 2 ? 60 : 0, i % 2 ? 0 : 50);
  }
  throw new Error(`could not reach ${cell}`);
}
export const sorted = list => list.map(m => `${m.cell} ${m.kind}`).sort();
export const expectClean = async page => {
  expect(await hook(page, 'marks')).toEqual([]);
  expect(await hook(page, 'lifted')).toEqual([]);
};
