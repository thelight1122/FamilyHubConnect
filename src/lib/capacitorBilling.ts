/*
 * Capacitor runtime access for billing — isolated so it can be unit-tested
 * under `node --test` without pulling in the API client or Vite runtime config.
 *
 * W001 fix: the installed Capacitor native-bridge exposes plugins at
 * `window.Capacitor.Plugins.<Name>` and does NOT define `registerPlugin` on the
 * global. The previous code required `registerPlugin`, so on a real device the
 * lookup returned null and every native path fell back to "unsupported". We now
 * read `Plugins.FamilyHubBilling` first (the real bridge shape) and only fall
 * back to `registerPlugin` if some host provides it instead.
 */

import type { FamilyHubBillingPlugin } from './familyHubBilling';

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: Record<string, unknown>;
  registerPlugin?: <T>(name: string) => T;
}

declare global {
  interface Window {
    Capacitor?: CapacitorGlobal;
  }
}

function capacitor(): CapacitorGlobal | undefined {
  return typeof window !== 'undefined' ? window.Capacitor : undefined;
}

/** True only inside the native Android shell (not the plain website). */
export function isNativePlatform(): boolean {
  return capacitor()?.isNativePlatform?.() === true;
}

/**
 * The native billing plugin, or null when not running natively.
 *
 * Resolution order (W001): the native-bridge registers the plugin instance on
 * `Capacitor.Plugins.FamilyHubBilling` — prefer that (a stable reference). Only
 * if it is absent and a host exposes `registerPlugin` do we use that fallback.
 */
export function getBillingPlugin(): FamilyHubBillingPlugin | null {
  const c = capacitor();
  if (!c?.isNativePlatform?.()) return null;
  const fromPlugins = c.Plugins?.FamilyHubBilling;
  if (fromPlugins) return fromPlugins as FamilyHubBillingPlugin;
  if (typeof c.registerPlugin === 'function') {
    return c.registerPlugin<FamilyHubBillingPlugin>('FamilyHubBilling');
  }
  return null;
}

/** The shape of a Capacitor listener handle; remove() may be sync or async. */
export interface ListenerHandleLike {
  remove: () => void | Promise<void>;
}

/**
 * Normalize the result of a Capacitor `addListener()` call to a
 * `Promise<removeFn>` (W002-R1).
 *
 * The installed native-bridge returns the `{ remove }` handle SYNCHRONOUSLY, not
 * a Promise — so calling `.then()` on it throws "then is not a function" and
 * takes the whole effect down with it. Some hosts (and the TS contract) return
 * `Promise<handle>`. `Promise.resolve()` accepts either, and the returned remove
 * fn tolerates a sync- or Promise-returning `remove()`, and a missing handle.
 */
export function normalizeListenerHandle(
  result: ListenerHandleLike | Promise<ListenerHandleLike>,
): Promise<() => Promise<void>> {
  return Promise.resolve(result).then(
    (handle) => () => Promise.resolve(handle?.remove?.()).then(() => undefined),
  );
}
