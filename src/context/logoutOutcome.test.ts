import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  interpretLogoutResponse,
  logoutNetworkFailure,
  type LogoutServerResult,
} from './logoutOutcome.ts';

// F003: the logout outcome must distinguish a *confirmed* server sign-out from a
// mere local hide. Only a confirmed sign-out may clear local auth state; every
// other case keeps the session (which may still be live) and reports failure.

const result = (over: Partial<LogoutServerResult>): LogoutServerResult => ({
  ok: false,
  status: 500,
  data: {},
  ...over,
});

test('success (200 ok) is a confirmed sign-out that clears local state', () => {
  const o = interpretLogoutResponse(result({ ok: true, status: 200, data: {} }));
  assert.equal(o.ok, true);
  assert.equal(o.confirmed, true);
  assert.equal(o.clearLocal, true);
});

test('already-signed-out / expired session (server still 200 ok) is confirmed', () => {
  // The server returns 200 { ok: true } even when there was no session, having
  // cleared the cookie — so this is an idempotent confirmed sign-out.
  const o = interpretLogoutResponse(result({ ok: true, status: 200, data: {} }));
  assert.equal(o.confirmed, true);
  assert.equal(o.clearLocal, true);
});

test('Child mode 403 is NOT confirmed and must not clear local state', () => {
  const o = interpretLogoutResponse(
    result({ ok: false, status: 403, data: { error: 'child_mode', message: 'An adult needs to leave Child mode first.' } })
  );
  assert.equal(o.ok, false);
  assert.equal(o.confirmed, false);
  assert.equal(o.clearLocal, false);
  assert.equal(o.reason, 'child_mode');
  assert.match(o.message ?? '', /Child mode/i);
});

test('CSRF/forbidden 403 without a message is unconfirmed and keeps local state', () => {
  const o = interpretLogoutResponse(result({ ok: false, status: 403, data: {} }));
  assert.equal(o.confirmed, false);
  assert.equal(o.clearLocal, false);
  assert.equal(o.reason, 'http_403');
  assert.ok((o.message ?? '').length > 0);
});

test('server error 500 is unconfirmed and keeps local state', () => {
  const o = interpretLogoutResponse(result({ ok: false, status: 500, data: {} }));
  assert.equal(o.confirmed, false);
  assert.equal(o.clearLocal, false);
  assert.equal(o.reason, 'http_500');
});

test('network failure (request never reached the server) is unconfirmed', () => {
  const o = logoutNetworkFailure();
  assert.equal(o.ok, false);
  assert.equal(o.confirmed, false);
  assert.equal(o.clearLocal, false);
  assert.equal(o.reason, 'network');
  assert.match(o.message ?? '', /connection/i);
});

// The "fresh session query" assertion (that GET /api/auth/me returns no user
// after a confirmed sign-out) is a browser/server integration behaviour and is
// exercised by the MariaDB API harness, not by this pure-logic unit test.
