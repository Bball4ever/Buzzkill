import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers.js';

test('the page loads with no errors', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await expect(page).toHaveTitle('Buzzkill');
  await expect(page.getByText('White to move')).toBeVisible();
  await expect(page.getByLabel('Game table')).toBeVisible();
  expect(await page.evaluate(() => window.buzzkill)).toBe(undefined); // the test hook is off for players
  expect(errors).toEqual([]);
});
