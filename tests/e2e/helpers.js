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
export async function open(page) {
  await page.goto('./?test');
  await page.waitForFunction(() => window.buzzkill);
  await settled(page);
}
export const press = (page, x, y) => (page.viewportSize().width < 600 ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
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
