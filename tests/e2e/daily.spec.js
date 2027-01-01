import { expect, test } from '@playwright/test';
import { GAME, hook, openMenu, playMove, settled, startGame, expectFresh, watchErrors } from './helpers.js';
import { person, press } from './friends.js';

const link = page => page.getByLabel('Link to send').inputValue();
const list = page => page.locator('.daily .open');
async function visit(page, url) { // a link tapped in a message opens the page afresh
  await page.goto('about:blank');
  await page.goto(url);
  await page.waitForFunction(() => window.buzzkill);
}
async function begin(page, { white = 'You', days = '3 days' } = {}) {
  await openMenu(page);
  await press(page, 'Daily Games');
  await press(page, 'New daily game');
  await page.getByLabel('Your name').fill('Hana');
  await page.getByRole('radio', { name: white }).check();
  await page.getByRole('radio', { name: days }).check();
  await press(page, 'Start');
  await settled(page);
}
async function accept(page, url) {
  await visit(page, url);
  await expect(page.getByText('Hana wants to play you')).toBeVisible();
  await page.getByLabel('Your name').fill('Finn');
  await press(page, 'Play');
}
const ready = async (page, n) => { await expect.poll(() => hook(page, 'text')).toBe(`1|MLP|${GAME.slice(0, n).join(';')}|`); await settled(page); };

test('a whole daily game, one link at a time', async ({ browser, page }) => {
  test.setTimeout(120_000);
  const friend = await person(browser, page), errors = watchErrors(page), both = [page, friend];
  await begin(page);
  await playMove(page, GAME[0]);
  let url = await link(page);
  await accept(friend, url);
  for (let n = 1; n < GAME.length; n++) {
    const me = both[n % 2], them = both[(n + 1) % 2];
    await ready(me, n); // their last move slides in
    await playMove(me, GAME[n]);
    if (n === GAME.length - 1) break;
    url = await link(me);
    await visit(them, url);
  }
  await expect(page.getByRole('heading', { name: 'You win!' })).toBeVisible();
  await visit(friend, await link(page));
  await expect(friend.getByRole('heading', { name: 'Hana wins!' })).toBeVisible();
  await expect(friend.getByLabel('Link to send')).toHaveCount(0);
  await press(friend, 'Main menu');
  await press(friend, 'Daily Games');
  await expect(list(friend)).toHaveText([/Hana.*You lost/]);
  expect(errors).toEqual([]);
});

test('the list, a refresh, old and broken links, and a clean table after', async ({ browser, page }) => {
  const friend = await person(browser, page);
  await begin(page, { white: 'Friend' }); // so the first link has no moves in it
  const first = await link(page);
  await press(page, 'Done');
  await expect(list(page)).toHaveText([/Friend.*Not sent yet/]);
  await accept(friend, first);
  await settled(friend);
  await playMove(friend, GAME[0]);
  const second = await link(friend);
  await visit(friend, second); // their own link: not for them
  await expect(friend.getByText("This link is for Hana. It's their turn.")).toBeVisible();
  await visit(page, second);
  await ready(page, 1);
  await page.reload(); // the game is in this browser, not in the address
  await press(page, 'Daily Games (1 waiting for you)');
  await expect(list(page)).toHaveText([/Finn.*Your turn.*days left/]);
  await list(page).click();
  await ready(page, 1);
  await playMove(page, GAME[1]);
  await visit(page, second);
  await expect(page.getByText('That link was an old one')).toBeVisible();
  await ready(page, 2);
  await visit(page, second.slice(0, -8));
  await expect(page.getByRole('heading', { name: "This link isn't complete" })).toBeVisible();
  await press(page, 'Main menu');
  await startGame(page);
  await expectFresh(page);
  await press(page, 'Menu');
  await press(page, 'Leave game');
  await press(page, 'Leave');
  await press(page, 'Daily Games');
  await press(page, 'Remove the game with Finn');
  await press(page, 'Remove it');
  await expect(list(page)).toHaveCount(0);
});

test('running out of days, and resigning', async ({ browser, page }) => {
  const friend = await person(browser, page);
  await begin(page, { days: '1 day' });
  await playMove(page, GAME[0]);
  await accept(friend, await link(page));
  await ready(friend, 1);
  for (const p of [page, friend]) await hook(p, 'later', 2);
  await page.reload();
  await press(page, 'Daily Games');
  await expect(list(page)).toHaveText([/Time is up/]);
  await list(page).click();
  await press(page, 'Claim the win');
  await expect(page.getByRole('heading', { name: 'You win!' })).toBeVisible();
  await visit(friend, await link(page));
  await expect(friend.getByText('You (Black) ran out of time.')).toBeVisible();
  await begin(page);
  await press(page, 'Menu');
  await press(page, 'Resign');
  await page.getByRole('dialog').getByRole('button', { name: 'Resign' }).click();
  await accept(friend, await link(page));
  await expect(friend.getByText('Hana (White) resigned.')).toBeVisible();
  for (const p of [page, friend]) { await press(p, 'Main menu'); await press(p, 'Daily Games'); } // both endings were kept
  await expect(list(page)).toHaveText([/You (won|lost)/, /You (won|lost)/]);
  await expect(list(friend)).toHaveText([/You (won|lost)/, /You (won|lost)/]);
});
