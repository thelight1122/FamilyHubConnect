const CACHE_PREFIX = 'family-hub-shell-';
const clearOwnedCaches = () => caches.keys().then((names) =>
  Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX)).map((name) => caches.delete(name))));

// Keep account responses, credentials and signed URLs out of Cache Storage.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(clearOwnedCaches().then(() => self.clients.claim()));
});
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'CLEAR_CACHES') event.waitUntil(clearOwnedCaches());
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin
    || event.request.mode !== 'navigate' || url.search
    || !/^\/(?:$|login$|signup$|forgot-password$|reset-password$|dashboard$|(?:adult|child|onboarding|chores|sports|finance|more)(?:\/|$))/.test(url.pathname)) return;
  event.respondWith(fetch(event.request, { cache: 'no-store' }).catch(() =>
    new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Family Hub Connect offline</title><h1>You are offline</h1><p>Reconnect, then reload to open your family workspace.</p><button onclick="location.reload()">Reload</button></html>', {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    })));
});
