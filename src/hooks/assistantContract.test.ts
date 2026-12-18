import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAssistantResponse, ERROR_BY_STATUS, type AssistantResponse } from './assistantContract.ts';

const ORB = 'calendar-reminders';
const good: AssistantResponse = {
  ok: true,
  mode: 'text-only',
  draft: 'Here is a bounded draft.',
  contextUsed: ['Your typed request, as entered'],
  contextWithheld: ['Saved history'],
  orbId: ORB,
  model: 'gemma3:1b',
};

test('accepts a valid text-only success', () => {
  const r = parseAssistantResponse(true, 200, good, ORB);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.reply.mode, 'text-only');
    assert.equal(r.reply.draft, 'Here is a bounded draft.');
    assert.deepEqual(r.reply.contextUsed, ['Your typed request, as entered']);
    assert.deepEqual(r.reply.contextWithheld, ['Saved history']);
    assert.equal(r.reply.orbId, ORB);
    assert.equal(r.reply.model, 'gemma3:1b');
  }
});

test('model may be absent (optional) and defaults to empty string', () => {
  const { model, ...noModel } = good;
  void model;
  const r = parseAssistantResponse(true, 200, noModel, ORB);
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.reply.model, '');
});

test('rejects a wrong mode', () => {
  const r = parseAssistantResponse(true, 200, { ...good, mode: 'governed-context' }, ORB);
  assert.equal(r.ok, false);
});

test('rejects an Orb mismatch (server echoed a different Orb)', () => {
  const r = parseAssistantResponse(true, 200, { ...good, orbId: 'health-care-shadow' }, ORB);
  assert.equal(r.ok, false);
});

test('rejects a non-string draft', () => {
  const r = parseAssistantResponse(true, 200, { ...good, draft: 42 }, ORB);
  assert.equal(r.ok, false);
});

test('rejects contextUsed that is not an array', () => {
  const r = parseAssistantResponse(true, 200, { ...good, contextUsed: 'nope' }, ORB);
  assert.equal(r.ok, false);
});

test('rejects a context array containing a non-string', () => {
  const r = parseAssistantResponse(true, 200, { ...good, contextWithheld: ['ok', 7] }, ORB);
  assert.equal(r.ok, false);
});

test('rejects a non-string model when present', () => {
  const r = parseAssistantResponse(true, 200, { ...good, model: 5 }, ORB);
  assert.equal(r.ok, false);
});

test('maps known error statuses to friendly copy', () => {
  for (const status of [400, 403, 502, 503]) {
    const r = parseAssistantResponse(false, status, { ok: false }, ORB);
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.message, ERROR_BY_STATUS[status]);
  }
});

test("prefers the server's message on an error", () => {
  const r = parseAssistantResponse(false, 403, { ok: false, message: 'Not allowed for this Orb.' }, ORB);
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.message, 'Not allowed for this Orb.');
});

test('falls back to a generic message on an unmapped error', () => {
  const r = parseAssistantResponse(false, 418, { ok: false }, ORB);
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.message, 'The assistant could not respond.');
});
