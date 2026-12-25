/* The Prophet — native bridge (Capacitor). No-ops on the web/PWA.
   Paper-only: notifications are informational alerts about paper calls.
   No orders, no real-money trading, no Kalshi account linking. */
(function () {
  'use strict';
  var Cap = window.Capacitor;
  var isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  window.ProphetNative = { isNative: isNative, pushToken: null };

  if (!isNative) return; // PWA/browser: existing behavior unchanged
  var P = Cap.Plugins || {};

  // --- Status bar / splash ---
  if (P.StatusBar) P.StatusBar.setStyle({ style: 'DARK' }).catch(function () {});
  if (P.SplashScreen) P.SplashScreen.hide().catch(function () {});

  // --- Haptics: flip warning = heavy double-tap pattern ---
  window.ProphetNative.flipHaptic = function () {
    if (!P.Haptics) return;
    P.Haptics.impact({ style: 'HEAVY' }).catch(function () {});
    setTimeout(function () { P.Haptics.impact({ style: 'HEAVY' }).catch(function () {}); }, 180);
  };
  window.ProphetNative.callHaptic = function () {
    if (P.Haptics) P.Haptics.impact({ style: 'MEDIUM' }).catch(function () {});
  };

  // --- Offline record cache (Preferences) ---
  // App code calls ProphetNative.cacheRecord(obj) whenever a fresh record
  // renders; on launch ProphetNative.loadCachedRecord() returns last known.
  window.ProphetNative.cacheRecord = function (obj) {
    if (!P.Preferences) return Promise.resolve();
    return P.Preferences.set({ key: 'prophetRecord', value: JSON.stringify({ at: Date.now(), data: obj }) });
  };
  window.ProphetNative.loadCachedRecord = function () {
    if (!P.Preferences) return Promise.resolve(null);
    return P.Preferences.get({ key: 'prophetRecord' }).then(function (r) {
      try { return r && r.value ? JSON.parse(r.value) : null; } catch (e) { return null; }
    });
  };
  // Widget data: written to shared App Group via native plugin shim
  // (see ios-native/SharedStore.swift — register as Capacitor plugin on Mac).
  window.ProphetNative.updateWidget = function (call) {
    if (P.SharedStore) P.SharedStore.setCall({ value: JSON.stringify(call) }).catch(function () {});
    window.ProphetNative.cacheRecord(call);
  };

  // --- Local notification fallback (works without a push server) ---
  window.ProphetNative.localAlert = function (title, body, id) {
    if (!P.LocalNotifications) return Promise.resolve();
    return P.LocalNotifications.requestPermissions().then(function () {
      return P.LocalNotifications.schedule({ notifications: [{
        id: id || Math.floor(Date.now() / 1000) % 100000,
        title: title, body: body, schedule: { at: new Date(Date.now() + 500) }
      }] });
    }).catch(function () {});
  };

  // --- Push registration + handling ---
  // Payload contract (server/APNs, to be built): 
  // { aps:{alert:{title,body},sound:"default"}, type:"new_call"|"reversal",
  //   ticker, direction, prob, grade, recommendation }
  window.ProphetNative.initPush = function () {
    if (!P.PushNotifications) return Promise.resolve(null);
    return P.PushNotifications.requestPermissions().then(function (perm) {
      if (perm.receive !== 'granted') return null;
      return P.PushNotifications.register();
    }).catch(function () { return null; });
  };
  if (P.PushNotifications) {
    P.PushNotifications.addListener('registration', function (t) {
      window.ProphetNative.pushToken = t.value;
      // auth.js registers the token in Supabase push_tokens (user_id when
      // signed in, anonymous guest token otherwise). No APNs sending server
      // exists yet; until then localAlert() is the working alert path.
      document.dispatchEvent(new CustomEvent('prophet:push-token', { detail: { token: t.value } }));
    });
    P.PushNotifications.addListener('registrationError', function () { /* fall back to local */ });
    P.PushNotifications.addListener('pushNotificationReceived', function (n) {
      var d = (n && n.data) || {};
      if (d.type === 'reversal') window.ProphetNative.flipHaptic();
      else window.ProphetNative.callHaptic();
      document.dispatchEvent(new CustomEvent('prophet:push', { detail: n }));
    });
    P.PushNotifications.addListener('pushNotificationActionPerformed', function (a) {
      document.dispatchEvent(new CustomEvent('prophet:push-tap', { detail: a }));
    });
  }

  // --- Lifecycle: refresh on resume, badge clear ---
  if (P.App) {
    P.App.addListener('appStateChange', function (s) {
      document.dispatchEvent(new CustomEvent('prophet:lifecycle', { detail: s }));
    });
  }
})();
