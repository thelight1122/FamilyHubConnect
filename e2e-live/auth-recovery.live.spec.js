import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { test, expect } from '@playwright/test';
import { localSupabaseEnv } from './supabaseEnv.js';

test('password recovery validates its session, preserves failed drafts and changes the sign-in password', async ({ page, baseURL }) => {
  const { url, serviceRoleKey, anonKey } = localSupabaseEnv();
  expect(url).toBe('http://127.0.0.1:54321');
  const admin = createClient(url, serviceRoleKey, { auth: { persistSession: false } });
  const email = `recovery-${randomUUID()}@test.local`;
  const oldPassword = 'recovery-old-password';
  const newPassword = 'recovery-new-password';
  const created = await admin.auth.admin.createUser({ email, password: oldPassword, email_confirm: true });
  expect(created.error).toBeNull();
  const userId = created.data.user.id;

  try {
    await page.goto('/reset-password');
    await expect(page.getByRole('alert')).toContainText('missing or expired');
    await expect(page.getByLabel('New password', { exact: true })).toHaveCount(0);

    await page.goto('/login');
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await page.getByLabel('Email address').fill(email);
    const request = page.waitForResponse((response) => response.url().includes('/auth/v1/recover'));
    await page.getByRole('button', { name: 'Send reset email' }).click();
    expect((await request).ok()).toBe(true);
    await expect(page.getByRole('status')).toContainText('If an account uses that email address');

    const recovery = await admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo: `${baseURL}/reset-password` } });
    expect(recovery.error).toBeNull();
    await page.goto(recovery.data.properties.action_link);
    await expect(page.getByLabel('New password', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('New password', { exact: true })).toBeVisible();
    await page.getByLabel('New password', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirm new password').fill(`${newPassword}-mismatch`);
    await page.getByRole('button', { name: 'Update password' }).click();
    await expect(page.getByRole('alert')).toContainText('passwords do not match');

    await page.getByLabel('Confirm new password').fill(newPassword);
    await page.route('**/auth/v1/user', (route) => route.abort('failed'), { times: 1 });
    await page.getByRole('button', { name: 'Update password' }).click();
    await expect(page.getByRole('alert')).toContainText('Could not update the password');
    await expect(page.getByLabel('New password', { exact: true })).toHaveValue(newPassword);
    await page.getByRole('button', { name: 'Update password' }).click();
    await page.waitForURL(/dashboard/);

    const client = createClient(url, anonKey, { auth: { persistSession: false } });
    expect((await client.auth.signInWithPassword({ email, password: oldPassword })).error).toBeTruthy();
    const signIn = await client.auth.signInWithPassword({ email, password: newPassword });
    expect(signIn.error).toBeNull();
    expect(signIn.data.user.id).toBe(userId);
    await page.goto('/reset-password');
    await expect(page.getByRole('alert')).toContainText('missing or expired');
  } finally {
    const removed = await admin.auth.admin.deleteUser(userId);
    expect(removed.error).toBeNull();
  }
});
