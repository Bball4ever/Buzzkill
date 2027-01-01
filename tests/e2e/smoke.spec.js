import { expect, test } from '@playwright/test';

test('the page loads with no errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Buzzkill' })).toBeVisible();
  await expect(page.getByText('7 opening moves')).toBeVisible();
  expect(errors).toEqual([]);
});
