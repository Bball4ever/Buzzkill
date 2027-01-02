import { expect, test } from '@playwright/test';
import { WAIT, invite, join, meet, press, sameBoards, started } from './friends.js';
import { GAME, expectFresh, hook, openMenu, playMove, settled, startGame, watchErrors } from './helpers.js';

const turns = async (players, from, to) => { // players: [white, black]
  for (let i = from; i < to; i++) {
    await playMove(players[i % 2], GAME[i]);
    await expect.poll(async () => (await hook(players[1 - (i % 2)], 'text')).split('|')[2].split(';').length, WAIT).toBe(i + 1);
    await settled(players[1 - (i % 2)]);
  }
};
const back = async page => { await expect(page.locator('.hud')).toBeVisible(WAIT); await expect(page.locator('.notice')).toBeHidden(WAIT); await settled(page); };

test('refreshing either side, and 10 seconds without a line, all pick up where they were', async ({ browser, page }) => {
  const { friend } = await meet(browser, page), both = [page, friend];
  await turns(both, 0, 5);
  await friend.reload();
  await back(friend);
  await back(page);
  await sameBoards(page, friend, GAME.slice(0, 5));
  await expect(friend.locator('.bottom .name')).toHaveText('You (Black)'); // same colour as before
  await turns(both, 5, 8);
  await page.reload(); // the host, whose code the friend's link needs
  await back(page);
  await back(friend);
  await sameBoards(page, friend, GAME.slice(0, 8));
  await turns(both, 8, 10);
  await hook(page, 'cut', 10_000);
  const late = friend.waitForTimeout(8000); // counted from the cut, however long the move takes on a slow machine
  await expect(friend.getByText('Hana is disconnected')).toBeVisible();
  await Promise.all([
    playMove(page, GAME[10]), // playing on meanwhile is fine
    late.then(() => expect(friend.getByText('Hana is disconnected')).toBeVisible()),
  ]);
  await back(friend);
  await back(page);
  await sameBoards(page, friend, GAME.slice(0, 11));
  await Promise.all(both.map(p => p.reload())); // both at once
  for (const p of both) await back(p);
  await turns(both, 11, GAME.length - 1);
  await playMove(page, GAME.at(-1));
  await expect(page.getByRole('heading', { name: 'You win!' })).toBeVisible();
  await expect(friend.getByRole('heading', { name: 'Hana wins!' })).toBeVisible(WAIT);
});

test('two rematches, with the boards alike after each', async ({ browser, page }) => {
  const errors = watchErrors(page), { friend } = await meet(browser, page);
  const again = async () => {
    await press(page, 'Rematch');
    await expect(page.getByText('Waiting for Finn to say yes...')).toBeVisible();
    await expect(friend.getByText('Hana wants a rematch!')).toBeVisible();
    await press(friend, 'Rematch');
    for (const p of [page, friend]) { await expect.poll(() => hook(p, 'text'), WAIT).toBe('1|MLP||'); await settled(p); await expectFresh(p); await expect(p.locator('.notice')).toBeHidden(); }
  };
  await turns([page, friend], 0, GAME.length);
  expect(await hook(friend, 'text')).toBe(await hook(page, 'text'));
  await expect(page.getByText('You 1, Finn 0')).toBeVisible();
  await expect(friend.getByText('You 0, Hana 1')).toBeVisible();
  await again();
  await expect(friend.locator('.bottom .name')).toHaveText('You (White)'); // colours swapped
  await turns([friend, page], 0, GAME.length);
  expect(await hook(friend, 'text')).toBe(await hook(page, 'text'));
  await expect(page.getByText('You 1, Finn 1')).toBeVisible();
  await again();
  await turns([page, friend], 0, 4);
  await press(friend, 'Menu');
  await press(friend, 'Leave game');
  await expect(friend.getByText('Hana wins if you leave.')).toBeVisible();
  await press(friend, 'Leave');
  await expect(page.getByText('You 2, Finn 1')).toBeVisible(WAIT);
  await expect(page.getByText('Finn has left.')).toBeVisible(WAIT);
  await expect(page.getByRole('button', { name: 'Rematch' })).toBeHidden();
  await expect(friend.getByRole('heading', { name: 'Buzzkill' })).toBeVisible();
  await expect(friend.getByRole('button', { name: /Return to your game/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('chat, mute, draw offers, and your turn', async ({ browser, page }) => {
  const { friend } = await meet(browser, page);
  await expect(page).toHaveTitle('Your turn - Buzzkill');
  await expect(friend).toHaveTitle('Buzzkill');
  await playMove(page, GAME[0]);
  await expect(friend).toHaveTitle('Your turn - Buzzkill');
  expect(await hook(friend, 'sounds')).toContain('turn');
  // In a hidden tab nothing is drawn, yet moves still land and the tab's title calls you back.
  await playMove(friend, GAME[1]);
  await settled(page);
  await friend.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    window.frames0 = window.requestAnimationFrame;
    window.requestAnimationFrame = () => 0;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await playMove(page, GAME[2]);
  await expect(friend).toHaveTitle('Your turn - Buzzkill');
  expect(await hook(friend, 'text')).toContain(GAME[2]);
  await friend.reload();
  await back(friend);
  const chat = (from, what) => from.getByRole('button', { name: what }).click(), log = p => p.locator('.chat-line');
  await chat(friend, 'Buzz off');
  await expect(page.locator('.speech')).toHaveText('Finn:Buzz off');
  await expect(log(page)).toHaveText(['Finn:Buzz off']);
  await expect(log(friend)).toHaveText(['You:Buzz off']);
  await expect(friend.getByRole('button', { name: 'Ouch' })).toBeDisabled(); // one every 2 seconds
  await expect(friend.getByRole('button', { name: 'Ouch' })).toBeEnabled();
  const box = await friend.locator('.chat').boundingBox(), { width, height } = friend.viewportSize();
  expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height).toBe(true);
  await friend.getByRole('button', { name: 'Angry spider' }).click();
  await expect(page.locator('.speech .emote')).toBeVisible();
  await expect(page.locator('.speech')).toBeHidden();
  await expect(log(page)).toHaveCount(2); // what was said stays up
  await press(page, 'Mute');
  await chat(friend, 'Good game');
  await page.waitForTimeout(700);
  await expect(page.locator('.speech')).toBeHidden();
  await expect(log(page)).toHaveCount(2);
  await expect(log(friend)).toHaveCount(3);
  const offer = async () => { await press(page, 'Menu'); await press(page, 'Offer a draw'); await press(page, 'Offer'); await expect(friend.getByRole('heading', { name: 'Hana offers a draw' })).toBeVisible(); };
  await offer();
  await press(friend, 'Decline');
  await expect(page.getByText('Finn turned down the draw.')).toBeVisible();
  await turns([page, friend], 3, 9);
  await offer();
  await press(friend, 'Accept');
  for (const p of [page, friend]) { await expect(p.getByRole('heading', { name: "It's a draw" })).toBeVisible(); await expect(p).toHaveTitle('Buzzkill'); }
  await press(page, 'Main menu');
  await startGame(page); // no chat button or title left behind
  await expect(page.locator('.chat')).toBeHidden();
  await expect(page).toHaveTitle('Buzzkill');
});

test('a friend who stays away: keep waiting, then claim the win', async ({ browser, page }) => {
  const { friend } = await meet(browser, page, { more: '&claim=4000' });
  await turns([page, friend], 0, 2);
  await friend.goto('about:blank');
  await expect(page.getByText('Finn is disconnected')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Claim the win' })).toBeHidden();
  await press(page, 'Keep waiting');
  await expect(page.getByRole('button', { name: 'Claim the win' })).toBeHidden();
  await press(page, 'Claim the win');
  await expect(page.getByRole('heading', { name: 'You win!' })).toBeVisible();
  await expect(page.locator('.notice')).toBeHidden();
  await friend.goBack(); // back at last, to find out
  await expect(friend.getByRole('heading', { name: 'Hana wins!' })).toBeVisible(WAIT);
});

test('a closed tab can come back from the menu, and a second tab is a second player', async ({ page, context }) => {
  const link = await invite(page), tab = await context.newPage();
  await expect(page.getByText('Waiting for your friend')).toBeVisible(WAIT);
  await page.reload(); // the host may refresh while waiting, and the link still works
  await expect(page.getByText('Waiting for your friend')).toBeVisible(WAIT);
  await join(tab, link, 'Finn');
  await started(page, tab);
  await turns([page, tab], 0, 3);
  await page.close();
  const third = await context.newPage();
  await openMenu(third);
  await third.goto(`./${new URL(link).search}`);
  await press(third, 'Return to your game with Finn');
  await back(third);
  await back(tab);
  await turns([third, tab], 3, 5);
  await sameBoards(third, tab, GAME.slice(0, 5));
});
