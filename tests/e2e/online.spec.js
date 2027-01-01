import { expect, test } from '@playwright/test';
import { H, WAIT, invite, join, meet, person, press, sameBoards } from './friends.js';
import { GAME, expectClean, hook, playMove, settled, startGame, watchErrors } from './helpers.js';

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
  const move = (n, text) => JSON.stringify({ type: 'move', round: 1, n, move: text, hash: H, left: null });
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
  await expect(page.getByText('Finn is disconnected. Waiting for them to come back...')).toBeVisible({ timeout: 10_000 });
});

test('clear messages when it does not work out', async ({ browser, page }) => {
  const link = await invite(page);
  await expect(page.getByText('Waiting for your friend')).toBeVisible(WAIT);
  // A friend on another version of the game: both are told.
  const other = await person(browser, page);
  await other.route('**/assets/main-*.js', async route => {
    const r = await route.fetch(), body = await r.text(), changed = body.replace(/version:\s*([`"'])\d+\1/, 'version:"0"');
    expect(changed === body).toBe(false);
    await route.fulfill({ response: r, body: changed, headers: { ...r.headers(), 'cache-control': 'no-store' } });
  });
  await join(other, link);
  await expect(other.getByRole('heading', { name: 'You have different versions of the game' })).toBeVisible(WAIT);
  await expect(page.getByText('You have different versions of the game')).toBeVisible(WAIT);
  // The seat is still free for them once they refresh.
  await other.unroute('**/assets/main-*.js');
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
