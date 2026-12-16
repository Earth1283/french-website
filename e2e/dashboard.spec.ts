import { expect, test } from '@playwright/test';

test('independent study, search and mobile navigation need no classroom connection', async ({ page }) => {
  const connections: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/')) connections.push(request.url());
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'French Pronunciation' })).toBeVisible();
  await page.getByRole('button', { name: 'Toggle dark mode' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.keyboard.press('Control+k');
  await page.getByRole('textbox').fill('The Sacred Art');
  await page.getByRole('dialog').getByRole('link').first().click();
  await expect(page.getByRole('heading', { name: 'The Sacred Art of Ordering Coffee' })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('complementary').getByRole('link', { name: 'Home' }).click();
  await page.getByRole('link', { name: 'Join a class' }).click();
  await expect(page.getByPlaceholder('https://192.168.1.42:8443')).toBeVisible();
  expect(connections).toEqual([]);
});
