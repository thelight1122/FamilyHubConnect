// What every live write returns to a page: ok, or a message to show.
export type LiveResult = { ok: true } | { ok: false; message: string };

export const failed = (message: string): LiveResult => ({ ok: false, message });

// Reported when a page calls a live write without a signed-in family.
export const NOT_LIVE: LiveResult = { ok: false, message: 'Live family data requires signing in.' };

// Reported by modules that have no server endpoint yet.
export const NOT_AVAILABLE: LiveResult = { ok: false, message: 'This feature is not available yet.' };

// A write for a module with no server endpoint yet; it accepts and ignores any arguments.
export const notAvailable = async (...args: unknown[]): Promise<LiveResult> => {
  void args;
  return NOT_AVAILABLE;
};

// Shown when a live action is tried before the family has loaded, or by
// someone who isn't in a family yet. Prototype-only behaviour (showing an
// unsaved result) must never stand in for a live save.
export const FAMILY_NOT_READY = 'Your family is still loading, or you are not in a family yet. Try again in a moment.';
