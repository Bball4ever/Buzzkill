// Two people in two browsers, for the online tests.
import { expect, test } from '@playwright/test';
import { hook, isPhone, settled } from './helpers.js';

export const WAIT = { timeout: 30_000 };
export const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
export const H = '0'.repeat(16);
const extra = [];
test.afterEach(async () => { while (extra.length) await extra.pop().close(); });

// Another person: a browser of their own, and the other size of screen.
export async function person(browser, page) {
  const b = await browser.browserType().launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  extra.push(b);
  const phone = !isPhone(page);
  return (await b.newContext({ baseURL: 'http://localhost:4173/Buzzkill/', ...(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } }) })).newPage();
}
export async function invite(page, { name = 'Hana', white = 'You', time = 'No limit', port = 9100, more = '' } = {}) {
  await page.goto(`./?test&net=${port}${more}`);
  await press(page, 'Play a Friend');
  const someoneNew = page.getByRole('button', { name: 'Invite someone new' }); // there once they have played anyone
  if (await someoneNew.isVisible()) await someoneNew.click();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('radio', { name: white }).check();
  await page.getByRole('radio', { name: time, exact: true }).check();
  await press(page, 'Make a link');
  return page.getByLabel('Game link').inputValue();
}
export async function join(page, link, name = 'Finn') {
  await page.goto(link);
  await page.getByLabel('Your name').fill(name);
  await press(page, 'Join');
}
export async function started(...pages) { // and when it doesn't start, say what everyone was looking at
  const t0 = Date.now();
  await Promise.all(pages.map(p => p.locator('.hud').waitFor(WAIT).catch(() => {})));
  const seen = await Promise.all(pages.map(async p => (await p.locator('.hud').isVisible() ? 'in the game' : await p.locator('.page').innerText())));
  expect(seen, `after ${Date.now() - t0} ms, with ${JSON.stringify(await Promise.all(pages.map(p => hook(p, 'line'))))}`).toEqual(pages.map(() => 'in the game'));
  for (const p of pages) await settled(p);
}
export async function meet(browser, page, names = {}) {
  const friend = await person(browser, page), outside = [];
  for (const p of [page, friend]) for (const e of ['request', 'websocket']) p.on(e, r => { if (!/^(data|blob):/.test(r.url()) && !['localhost', '127.0.0.1'].includes(new URL(r.url()).hostname)) outside.push(r.url()); });
  const link = await invite(page, { name: names.host, more: names.more, time: names.time });
  await expect(page.getByText('Waiting for your friend')).toBeVisible(WAIT);
  await join(friend, link, names.friend);
  await started(page, friend);
  return { friend, link, outside };
}
export const sameBoards = async (a, b, moves, end = '') => {
  for (const p of [a, b]) { await expect.poll(() => hook(p, 'text'), WAIT).toBe(`1|MLP|${moves.join(';')}|${end}`); await settled(p); }
};
