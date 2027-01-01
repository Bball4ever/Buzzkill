import { expect, test } from '@playwright/test';
import { GAME, hook, openMenu, playMove, settled, startGame, watchErrors } from './helpers.js';
import { WAIT, meet, press, started } from './friends.js';

const ready = (page, n) => expect.poll(() => hook(page, 'text'), WAIT).toBe(`1|MLP|${GAME.slice(0, n).join(';')}|`);
async function quit(page) {
  await press(page, 'Menu');
  await press(page, 'Leave game');
  await press(page, 'Leave');
}
async function playedOnce(browser, page) { // one game by link, then both are back on the menu
  const { friend } = await meet(browser, page);
  await expect(page.getByText('Finn is now in your friends list.')).toBeVisible();
  await expect(friend.getByText('Hana is now in your friends list.')).toBeVisible();
  await quit(page);
  await friend.getByRole('button', { name: 'Main menu' }).click();
  return friend;
}
async function challenge(page, name) {
  await press(page, 'Play a Friend');
  await press(page, `Play ${name}`);
  await page.getByRole('radio', { name: 'You' }).check();
  await press(page, 'Challenge');
}

test('after one link, the next game needs none: no, yes, then play', async ({ browser, page }) => {
  const errors = watchErrors(page), friend = await playedOnce(browser, page);
  await challenge(page, 'Finn');
  await expect(friend.getByRole('heading', { name: 'Hana challenges you!' })).toBeVisible(WAIT);
  await expect(friend.getByText('You play Black. No time limit.')).toBeVisible();
  await press(friend, 'Not now');
  await expect(page.getByRole('heading', { name: 'Finn said no' })).toBeVisible(WAIT);
  await press(page, 'Try again');
  await press(friend, 'Play');
  await started(page, friend);
  await playMove(page, GAME[0]);
  await ready(friend, 1);
  await settled(friend);
  await playMove(friend, GAME[1]);
  await ready(page, 2);
  await expect(page.locator('.toast')).toBeHidden(); // no second "now in your friends list"
  expect(errors).toEqual([]);
});

test('the other way round, after a refresh, and while playing a bot', async ({ browser, page }) => {
  const friend = await playedOnce(browser, page);
  for (const p of [page, friend]) { await p.goto('./?test&net=9100'); await p.waitForFunction(() => window.buzzkill); }
  await startGame(page);
  await challenge(friend, 'Hana');
  await expect(page.getByText('You will leave the game you are playing.')).toBeVisible(WAIT);
  await press(friend, 'Cancel'); // gives up waiting
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.hud')).toBeVisible(); // and nothing was lost
  await press(friend, 'Play Hana');
  await press(friend, 'Challenge');
  await press(page, 'Play');
  await started(page, friend);
});

test('a friend who is away, busy, or removed', async ({ browser, page }) => {
  const friend = await playedOnce(browser, page);
  await friend.goto('about:blank');
  await challenge(page, 'Finn');
  await expect(page.getByRole('heading', { name: /^Finn (isn't here|isn't answering)$/ })).toBeVisible(WAIT);
  await friend.goto('./?test&net=9100');
  await press(friend, 'Play a Friend');
  await press(friend, 'Remove Hana');
  await press(friend, 'Remove them');
  await expect(friend.getByRole('button', { name: 'Make a link' })).toBeVisible(); // nobody left in the list
  await press(page, 'Try again');
  await expect(page.getByRole('heading', { name: /^Finn (isn't here|can't be reached|isn't answering)$/ })).toBeVisible(WAIT);
  await expect(friend.getByRole('dialog')).toHaveCount(0);
});

test('with nobody in the list, nothing outside is contacted', async ({ page }) => {
  const seen = [];
  page.on('websocket', w => seen.push(w.url()));
  page.on('request', r => { if (new URL(r.url()).port === '9100') seen.push(r.url()); });
  await openMenu(page);
  await startGame(page);
  expect(seen).toEqual([]);
});
