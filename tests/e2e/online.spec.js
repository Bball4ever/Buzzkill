import { expect, test } from '@playwright/test';
import { GAME, expectClean, hook, isPhone, playMove, settled, startGame, watchErrors } from './helpers.js';

const WAIT = { timeout: 30_000 };
const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
const H = '0'.repeat(16);
const extra = [];
test.afterEach(async () => { while (extra.length) await extra.pop().close(); });

// Another person: a browser of their own, and the other size of screen.
async function person(browser, page) {
  const b = await browser.browserType().launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  extra.push(b);
  const phone = !isPhone(page);
  return (await b.newContext({ baseURL: 'http://localhost:4173/Buzzkill/', ...(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } }) })).newPage();
}
async function invite(page, { name = 'Hana', white = 'You', port = 9100 } = {}) {
  await page.goto(`./?test&net=${port}`);
  await press(page, 'Play a Friend');
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('radio', { name: white }).check();
  await press(page, 'Make a link');
  return page.getByLabel('Game link').inputValue();
}
async function join(page, link, name = 'Finn') {
  await page.goto(link);
  await page.getByLabel('Your name').fill(name);
  await press(page, 'Join');
}
async function meet(browser, page, names = {}) {
  const friend = await person(browser, page), outside = [];
  for (const p of [page, friend]) for (const e of ['request', 'websocket']) p.on(e, r => { if (!/^(data|blob):/.test(r.url()) && !['localhost', '127.0.0.1'].includes(new URL(r.url()).hostname)) outside.push(r.url()); });
  const link = await invite(page, { name: names.host });
  await expect(page.getByText('Waiting for your friend')).toBeVisible(WAIT);
  await join(friend, link, names.friend);
  for (const p of [page, friend]) { await expect(p.locator('.hud')).toBeVisible(WAIT); await settled(p); }
  return { friend, link, outside };
}
const sameBoards = async (a, b, moves) => {
  for (const p of [a, b]) { await expect.poll(() => hook(p, 'text'), WAIT).toBe(`1|MLP|${moves.join(';')}|`); await settled(p); }
};

test('two people in two browsers play a whole game', async ({ browser, page }) => {
  const errors = watchErrors(page), { friend, outside } = await meet(browser, page), friendErrors = watchErrors(friend);
  await expect(page.getByText('Finn (Black)')).toBeVisible();
  await expect(page.locator('.status')).toHaveText('Your turn (White)');
  await expect(friend.locator('.status')).toHaveText('Hana (White) to move');
  await expect(friend.locator('.bottom .name')).toHaveText('You (Black)'); // your own bugs are at the bottom
  for (let i = 0; i < GAME.length; i++) {
    await playMove(i % 2 ? friend : page, GAME[i]);
    if (i < GAME.length - 1) await sameBoards(page, friend, GAME.slice(0, i + 1));
  }
  await expect(page.getByRole('heading', { name: 'You win!' })).toBeVisible();
  await expect(friend.getByRole('heading', { name: 'Hana wins!' })).toBeVisible();
  expect(await hook(friend, 'text')).toBe(await hook(page, 'text'));
  await press(friend, 'Main menu'); // leaving afterwards doesn't touch the result
  await page.waitForTimeout(1500);
  await expect(page.getByRole('heading', { name: 'You win!' })).toBeVisible();
  await press(page, 'Main menu');
  await startGame(page); // nothing of the friend is left in the next game
  await expectClean(page);
  await expect(page.getByText('Finn')).toHaveCount(0);
  expect([...errors, ...friendErrors]).toEqual([]);
  expect(outside).toEqual([]); // nothing ever went to a public server
});

test('names are plain text, bad messages are ignored, and a third person is turned away', async ({ browser, page }) => {
  const { friend, link } = await meet(browser, page, { friend: '<b>Bad</b>' });
  await expect(page.getByText('<b>Bad</b> (Black)')).toBeVisible();
  await expect(page.locator('.hud b')).toHaveCount(0);
  await playMove(page, GAME[0]);
  await sameBoards(page, friend, GAME.slice(0, 1));
  const move = (n, text) => JSON.stringify({ type: 'move', round: 1, n, move: text, hash: H });
  await hook(friend, 'wire', move(1, 'bA1@30,30')); // illegal
  await settled(friend);
  await playMove(friend, GAME[1]);
  await sameBoards(page, friend, GAME.slice(0, 2));
  for (const bad of [move(2, GAME[2]), move(3, 'bA1@2,0'), 'junk', '{"type":"nope"}', '<img src=x>']) await hook(friend, 'wire', bad); // out of turn, and junk
  const third = await person(browser, page);
  await join(third, link, 'Third');
  await expect(third.getByRole('heading', { name: 'This game is full' })).toBeVisible(WAIT);
  await playMove(page, GAME[2]);
  await sameBoards(page, friend, GAME.slice(0, 3));
  // Resigning shows on both sides.
  await press(friend, 'Menu');
  await press(friend, 'Resign');
  await press(friend, 'Resign');
  await expect(friend.getByRole('heading', { name: 'Hana wins!' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'You win!' })).toBeVisible(WAIT);
});

test('a friend who closes their browser is noticed', async ({ browser, page }) => {
  const { friend } = await meet(browser, page);
  await playMove(page, GAME[0]);
  await friend.close();
  await expect(page.getByRole('heading', { name: 'Game stopped' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Finn left, or the connection dropped')).toBeVisible();
});

test('clear messages when it does not work out', async ({ browser, page }) => {
  const link = await invite(page);
  await expect(page.getByText('Waiting for your friend')).toBeVisible(WAIT);
  // A friend on another version of the game: both are told.
  const other = await person(browser, page);
  await other.route('**/assets/index-*.js', async route => {
    const r = await route.fetch(), body = await r.text(), changed = body.replace(/version:\s*([`"'])1\1/, 'version:"0"');
    expect(changed).not.toBe(body);
    await route.fulfill({ response: r, body: changed, headers: { ...r.headers(), 'cache-control': 'no-store' } });
  });
  await join(other, link);
  await expect(other.getByRole('heading', { name: 'You have different versions of the game' })).toBeVisible(WAIT);
  await expect(page.getByText('You have different versions of the game')).toBeVisible(WAIT);
  // The seat is still free for them once they refresh.
  await other.unroute('**/assets/index-*.js');
  await other.reload();
  await press(other, 'Join');
  await expect(page.locator('.hud')).toBeVisible(WAIT);
  // Nobody behind the link, and a mangled link.
  await other.goto('about:blank');
  await join(other, link.replace(/play=.*/, `play=${'x'.repeat(22)}`));
  await expect(other.getByRole('heading', { name: 'Nobody is waiting here' })).toBeVisible(WAIT);
  await other.goto('about:blank');
  await other.goto(link.slice(0, -5));
  await expect(other.getByRole('heading', { name: "This link isn't complete" })).toBeVisible(WAIT);
  // No matchmaking server.
  await other.goto('about:blank');
  await invite(other, { port: 9199 });
  await expect(other.getByText("Can't reach the matchmaking server")).toBeVisible(WAIT);
  await press(other, 'Cancel');
  await expect(other.getByRole('heading', { name: 'Buzzkill' })).toBeVisible();
});
