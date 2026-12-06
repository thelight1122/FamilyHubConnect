import { test, expect } from '@playwright/test';
import { login } from './helpers/auth.js';

test.describe('MorePage', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.goto('/more');
  });

  test('profile settings opens the family page', async ({ page }) => {
    await page.getByRole('button', { name: /Profile Settings/i }).click();
    await expect(page).toHaveURL(/\/more\/family$/);
  });

  test('notifications gives explicit live-data feedback', async ({ page }) => {
    await page.getByRole('button', { name: /Notifications/i }).click();
    await expect(page.getByText('Notifications will appear after your family records live activity.')).toBeVisible();
  });

  test('View Family opens the family page', async ({ page }) => {
    await page.getByRole('button', { name: 'View Family' }).click();
    await expect(page).toHaveURL(/\/more\/family$/);
  });
});
