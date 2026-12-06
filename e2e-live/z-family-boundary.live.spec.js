import { test, expect } from '@playwright/test';
import { PARENT, OUTSIDER } from './people.js';

async function signIn(page, person) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(person.email);
  await page.locator('input[type="password"]').fill(person.password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/dashboard/);
}

// Runs after family.live.spec.js, whose actors belong to separate households.
test('a delayed previous-household response stays hidden after switching accounts', async ({ page, context }) => {
  await signIn(page, PARENT);
  await page.goto('/more');
  await expect(page.getByText('E2E Family', { exact: true })).toBeVisible();

  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  let intercepted;
  const captured = new Promise((resolve) => { intercepted = resolve; });
  let fulfilled;
  const delivered = new Promise((resolve) => { fulfilled = resolve; });
  let originalFamily;
  await page.route('**/rest/v1/timeline_entries?*', async (route) => {
    originalFamily = new URL(route.request().url()).searchParams.get('family_id');
    const response = await route.fetch();
    intercepted();
    await pending;
    await route.fulfill({ response });
    fulfilled();
  }, { times: 1 });

  try {
    await page.goto('/more/timeline');
    await captured;
    const otherTab = await context.newPage();
    const switched = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === '/rest/v1/timeline_entries'
        && url.searchParams.get('family_id') !== originalFamily && response.ok();
    });
    await signIn(otherTab, OUTSIDER);
    await otherTab.goto('/more');
    await expect(otherTab.getByText('Other E2E Family', { exact: true })).toBeVisible();
    await switched;
    await expect(page.getByText('Beach day', { exact: true })).toHaveCount(0);
    release();
    await delivered;
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(page.getByRole('button', { name: 'Add a moment' })).toBeEnabled();
    await expect(page.getByText('Beach day', { exact: true })).toHaveCount(0);
    await expect(page.getByText('A private thought.', { exact: true })).toHaveCount(0);
    await otherTab.close();
  } finally {
    release();
    await page.unrouteAll({ behavior: 'wait' });
  }
});
