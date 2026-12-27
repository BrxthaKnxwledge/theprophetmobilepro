/* The Prophet — service worker (always-live layer, 2026-12-25).
   Paper-only informational alerts. Caches the app shell for offline open;
   live data is NEVER served stale from cache — feeds/record are network-only
   and the UI labels freshness honestly. */
'use strict';
var CACHE = 'prophet-shell-v34';
/* Audit v59: CacheStorage is origin-wide and this origin is shared
   with sibling apps. Activation cleanup deletes ONLY this app's own
   obsolete caches (prefix allowlist), never sibling caches. */
const OWN_CACHE_PREFIXES = ['prophet-shell-'];
var SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png',
  'icon-512.png', 'ball.png', 'favicon.png', 'apple-touch-icon.png', 'snapshot.json', 'native-bridge.js', 'auth-config.js',
  'auth.js', 'tiers-config.js', 'tiers.js', 'push-config.js', 'sentry-config.js', 'observability.js',
  'always-live.js', 'ui-polish.js', 'grok-features.js', 'grok-chart.js', 'more-space.js', 'live-tape.js', 'space-upgrades.js', 'flayr-features.js', 'learn.js', 'nav-sheets.js', 'data-intelligence.js', 'ui-upgrades.js', 'vendor/supabase.js'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // addAll fails atomically; cache best-effort per file instead.
    return Promise.all(SHELL.map(function (u) {
      return c.add(u).catch(function () {});
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE && OWN_CACHE_PREFIXES.some(function (p) { return k.indexOf(p) === 0; }); })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Live data: network only, never cached. Same-origin snapshot/record and
  // every cross-origin feed must be fresh or fail honestly.
  var isShell = url.origin === self.location.origin &&
    SHELL.some(function (u) { return url.pathname.endsWith(u.replace('./', '/')) || url.pathname.endsWith('/'); }) &&
    !url.pathname.endsWith('snapshot.json');
  if (!isShell) return; // default network behavior
  // Shell: stale-while-revalidate so the app opens offline and updates itself.
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(e.request, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(e.request).then(function (r) {
        if (r && r.ok) c.put(e.request, r.clone());
        return r;
      }).catch(function () { return hit; });
      return hit || net;
    });
  }));
});

// Background Sync (Chromium; iOS Safari does not support it — the page also
// refreshes on visibilitychange/online, see always-live.js).
self.addEventListener('sync', function (e) {
  if (e.tag === 'prophet-record-refresh') {
    e.waitUntil(self.clients.matchAll({ type: 'window' }).then(function (cs) {
      cs.forEach(function (c) { c.postMessage({ type: 'prophet:refresh' }); });
    }));
  }
});

// Web Push: payload contract from the push sender (docs/always-live.md):
// { title, body, type: 'new_call'|'reversal'|'record', ticker, url }
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) {
    d = { body: e.data ? e.data.text() : '' };
  }
  var title = d.title || '🔮 The Prophet';
  var body = d.body || 'New paper call is live. Open for probabilities, grade and max price.';
  e.waitUntil(self.registration.showNotification(title, {
    body: body,
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    tag: d.ticker || 'prophet-call',
    renotify: true,
    data: { url: d.url || './', type: d.type || 'new_call', ticker: d.ticker || null }
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var target = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then(function (cs) {
      for (var i = 0; i < cs.length; i++) {
        if ('focus' in cs[i]) {
          cs[i].postMessage({ type: 'prophet:refresh' });
          return cs[i].focus();
        }
      }
      return self.clients.openWindow(target);
    }));
});
