import { test } from 'node:test';
import assert from 'node:assert/strict';

import { getBillingPlugin, isNativePlatform } from './capacitorBilling.ts';

// These tests reproduce the real installed native-bridge shape: it exposes
// plugin instances on `window.Capacitor.Plugins.<Name>` and defines NO
// `registerPlugin` on the global. A fake `registerPlugin` global would have
// masked W001 entirely, so none of these tests provide one unless the case is
// specifically about the fallback.

type WindowLike = { Capacitor?: unknown };

function withWindow(win: WindowLike | undefined, body: () => void): void {
  const g = globalThis as { window?: unknown };
  const had = Object.prototype.hasOwnProperty.call(g, 'window');
  const prev = g.window;
  if (win === undefined) delete g.window;
  else g.window = win;
  try {
    body();
  } finally {
    if (had) g.window = prev;
    else delete g.window;
  }
}

test('W001: native bridge exposing Plugins.FamilyHubBilling (no registerPlugin) resolves the plugin', () => {
  const pluginInstance = { __marker: 'family-hub-billing' };
  withWindow(
    { Capacitor: { isNativePlatform: () => true, Plugins: { FamilyHubBilling: pluginInstance } } },
    () => {
      assert.equal(isNativePlatform(), true);
      // Must be the exact instance from Plugins — not null, not a new proxy.
      assert.equal(getBillingPlugin(), pluginInstance);
    },
  );
});

test('no Capacitor global (plain website): not native, no plugin', () => {
  withWindow({}, () => {
    assert.equal(isNativePlatform(), false);
    assert.equal(getBillingPlugin(), null);
  });
});

test('window undefined (SSR-like): not native, no plugin', () => {
  withWindow(undefined, () => {
    assert.equal(isNativePlatform(), false);
    assert.equal(getBillingPlugin(), null);
  });
});

test('native but plugin not registered and no registerPlugin: null (no crash)', () => {
  withWindow({ Capacitor: { isNativePlatform: () => true, Plugins: {} } }, () => {
    assert.equal(isNativePlatform(), true);
    assert.equal(getBillingPlugin(), null);
  });
});

test('not a native platform: null even if a plugin object is present', () => {
  const pluginInstance = { __marker: 'x' };
  withWindow(
    { Capacitor: { isNativePlatform: () => false, Plugins: { FamilyHubBilling: pluginInstance } } },
    () => {
      assert.equal(isNativePlatform(), false);
      assert.equal(getBillingPlugin(), null);
    },
  );
});

test('fallback: host without Plugins entry but with registerPlugin still resolves', () => {
  const made = { __marker: 'via-registerPlugin' };
  let askedFor: string | null = null;
  withWindow(
    {
      Capacitor: {
        isNativePlatform: () => true,
        registerPlugin: (name: string) => {
          askedFor = name;
          return made as never;
        },
      },
    },
    () => {
      assert.equal(getBillingPlugin(), made);
      assert.equal(askedFor, 'FamilyHubBilling');
    },
  );
});
