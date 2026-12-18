import { test, expect } from '@playwright/test';
import { login } from './helpers/auth.js';

test.describe('AssistantPage', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.goto('/more/assistant');
  });

  test('renders bounded no-model assistant shell', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Bounded Assistant Shell' })).toBeVisible();
    await expect(page.getByText('Local preview only. No model call is made from this screen.')).toBeVisible();
    await expect(page.getByText('No model access').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Transparency record' })).toBeVisible();
  });

  test('withholds sensitive health-record context', async ({ page }) => {
    await page.locator('#assistant-request').fill('Can you read the health records and tell me what is wrong?');

    await expect(page.getByRole('heading', { name: 'Context withheld' })).toBeVisible();
    await expect(page.getByText('Raw vault records').first()).toBeVisible();
    await expect(page.getByText(/human-approved/i)).toBeVisible();
  });
});

// Live "Draft a response" path, exercised against a FAKE intercepted route only.
// No real /api/family/assistant/text endpoint is contacted; these tests assert the
// client's generation-guard race handling and the orb-level eligibility parity.
const ASSISTANT_ROUTE = '**/api/family/assistant/text';

// A fake success that echoes the requested Orb so parseAssistantResponse accepts it
// (orbId must equal the Orb the client asked for). `delayMs` lets a request stay
// in-flight while the test changes the Orb or request underneath it.
function fakeAssistantSuccess(page, { delayMs = 0, draft = 'FAKE_DRAFT_BODY' } = {}) {
  return page.route(ASSISTANT_ROUTE, async (route) => {
    const body = route.request().postDataJSON() ?? {};
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        mode: 'text-only',
        draft,
        contextUsed: ['Your typed request, as entered'],
        contextWithheld: ['Saved history (none is sent)'],
        orbId: body.orbId,
        model: 'gemma3:1b',
      }),
    });
  });
}

test.describe('AssistantPage — live draft (fake route)', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await page.goto('/more/assistant');
    // Move off the default Assistant Orb (NONE) to an eligible Orb so the live button shows.
    await page.selectOption('#assistant-orb', { label: 'Family POD' });
  });

  test('Finance Learning Orb hides the live button (orb-level parity with server allowlist)', async ({ page }) => {
    await page.selectOption('#assistant-orb', { label: 'Finance Learning Orb' });
    await expect(page.getByRole('button', { name: 'Draft a response' })).toHaveCount(0);
  });

  test('renders a delayed draft from server metadata', async ({ page }) => {
    await fakeAssistantSuccess(page, { delayMs: 400, draft: 'DELAYED_OK_DRAFT' });
    await page.getByRole('button', { name: 'Draft a response' }).click();
    await expect(page.getByRole('heading', { name: 'Assistant draft' })).toBeVisible();
    await expect(page.getByText('DELAYED_OK_DRAFT')).toBeVisible();
    await expect(page.getByText('gemma3:1b')).toBeVisible();
  });

  test('changing the Orb mid-flight (X -> Y -> X) discards the stale draft', async ({ page }) => {
    await fakeAssistantSuccess(page, { delayMs: 700, draft: 'STALE_ORB_DRAFT' });
    await page.getByRole('button', { name: 'Draft a response' }).click();
    // While the request is in flight, change Orb away and back to the original.
    await page.selectOption('#assistant-orb', { label: 'Chores & Rewards Orb' });
    await page.selectOption('#assistant-orb', { label: 'Family POD' });
    // Wait well past the fake delay; the late success must be discarded.
    await page.waitForTimeout(900);
    await expect(page.getByText('STALE_ORB_DRAFT')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Assistant draft' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Preview response' })).toBeVisible();
  });

  test('editing the request mid-flight discards the stale draft', async ({ page }) => {
    await fakeAssistantSuccess(page, { delayMs: 700, draft: 'STALE_TEXT_DRAFT' });
    await page.getByRole('button', { name: 'Draft a response' }).click();
    await page.locator('#assistant-request').fill('A different question entirely.');
    await page.waitForTimeout(900);
    await expect(page.getByText('STALE_TEXT_DRAFT')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Assistant draft' })).toHaveCount(0);
  });

  test('editing the request mid-flight discards a stale error too', async ({ page }) => {
    // A late ERROR must be discarded by the same generation guard as a late success.
    await page.route(ASSISTANT_ROUTE, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 700));
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false, error: 'ai_not_activated', message: 'STALE_ERROR_MESSAGE should not appear.' }),
      });
    });
    await page.getByRole('button', { name: 'Draft a response' }).click();
    await page.locator('#assistant-request').fill('A different question entirely.');
    await page.waitForTimeout(900);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByText('STALE_ERROR_MESSAGE should not appear.')).toHaveCount(0);
  });

  test('a server error shows a friendly message, not a draft', async ({ page }) => {
    await page.route(ASSISTANT_ROUTE, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false, error: 'ai_not_activated', message: 'This AI feature is not connected and approved for your family yet.' }),
      });
    });
    await page.getByRole('button', { name: 'Draft a response' }).click();
    await expect(page.getByRole('alert')).toContainText('not connected and approved');
    await expect(page.getByRole('heading', { name: 'Assistant draft' })).toHaveCount(0);
  });

  test('unmounting mid-flight does not land a late draft or raise a React warning', async ({ page }) => {
    const warnings = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' || msg.type() === 'warning') warnings.push(msg.text());
    });
    await fakeAssistantSuccess(page, { delayMs: 700, draft: 'UNMOUNT_DRAFT' });
    await page.getByRole('button', { name: 'Draft a response' }).click();
    // Leave the page (unmounts AssistantPage) while the request is in flight.
    await page.goto('/more');
    await page.waitForTimeout(900);
    // Return to a fresh instance: no stale draft, back to the default NONE preview.
    await page.goto('/more/assistant');
    await expect(page.getByText('UNMOUNT_DRAFT')).toHaveCount(0);
    await expect(page.getByText('Local preview only. No model call is made from this screen.')).toBeVisible();
    expect(warnings.filter((w) => /unmounted|can't perform a React state update/i.test(w))).toEqual([]);
  });
});
