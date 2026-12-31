import { expect, test } from '@playwright/test';
import * as ref from '../../src/rules/reference.js';
import { drag, expectClean, hook, open, press, settled, sorted, tapCell, watchErrors } from './helpers.js';

const NAMES = { Q: 'Queen', B: 'Beetle', S: 'Spider', G: 'Grasshopper', A: 'Ant', M: 'Mosquito', L: 'Ladybug', P: 'Pillbug' };
// A 17-turn game with a throw and stacks, ending with black's queen surrounded.
const GAME = 'wL@0,0;bM@1,0;wB1@-1,1;bP@2,-1;wA1@-1,0;bQ@2,0;wQ@-1,-1;bB1@2,1;wG1@0,-1;bP:2,-1>1,1;wP@-1,-2;bG1@3,-1;wB1:-1,1>0,0;bB2@2,-1;wA1:-1,0>0,-3;bL@4,-1;wA1:0,-3>3,0'.split(';');
// White's beetle covers black's, and black has nothing left to do.
const PASS = '1||wB1@0,0;bB1@1,-1;wB2@-1,0;bQ@1,-2;wQ@-1,-1;bQ:1,-2>0,-1;wB1:0,0>1,-1|';

const split = text => (text.includes('@') ? [text.split('@')[0], null, text.split('@')[1]] : [text.slice(0, text.indexOf(':')), ...text.split(':')[1].split('>')]);

test('a whole game by tapping', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page);
  for (const text of GAME) {
    const [id, from, to] = split(text);
    if (from) await tapCell(page, from);
    else await page.getByRole('button', { name: NAMES[id[1]], exact: true }).click();
    await tapCell(page, to);
    await settled(page);
    await expectClean(page);
  }
  expect(await hook(page, 'text')).toBe(`1|MLP|${GAME.join(';')}|`);
  expect(await hook(page, 'result')).toEqual({ winner: 'w', reason: 'queen' });
  await expect(page.getByText('White wins')).toBeVisible();
  expect(errors).toEqual([]);
});

// Every bug on every turn of that game: what the reference allows, set against the markers read back
// from the 3D scene. Split in three so the parts run side by side.
for (const part of [0, 1, 2]) {
  test(`every marked space matches the rules, part ${part + 1} of 3`, async ({ page }) => {
    const answers = ref.newGame('MLP');
    await open(page);
    for (let turn = 0; turn < GAME.length; turn++) {
      const legal = ref.legalMoves(answers), [id, , to] = split(GAME[turn]);
      if (turn % 3 === part) {
        expect(await hook(page, 'load', `1|MLP|${GAME.slice(0, turn).join(';')}|`)).toBe(true);
        await settled(page);
        const mine = await hook(page, 'moves');
        const check = async want => {
          const marks = await hook(page, 'marks'), where = `turn ${turn + 1}`;
          expect(marks.map(m => m.cell).sort(), where).toEqual(want.map(m => m.to).sort());
          const kinds = want.map(m => { const x = mine.find(y => y.id === m.id && y.to === m.to); return { cell: m.to, kind: x.by ? 'throw' : 'walk' }; });
          expect(sorted(marks), where).toEqual(sorted(kinds));
        };
        for (const [cell, stack] of answers.board) { // every top bug, whether it can go anywhere or not
          const top = stack.at(-1).id, want = legal.filter(m => m.id === top && m.from !== null);
          await tapCell(page, cell);
          await check(want);
          expect(await hook(page, 'lifted')).toEqual(want.length ? [top] : []);
          if (want.length) await tapCell(page, cell); // tap again to put it down
          await expectClean(page);
        }
        for (const [type, name] of Object.entries(NAMES)) {
          const want = legal.filter(m => m.from === null && m.id[1] === type), button = page.getByRole('button', { name, exact: true });
          if (!want.length) { await expect(button).toHaveCount(0); continue; }
          await button.click();
          await check(want);
          await button.click();
          await expectClean(page);
        }
      }
      ref.play(answers, legal.find(m => m.id === id && m.to === to));
    }
  });
}

test('stack list, cancelling, and starting over', async ({ page }) => {
  await open(page);
  expect(await hook(page, 'load', `1|MLP|${GAME.slice(0, 14).join(';')}|`)).toBe(true);
  await settled(page);
  // wB1 sits on wL at 0,0.
  await tapCell(page, '0,0');
  await expect(page.locator('.stack li')).toHaveText(['White Beetle', 'White Ladybug']);
  expect((await hook(page, 'marks')).length).toBeGreaterThan(0);
  await press(page, 30, page.viewportSize().height * 0.35); // bare table
  await expectClean(page);
  await expect(page.locator('.stack')).toBeHidden();
  // Start over with a bug picked up, then again in the middle of a move.
  await tapCell(page, '0,0');
  await page.getByRole('button', { name: 'New game' }).click();
  await expectClean(page);
  await expect(page.locator('.stack')).toBeHidden();
  expect(await hook(page, 'pieces')).toEqual([]);
  await page.getByRole('button', { name: 'Ant' }).click();
  await tapCell(page, '0,0');
  await page.getByRole('button', { name: 'New game' }).click();
  await page.waitForTimeout(1000); // longer than any move takes
  expect(await hook(page, 'pieces')).toEqual([]);
  expect(await hook(page, 'text')).toBe('1|MLP||');
  await expect(page.getByText('White to move')).toBeVisible();
});

test('a stuck player passes by itself, with a message', async ({ page }) => {
  await open(page);
  expect(await hook(page, 'load', PASS)).toBe(true);
  await expect(page.getByText('Black has no legal move. Turn passed.')).toBeVisible();
  await settled(page);
  expect(await hook(page, 'text')).toContain(';pass|');
  await expect(page.getByText('White to move')).toBeVisible();
  // A new game while a pass is pending must not be passed into.
  await hook(page, 'load', PASS);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.waitForTimeout(1200);
  expect(await hook(page, 'text')).toBe('1|MLP||');
  await expect(page.locator('.toast')).toBeHidden();
});

test('camera: turning, limits, zoom, pan and re-center', async ({ page }) => {
  await open(page);
  await hook(page, 'load', `1|MLP|${GAME.slice(0, 14).join(';')}|`);
  await settled(page);
  const start = await hook(page, 'camera'), look = () => hook(page, 'camera');
  await drag(page, 80, 0);
  expect((await look()).alpha).not.toBeCloseTo(start.alpha, 2);
  await expectClean(page); // a drag is not a tap
  for (const dy of [-700, -700, 700, 700]) {
    await drag(page, 0, dy);
    const c = await look();
    expect(c.y).toBeGreaterThan(1); // always above the table
    expect(c.beta).toBeGreaterThanOrEqual(0.05);
    expect(c.beta).toBeLessThanOrEqual(1.35);
  }
  if (page.viewportSize().width > 600) {
    await page.mouse.move(640, 400);
    await page.mouse.wheel(0, 500);
    await expect.poll(async () => (await look()).radius).toBeGreaterThan(start.radius + 1);
    const { x } = await look();
    await page.mouse.move(600, 400);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(300, 400, { steps: 4 });
    await page.mouse.up({ button: 'right' });
    expect(Math.abs((await look()).x - x)).toBeGreaterThan(1);
  } else { // real touch events: pinch apart zooms in, and lifting one finger first is neither a jump nor a tap
    const cdp = await page.context().newCDPSession(page), send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    const before = await look();
    await send('touchStart', [[150, 400]]);
    await send('touchStart', [[150, 400], [240, 400]]);
    for (let i = 1; i <= 5; i++) await send('touchMove', [[150 - i * 12, 400 + i * 10], [240 + i * 12, 400 + i * 10]]);
    await page.waitForTimeout(250); // touch moves arrive with the next frame
    const pinched = await look();
    expect(pinched.radius).toBeLessThan(before.radius * 0.7);
    await send('touchEnd', [[90, 450]]);
    await send('touchMove', [[190, 520]]);
    await send('touchEnd', []);
    await page.waitForTimeout(250);
    expect(await look()).toEqual(pinched);
    await expectClean(page);
    await send('touchStart', [[100, 400]]);
    for (let i = 1; i <= 4; i++) await send('touchMove', [[100 + i * 20, 400]]);
    await send('touchEnd', []);
    await page.waitForTimeout(250);
    expect((await look()).alpha).not.toBeCloseTo(pinched.alpha, 2);
  }
  await page.getByRole('button', { name: 'Re-center' }).click();
  await settled(page);
  const size = page.viewportSize();
  for (const cell of ['0,0', '-1,-2', '3,-1', '2,1']) {
    const p = await hook(page, 'screenPoint', cell);
    expect(p.x).toBeGreaterThan(0);
    expect(p.x).toBeLessThan(size.width);
    expect(p.y).toBeGreaterThan(40);
    expect(p.y).toBeLessThan(size.height - 40);
  }
});
