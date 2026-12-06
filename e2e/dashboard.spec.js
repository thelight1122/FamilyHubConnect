import { test, expect } from '@playwright/test';
import { login } from './helpers/auth.js';

// The adult dashboard: a welcome hero and four family module cards.
test.describe('DashboardPage', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('shows the welcome hero and family modules', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Welcome home/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your Family Modules' })).toBeVisible();
  });

  const modules = [
    { name: /Family Map/, url: /\/more\/map$/ },
    { name: /Chores & Perks/, url: /\/chores$/ },
    { name: /Family & Invites/, url: /\/more\/family$/ },
    { name: /Allowance Wallet/, url: /\/finance$/ },
  ];

  for (const { name, url } of modules) {
    test(`${name.source.replace(/\\/g, '')} module navigates`, async ({ page }) => {
      await page.getByRole('button', { name }).first().click();
      await expect(page).toHaveURL(url);
    });
  }
});
