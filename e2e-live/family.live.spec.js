import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { PARENT, CHILD, NEWCOMER, OUTSIDER } from './people.js';
import { localSupabaseEnv } from './supabaseEnv.js';

// One family, end to end, with real sign-in and the real database rules.
// Tests run in order and build on each other.
test.describe.configure({ mode: 'serial' });

// Everything goes through the app, as real families use it: no admin or direct API calls.

async function signIn(page, person) {
  await page.context().clearCookies();
  await page.goto('/login');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/login');
  await submitSignIn(page, person);
}

async function submitSignIn(page, person) {
  await page.fill('input[type="email"]', person.email);
  await page.fill('input[type="password"]', person.password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/dashboard/);
}

async function signOut(page) {
  await page.goto('/more');
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await expect(page).toHaveURL(/login/);
  await page.goto('/chores');
  await expect(page).toHaveURL(/login/);
}

// Creates an invite on the Family page (signed in as an adult) and returns its code.
async function createInvite(page, name, role, email = '') {
  await page.goto('/more/family');
  await page.getByPlaceholder('Their name').fill(name);
  await page.getByRole('radio', { name: role === 'child' ? 'Child 13+' : 'Adult', exact: true }).click();
  if (role === 'child') await page.getByLabel(/confirm they are 13 or older/).check();
  if (email) await page.getByPlaceholder(/Their email/).fill(email);
  await page.getByRole('button', { name: 'Create invite' }).click();
  const code = (await page.getByTestId('invite-code').textContent()).trim();
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{10}$/);
  return code;
}

let kidCode;

test('a wrong password is refused', async ({ page }) => {
  await page.goto('/login');
  await page.fill('input[type="email"]', PARENT.email);
  await page.fill('input[type="password"]', 'not-the-password');
  await page.click('button[type="submit"]');
  await expect(page.getByText('Invalid login credentials')).toBeVisible();
  await expect(page).toHaveURL(/login/);
});

test('parent creates the family, a reward and a child invite', async ({ page }) => {
  await signIn(page, PARENT);
  await page.goto('/chores');

  await page.getByPlaceholder('Family name').fill('E2E Family');
  await page.getByPlaceholder('Your display name').fill(PARENT.name);
  await page.getByRole('button', { name: 'Create Family' }).click();
  await expect(page.getByText('Family created')).toBeVisible();

  await page.getByRole('button', { name: 'Rewards Store' }).click();
  await page.getByPlaceholder('New reward').fill('Movie night');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Reward added')).toBeVisible();

  kidCode = await createInvite(page, CHILD.name, 'child');
  await page.goto('/more');
  await expect(page.getByText('E2E Family', { exact: true })).toBeVisible();
  await expect(page.getByText('1 members', { exact: true })).toBeVisible();
});

test('parent adds a child under 13 as a managed profile with no login', async ({ page }) => {
  await signIn(page, PARENT);
  await page.goto('/more/family');
  await page.getByPlaceholder('Their name').fill('Littlest');
  await page.getByRole('radio', { name: 'Child under 13', exact: true }).click();
  await expect(page.getByPlaceholder(/Their email/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Add child profile' }).click();
  await expect(page.getByText('Littlest', { exact: true })).toBeVisible();
  await expect(page.getByText(/managed profile, no login/).first()).toBeVisible();
});

test('the child opens the invite link, signs in and joins', async ({ page }) => {
  await page.context().clearCookies();
  await page.goto('/login');
  await page.evaluate(() => localStorage.clear());
  await page.goto(`/join?code=${kidCode}`);
  await page.getByRole('link', { name: 'I already have an account' }).click();
  await page.fill('input[type="email"]', CHILD.email);
  await page.fill('input[type="password"]', CHILD.password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/join\?code=/);
  await page.getByRole('button', { name: 'Accept invite' }).click();
  await expect(page.getByText(`Welcome to E2E Family, ${CHILD.name}!`)).toBeVisible();

  // The same code can't be used twice.
  await page.goto(`/join?code=${kidCode}`);
  await page.getByRole('button', { name: 'Accept invite' }).click();
  await expect(page.getByRole('alert')).toContainText('not valid');
});

test('a newcomer signs up from an email-locked invite and joins as an adult', async ({ page }) => {
  await signIn(page, PARENT);
  const code = await createInvite(page, NEWCOMER.name, 'adult', NEWCOMER.email);

  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await page.goto(`/join?code=${code}`);
  await page.getByRole('link', { name: 'Create account' }).click();
  await page.getByPlaceholder('Your name').fill(NEWCOMER.name);
  await page.getByPlaceholder('Email').fill(NEWCOMER.email);
  await page.getByPlaceholder(/Password/).fill(NEWCOMER.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(/\/join\?code=/);
  await page.getByRole('button', { name: 'Accept invite' }).click();
  await expect(page.getByText(`Welcome to E2E Family, ${NEWCOMER.name}!`)).toBeVisible();
  await page.getByRole('button', { name: 'Go to your family' }).click();
  await page.waitForURL(/adult\/dashboard/);

  await page.goto('/more/family');
  await expect(page.getByText(`${NEWCOMER.name}(you)`)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Invites' }).getByText('accepted').first()).toBeVisible();
});

test('parent assigns a chore to the child', async ({ page }) => {
  await signIn(page, PARENT);
  await page.goto('/chores');
  await page.getByPlaceholder('New chore').fill('Feed the dog');
  await page.getByLabel('Chore points').fill('5');
  await page.getByLabel('Assign to').selectOption({ label: CHILD.name });
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Feed the dog' })).toBeVisible();
  await expect(page.getByText(`Assigned to ${CHILD.name}`)).toBeVisible();
  await signOut(page);
});

test('child completes the assigned chore, cannot add chores, and sees it after signing in again', async ({ page }) => {
  await signIn(page, CHILD);
  await page.goto('/chores');

  await expect(page.getByRole('heading', { name: 'Feed the dog' })).toBeVisible();
  await expect(page.getByPlaceholder('New chore')).toHaveCount(0);

  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Chore completed')).toBeVisible();
  await expect(page.getByText('1/1 Done')).toBeVisible();
  await signOut(page);
  await submitSignIn(page, CHILD);
  await page.goto('/chores');
  await expect(page.getByText('1/1 Done')).toBeVisible();
});

test('parent sees the child’s completed chore after signing in again', async ({ page }) => {
  await signIn(page, PARENT);
  await page.goto('/chores');
  await expect(page.getByRole('heading', { name: 'Feed the dog' })).toBeVisible();
  await expect(page.getByText(`Assigned to ${CHILD.name}`)).toBeVisible();
  await expect(page.getByText('1/1 Done')).toBeVisible();
});

test('child requests a loan and the parent approves it', async ({ page }) => {
  await signIn(page, CHILD);
  await page.goto('/finance/loan');
  await expect(page.getByText('Prototype Toggle:')).toHaveCount(0);
  await page.getByPlaceholder('Describe the funding request...').fill('New bike pedals');
  await page.getByPlaceholder('0.00').fill('25');
  await page.getByRole('button', { name: /Submit Pitch/ }).click();
  await page.waitForURL(/loan\/confirmation/);

  await signIn(page, PARENT);
  await page.goto('/finance');
  await expect(page.getByRole('heading', { name: 'Family Bank' })).toBeVisible();
  await expect(page.getByText('New bike pedals')).toBeVisible();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Loan approved')).toBeVisible();

  await signIn(page, CHILD);
  await page.goto('/finance');
  await expect(page.getByRole('heading', { name: `${CHILD.name}'s Wallet` })).toBeVisible();
  await expect(page.getByText('$25.00').first()).toBeVisible();
});

test('parent sets the mission, child proposes an amendment, parent adopts it', async ({ page }) => {
  await signIn(page, PARENT);
  await page.goto('/more/constitution');
  await page.getByPlaceholder('Family mission').fill('We listen first.');
  await page.getByRole('button', { name: 'Save mission' }).click();
  await expect(page.getByText('We listen first.')).toBeVisible();

  await signIn(page, CHILD);
  await page.goto('/more/constitution');
  await expect(page.getByText('We listen first.')).toBeVisible();
  await expect(page.getByPlaceholder('Family mission')).toHaveCount(0);
  await page.getByRole('button', { name: /Propose Amendment/ }).click();
  await page.locator('textarea[placeholder*="proposed change"]').fill('Later bedtime on Fridays');
  await page.getByRole('button', { name: 'Submit Proposal' }).click();
  await expect(page.getByText('Later bedtime on Fridays')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Adopt' })).toHaveCount(0);

  await signIn(page, PARENT);
  await page.goto('/more/constitution');
  await page.getByRole('button', { name: 'Adopt' }).click();
  await expect(page.getByText('Amendment adopted')).toBeVisible();
});

test('an accountability question: each account stays private until everyone is heard', async ({ page }) => {
  await signIn(page, CHILD);
  await page.goto('/more/court');
  await page.getByPlaceholder(/What is the question about/).fill('The screen-time agreement');
  await page.getByLabel(PARENT.name).check();
  await page.getByRole('button', { name: 'Open question' }).click();
  await expect(page.getByText('Question opened')).toBeVisible();
  await page.getByPlaceholder(/Your account/).fill('I thought the limit was two hours.');
  await page.getByRole('button', { name: 'Give my account' }).click();
  await expect(page.getByText(/Others' accounts appear once everyone has been heard/)).toBeVisible();

  await signIn(page, PARENT);
  await page.goto('/more/court');
  await expect(page.getByRole('heading', { name: 'The screen-time agreement' })).toBeVisible();
  await expect(page.getByText('I thought the limit was two hours.')).toHaveCount(0);
  await page.getByPlaceholder(/Your account/).fill('I said one hour but never wrote it down.');
  await page.getByRole('button', { name: 'Give my account' }).click();
  await expect(page.getByText('I thought the limit was two hours.')).toBeVisible();

  await page.getByPlaceholder('The common ground you agreed').fill('Write the limit on the fridge.');
  await page.getByRole('button', { name: 'Record common ground' }).click();
  await expect(page.getByText('Write the limit on the fridge.')).toBeVisible();
});

// A 1x1 PNG for photo uploads.
const PNG = {
  name: 'photo.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
};

test('health: a child logs their own event; the parent sees it under the child, not their own', async ({ page }) => {
  await signIn(page, CHILD);
  await page.goto('/more/health');
  await page.getByRole('button', { name: /Add Log/ }).click();
  await page.getByRole('button', { name: 'Illness' }).click();
  await page.locator('textarea[placeholder*="symptoms"]').fill('Sore throat');
  await page.getByRole('button', { name: 'Save Log' }).click();
  await expect(page.getByText('Health event logged!')).toBeVisible();
  await expect(page.getByText('Sore throat')).toBeVisible();

  await signIn(page, PARENT);
  await page.goto('/more/health');
  await expect(page.getByText('Sore throat')).toHaveCount(0);
  await page.getByRole('button', { name: CHILD.name }).click();
  await expect(page.getByText('Sore throat')).toBeVisible();
});

test('pets: the parent adds a pet and the child logs a walk', async ({ page }) => {
  await signIn(page, PARENT);
  await page.goto('/more/pets');
  await page.getByPlaceholder('Pet name').fill('Rex');
  await page.getByPlaceholder('Species').fill('Dog');
  await page.getByRole('button', { name: 'Add pet' }).click();
  await expect(page.getByRole('heading', { name: 'Rex' })).toBeVisible();

  await signIn(page, CHILD);
  await page.goto('/more/pets');
  await expect(page.getByPlaceholder('Pet name')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add Walk' }).click();
  await page.getByPlaceholder('km').fill('1.5');
  await page.getByRole('button', { name: 'Log walk' }).click();
  await expect(page.getByText('Walk logged')).toBeVisible();
  await expect(page.getByText(`${CHILD.name} · 20 min`)).toBeVisible();
});

async function submitMedia(page, control, file) {
  const uploaded = page.waitForResponse((response) =>
    response.request().method() === 'POST' &&
    new URL(response.url()).pathname.startsWith('/storage/v1/object/family-media/')
  );
  if (file) await control.setInputFiles(file);
  else await control.click();
  const response = await uploaded;
  expect(response.request().headers()['x-upsert'], 'New media uploads disable upsert').toBe('false');
  expect(response.ok(), `Family media upload returned HTTP ${response.status()}`).toBe(true);
  return new URL(response.url()).pathname;
}

async function signedInClient(person) {
  const { url, anonKey } = localSupabaseEnv();
  const client = createClient(url, anonKey, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword(person);
  expect(error).toBeNull();
  return client;
}

const storageDelete = (request) => request.method() === 'DELETE'
  && new URL(request.url()).pathname === '/storage/v1/object/family-media';

async function expectRejectedMediaRollback(page, control, table, owner, file) {
  const client = await signedInClient(owner);
  const bucket = client.storage.from('family-media');
  let existedBeforeInsert;
  await page.route(`**/rest/v1/${table}`, async (route) => {
    const payload = route.request().postDataJSON();
    const key = payload.photo_path ?? payload.media_path ?? payload.attachment_path;
    existedBeforeInsert = await bucket.exists(key);
    await route.continue();
  }, { times: 1 });
  const rejected = page.waitForResponse((response) => response.request().method() === 'POST'
    && new URL(response.url()).pathname === `/rest/v1/${table}`);
  const removed = page.waitForResponse((response) => storageDelete(response.request()));
  const path = await submitMedia(page, control, file);
  expect(await (await rejected).json()).toMatchObject({ code: '23514' });
  expect(existedBeforeInsert).toEqual({ data: true, error: null });
  const key = path.split('/family-media/')[1];
  const removal = await removed;
  expect(removal.ok()).toBe(true);
  expect(removal.request().postDataJSON()).toEqual({ prefixes: [key] });
  await expect(page.getByRole('alert')).toContainText('The upload was removed');
  const { data, error } = await bucket.exists(key);
  expect(data).toBe(false);
  expect([400, 404]).toContain(error.status);
}

test('timeline: a private journal stays with its author; shared moments reach the family', async ({ page }) => {
  await signIn(page, CHILD);
  await page.goto('/more/timeline');
  await page.getByRole('button', { name: 'Add a moment' }).click();
  await page.getByLabel('Photo').setInputFiles(PNG);
  const privateUploads = [];
  const trackUpload = (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname.startsWith('/storage/v1/object/family-media/')) {
      privateUploads.push(request);
    }
  };
  page.on('request', trackUpload);
  await page.getByRole('button', { name: 'journal', exact: true }).click();
  await page.getByPlaceholder('Write your entry').fill('A private thought.');
  await page.getByLabel('Keep private').check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Added to the timeline')).toBeVisible();
  expect(privateUploads).toHaveLength(0);
  page.off('request', trackUpload);

  await page.getByRole('button', { name: 'Add a moment' }).click();
  await page.getByRole('button', { name: 'achievement', exact: true }).click();
  await page.getByPlaceholder('Title').fill('Learned to swim');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Learned to swim')).toBeVisible();
  await expect(page.getByText('A private thought.')).toBeVisible();

  await signIn(page, PARENT);
  await page.goto('/more/timeline');
  await expect(page.getByText('Learned to swim')).toBeVisible();
  await expect(page.getByText('A private thought.')).toHaveCount(0);

  const photoTitles = ['Beach day', 'Park day'];
  const uploads = [];
  for (const title of photoTitles) {
    await page.getByRole('button', { name: 'Add a moment' }).click();
    await page.getByPlaceholder('Title').fill(title);
    await page.getByLabel('Photo').setInputFiles(PNG);
    if (uploads.length === 0) {
      let failUpload;
      const pending = new Promise((resolve) => { failUpload = resolve; });
      await page.route('**/storage/v1/object/family-media/**', async (route) => {
        await pending;
        await route.abort('failed');
      }, { times: 1 });
      try {
        await page.getByRole('button', { name: 'Save' }).click();
        await expect(page.getByRole('button', { name: 'Uploading photo…' })).toBeDisabled();
      } finally {
        failUpload();
      }
      await expect(page.getByRole('alert')).toContainText('Could not upload the media');
      await expect(page.getByText(title, { exact: true })).toHaveCount(0);
      await expect(page.getByPlaceholder('Title')).toHaveValue(title);
      expect(await page.getByLabel('Photo').evaluate((input) => input.files[0]?.name)).toBe(PNG.name);

      const invalidTitle = 'x'.repeat(121);
      await page.getByPlaceholder('Title').fill(invalidTitle);
      await expectRejectedMediaRollback(page, page.getByRole('button', { name: 'Save' }), 'timeline_entries', PARENT);
      await expect(page.getByPlaceholder('Title')).toHaveValue(invalidTitle);
      expect(await page.getByLabel('Photo').evaluate((input) => input.files[0]?.name)).toBe(PNG.name);
      await page.getByPlaceholder('Title').fill(title);
    }
    uploads.push(await submitMedia(page, page.getByRole('button', { name: 'Save' })));
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  }
  expect(new Set(uploads).size, 'Same filename produces distinct Timeline objects').toBe(2);

  await signIn(page, CHILD);
  await page.goto('/more/timeline');
  for (const title of photoTitles) {
    await expect(page.getByText(title, { exact: true })).toHaveCount(1);
    const photo = page.getByRole('img', { name: title, exact: true });
    await expect(photo).toBeVisible();
    await expect.poll(() => photo.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  }
  const signedObjectRoute = '**/storage/v1/object/sign/family-media/**';
  await page.route(signedObjectRoute, (route) => route.abort());
  await page.reload();
  await expect(page.getByText('Could not load this photo. Reload the page to try again.')).toHaveCount(2);
  await page.unroute(signedObjectRoute);
});

test('sports: the parent sets up a team, the child packs and chats', async ({ page }) => {
  await signIn(page, PARENT);
  await page.goto('/sports');
  await page.getByText('Add Team').click();
  await page.getByPlaceholder('Team name').fill('Tigers');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Tigers' })).toBeVisible();
  await page.getByPlaceholder('Item', { exact: true }).fill('Shin guards');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('0 of 1 packed')).toBeVisible();

  await signIn(page, CHILD);
  await page.goto('/sports');
  await expect(page.getByPlaceholder('Team name')).toHaveCount(0);
  await page.getByText('Shin guards').click();
  await expect(page.getByText('1 of 1 packed')).toBeVisible();
  await page.getByText('Open Team Chat').click();
  // Wait for the chat and its team to load, as a person would see them, before typing.
  await page.waitForURL(/sports\/chat/);
  await expect(page.getByRole('heading', { name: 'Team Chat' })).toBeVisible();
  await expect(page.getByText('Tigers', { exact: true })).toBeVisible();
  await page.getByPlaceholder('Type a message to the team...').fill('Ready for practice!');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Ready for practice!')).toBeVisible();

  const draft = page.getByPlaceholder('Type a message to the team...');
  const photoInput = page.locator('input[type="file"]');
  const invalidBody = 'x'.repeat(2001);
  await draft.fill(invalidBody);
  await expectRejectedMediaRollback(page, photoInput, 'team_messages', CHILD, PNG);
  await expect(draft).toHaveValue(invalidBody);
  expect(await photoInput.evaluate((input) => input.files[0]?.name)).toBe(PNG.name);

  await draft.fill('Photo from practice');
  const deletesAfterCommit = [];
  const recordDelete = (request) => { if (storageDelete(request)) deletesAfterCommit.push(request); };
  page.on('request', recordDelete);
  let committedStatus;
  await page.route('**/rest/v1/team_messages', async (route) => {
    const committed = await route.fetch();
    committedStatus = committed.status();
    await route.fulfill({ status: 502, json: { message: 'Gateway lost the message response' } });
  }, { times: 1 });
  await page.route('**/storage/v1/object/family-media/**', async (route) => {
    await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeDisabled();
    await route.continue();
  }, { times: 1 });
  await submitMedia(page, page.getByRole('button', { name: 'Send', exact: true }));
  await expect(page.getByText('Photo from practice', { exact: true })).toHaveCount(1);
  await expect(page.getByRole('img', { name: 'Photo from You', exact: true })).toBeVisible();
  await expect(draft).toHaveValue('');
  expect(await photoInput.evaluate((input) => input.files.length)).toBe(0);
  expect(committedStatus).toBe(201);
  expect(deletesAfterCommit).toHaveLength(0);
  page.off('request', recordDelete);

  await signIn(page, PARENT);
  await page.goto('/sports/chat');
  await expect(page.getByText('Ready for practice!')).toBeVisible();
  await expect(page.getByText(CHILD.name, { exact: true }).first()).toBeVisible();
  const sharedPhoto = page.getByRole('img', { name: `Photo from ${CHILD.name}`, exact: true });
  await expect(sharedPhoto).toBeVisible();
  await expect.poll(() => sharedPhoto.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
});

test('creator studio: poll voting, a photo story and a recorded voice memo', async ({ page }) => {
  await signIn(page, PARENT);
  await page.goto('/more/creator');
  await page.getByText('Family Poll').click();
  await page.getByPlaceholder('Ask the family a question...').fill('Pizza or tacos?');
  await page.getByPlaceholder('Option 1').fill('Pizza');
  await page.getByPlaceholder('Option 2').fill('Tacos');
  await page.getByRole('button', { name: /Publish to Family/ }).click();
  await expect(page.getByText('Family Poll published successfully!')).toBeVisible();

  await page.getByText('Photo Story').first().click();
  await page.locator('textarea[placeholder*="caption"]').fill('Backyard science day');
  await page.getByLabel('Photo').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') });
  await page.getByRole('button', { name: /Publish to Family/ }).click();
  await expect(page.getByRole('alert')).toContainText('That file type is not supported');
  await expect(page.locator('textarea[placeholder*="caption"]')).toHaveValue('Backyard science day');
  await page.getByLabel('Photo').setInputFiles(PNG);
  const caption = page.locator('textarea[placeholder*="caption"]');
  const invalidCaption = 'x'.repeat(501);
  await caption.fill(invalidCaption);
  await expectRejectedMediaRollback(page, page.getByRole('button', { name: /Publish to Family/ }), 'creator_posts', PARENT);
  await expect(caption).toHaveValue(invalidCaption);
  expect(await page.getByLabel('Photo').evaluate((input) => input.files[0]?.name)).toBe(PNG.name);
  await caption.fill('Backyard science day');

  const deletesAfterCommit = [];
  const recordDelete = (request) => { if (storageDelete(request)) deletesAfterCommit.push(request); };
  page.on('request', recordDelete);
  let committedStatus;
  await page.route('**/rest/v1/creator_posts', async (route) => {
    const committed = await route.fetch();
    committedStatus = committed.status();
    await route.fulfill({ status: 502, json: { message: 'Gateway lost the insert response' } });
  }, { times: 1 });
  const photoPath = await submitMedia(page, page.getByRole('button', { name: /Publish to Family/ }));
  await expect(page.getByRole('img', { name: 'Backyard science day' })).toBeVisible();
  expect(committedStatus).toBe(201);
  expect(deletesAfterCommit).toHaveLength(0);
  page.off('request', recordDelete);

  await page.getByText('Voice Memo', { exact: true }).first().click();
  await page.evaluate(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      configurable: true,
      value: () => Promise.reject(new DOMException('Denied for this test', 'NotAllowedError')),
    });
  });
  await page.getByRole('button', { name: 'Start Recording' }).click();
  await expect(page.getByRole('alert')).toContainText('Microphone access was denied');
  await page.evaluate(() => { delete navigator.mediaDevices.getUserMedia; });
  await page.getByRole('button', { name: 'Start Recording' }).click();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Stop Recording' }).click();
  const voicePath = await submitMedia(page, page.getByRole('button', { name: /Publish to Family/ }));
  await expect(page.locator('audio')).toHaveCount(1);
  expect(voicePath).not.toBe(photoPath);

  // The child opens the studio, votes, and shares a poll of their own.
  await signIn(page, CHILD);
  await page.goto('/more/creator');
  await expect(page.getByRole('heading', { name: 'Library' }).or(page.getByText('Library'))).toBeVisible();
  const sharedPhoto = page.getByRole('img', { name: 'Backyard science day' });
  await expect(sharedPhoto).toBeVisible();
  await expect.poll(() => sharedPhoto.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
  const sharedMemo = page.locator('audio');
  await expect(sharedMemo).toHaveCount(1);
  await sharedMemo.evaluate((audio) => { audio.preload = 'auto'; });
  await expect.poll(() => sharedMemo.evaluate((audio) => audio.readyState)).toBeGreaterThanOrEqual(2);
  await page.getByRole('button', { name: /Tacos/ }).click();
  await expect(page.getByText('Vote counted')).toBeVisible();
  await page.getByText('Family Poll').first().click();
  await page.getByPlaceholder('Ask the family a question...').fill('Movie tonight?');
  await page.getByPlaceholder('Option 1').fill('Yes');
  await page.getByPlaceholder('Option 2').fill('Tomorrow');
  await page.getByRole('button', { name: /Publish to Family/ }).click();
  await expect(page.getByText('Family Poll published successfully!')).toBeVisible();
  await expect(page.getByText(`Movie tonight?`)).toBeVisible();

  await signIn(page, OUTSIDER);
  await page.goto('/chores');
  await page.getByPlaceholder('Family name').fill('Other E2E Family');
  await page.getByPlaceholder('Your display name').fill(OUTSIDER.name);
  await page.getByRole('button', { name: 'Create Family' }).click();
  await expect(page.getByText('Family created')).toBeVisible();
  await page.goto('/more/creator');
  await expect(page.getByText('Backyard science day')).toHaveCount(0);

  const outsider = await signedInClient(OUTSIDER);
  const bucket = outsider.storage.from('family-media');
  const objectKeys = [photoPath, voicePath].map((path) => path.split('/family-media/')[1]);
  for (const key of objectKeys) {
    const { data, error } = await bucket.createSignedUrl(key, 60);
    expect(data?.signedUrl).toBeFalsy();
    expect(error).toBeTruthy();
  }
  const [familyId] = objectKeys[0].split('/');
  const denied = await bucket.upload(`${familyId}/${randomUUID()}.png`, PNG.buffer, {
    contentType: PNG.mimeType,
    upsert: false,
  });
  expect(denied.data).toBeNull();
  expect(String(denied.error?.statusCode)).toBe('403');

  await signIn(page, PARENT);
  await page.goto('/more/creator');
  await expect(page.getByText(`${CHILD.name} · `, { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: /Pizza/ }).click();
  await expect(page.getByText('Vote counted')).toBeVisible();
  await expect(page.getByRole('button', { name: /Tacos\s*1/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Pizza\s*1/ })).toBeVisible();
});

test('governance shows the closed question and the family circle', async ({ page }) => {
  await signIn(page, PARENT);
  await page.goto('/more/governance');
  await page.getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByText('The screen-time agreement')).toBeVisible();
  await expect(page.getByText('"Write the limit on the fridge."')).toBeVisible();
  await page.getByRole('button', { name: 'Circle', exact: true }).click();
  await expect(page.getByText(CHILD.name, { exact: true })).toBeVisible();
});

test('maintenance: an item due soon is flagged, then handled', async ({ page }) => {
  await signIn(page, PARENT);
  await page.goto('/adult/maintenance');
  await page.getByPlaceholder('What needs doing').fill('Oil change');
  const soon = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  await page.getByLabel('Due date').fill(soon);
  await page.getByRole('button', { name: 'Add item' }).click();
  await expect(page.getByRole('heading', { name: 'Oil change' })).toBeVisible();
  await expect(page.locator('article').getByText('Due soon')).toBeVisible();
  await page.getByRole('button', { name: 'Mark handled' }).click();
  await expect(page.getByText('Marked handled')).toBeVisible();
  await expect(page.locator('article').getByText('Done')).toBeVisible();
});
