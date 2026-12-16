import { expect, test } from '@playwright/test';

test('the production site can reopen offline after its first visit', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Learn', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Learn', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Learn', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Welcome to Bonjour Survival' })).toBeVisible();
});

test('a dialog traps Tab focus and returns it to the opening control', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('french-progress', JSON.stringify({ state: { onboardingDone: true }, version: 2 }));
  });
  await page.goto('/#/learn');
  const trigger = page.getByRole('button', { name: 'Start', exact: true });
  await trigger.click();

  const dialog = page.getByRole('dialog', { name: 'Your learning path' });
  const first = dialog.getByRole('button', { name: 'Close', exact: true });
  const last = dialog.getByRole('button', { name: 'Cancel', exact: true });
  await expect(dialog).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(last).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(dialog).toHaveCount(0);
});

test('opening a full lesson loads its reading chapters on demand', async ({ page }) => {
  await page.goto('/#/unit/food/lesson/food-1');
  const read = page.getByRole('button', { name: 'Read the Full Lesson' });
  await expect(read).toBeVisible();
  const chapter = page.waitForResponse(response => /\/assets\/01-.*\.js$/.test(new URL(response.url()).pathname));
  await read.click();
  expect((await chapter).ok()).toBe(true);
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeVisible();
});
