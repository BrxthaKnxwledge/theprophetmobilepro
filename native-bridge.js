/* The Prophet — native bridge (Capacitor). No-ops on the web/PWA.
   Paper-only: notifications are informational alerts about paper calls.
   No orders, no real-money trading, no trading-account linking. */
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

  // --- Live Activity bridge (ActivityKit via SharedStore plugin) ---
  // JS forwards every rendered Pro call; Swift side starts/updates the
  // activity (ios-native/ProphetLiveActivity.swift). No-op until the
  // plugin method exists in the compiled build — never faked in UI.
  window.ProphetNative.updateLiveActivity = function (call) {
    if (P.SharedStore && P.SharedStore.updateLiveActivity) {
      P.SharedStore.updateLiveActivity({ value: JSON.stringify(call) })
        .catch(function () {});
    }
  };
  window.ProphetNative.endLiveActivity = function () {
    if (P.SharedStore && P.SharedStore.endLiveActivity) {
      P.SharedStore.endLiveActivity().catch(function () {});
    }
  };

  // --- Local window alerts: push fallback while APNs unconfigured ---
  // Schedules generic minute-1 alerts for the next N windows (default 24 =
  // 6h, refreshed on each app open / new call). Honest limit: a closed app
  // cannot compute the call, so the alert says to open — it never invents
  // a direction. Server push (docs/always-live.md) replaces this.
  window.ProphetNative.scheduleWindowAlerts = function (count) {
    if (!P.LocalNotifications) return Promise.resolve(0);
    var n = Math.min(count || 24, 48); // iOS pending-notification cap safety
    return P.LocalNotifications.requestPermissions().then(function (perm) {
      if (!perm || perm.display !== 'granted') return 0;
      var now = new Date();
      var next = new Date(now);
      next.setSeconds(0, 0);
      next.setMinutes(Math.floor(now.getMinutes() / 15) * 15 + 16); // :01/:16/:31/:46
      if (next <= now) next.setMinutes(next.getMinutes() + 15);
      var notes = [];
      for (var i = 0; i < n; i++) {
        var at = new Date(next.getTime() + i * 15 * 60000);
        notes.push({
          id: 700000 + Math.floor(at.getTime() / 900000) % 100000,
          title: '🔮 The Prophet — new window',
          body: 'Minute-1 paper call is forming. Open for direction, probabilities, grade, flip risk and max price.',
          schedule: { at: at }
        });
      }
      return P.LocalNotifications.schedule({ notifications: notes })
        .then(function () { return notes.length; });
    }).catch(function () { return 0; });
  };
  window.ProphetNative.cancelWindowAlerts = function () {
    if (!P.LocalNotifications) return Promise.resolve();
    return P.LocalNotifications.getPending().then(function (p) {
      var ids = (p.notifications || [])
        .filter(function (x) { return x.id >= 700000; })
        .map(function (x) { return { id: x.id }; });
      if (ids.length) return P.LocalNotifications.cancel({ notifications: ids });
    }).catch(function () {});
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


  // --- One refresh path for every wake-up (native improvements, Cap 7) ---
  function refreshNow() {
    var live = window.ProphetAlwaysLive;
    if (live && typeof live.refreshAll === 'function') {
      try { live.refreshAll(); return; } catch (e) { /* fall through */ }
    }
    ['pollRecord', 'pollMarket', 'pollSpot'].forEach(function (fn) {
      if (typeof window[fn] === 'function') { try { window[fn](); } catch (e) {} }
    });
  }
  window.ProphetNative.refresh = refreshNow;

  // --- Keep-awake while visible+foregrounded (optional plugin, graceful) ---
  var KEEP_AWAKE_WHILE_VISIBLE = true;
  var awakeHeld = false, appActive = true;
  function setAwake(on) {
    if (!P.KeepAwake || on === awakeHeld) return;
    awakeHeld = on;
    try {
      var call = on ? P.KeepAwake.keepAwake() : P.KeepAwake.allowSleep();
      if (call && call.catch) call.catch(function () { awakeHeld = false; });
    } catch (e) { awakeHeld = false; }
  }
  function syncAwake() { setAwake(KEEP_AWAKE_WHILE_VISIBLE && appActive && !document.hidden); }
  window.ProphetNative.keepAwake = function (on) {
    KEEP_AWAKE_WHILE_VISIBLE = false; setAwake(!!on);
  };
  document.addEventListener('visibilitychange', syncAwake);

  // --- OS network state -> prophet:network (always-live banner) ---
  if (P.Network) {
    var lastNet = null;
    function onNetwork(st) {
      var on = !!(st && st.connected);
      if (on === lastNet) return;
      lastNet = on;
      document.dispatchEvent(new CustomEvent('prophet:network', {
        detail: { online: on, type: (st && st.connectionType) || 'unknown' }
      }));
      if (on) refreshNow();
    }
    if (P.Network.getStatus) P.Network.getStatus().then(onNetwork).catch(function () {});
    if (P.Network.addListener) P.Network.addListener('networkStatusChange', onNetwork);
  }

  // --- External links -> system browser sheet ---
  if (P.Browser) {
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      var a = t && t.closest ? t.closest('a[href]') : null;
      if (!a) return;
      var href = a.getAttribute('href') || '';
      if (!/^https?:\/\//i.test(href)) return;
      var u;
      try { u = new URL(href, window.location.href); } catch (e) { return; }
      if (u.origin === window.location.origin) return;
      ev.preventDefault();
      P.Browser.open({ url: u.href }).catch(function () { window.location.href = u.href; });
    }, true);
  }

  // --- Native HTTP (no CORS) for feed reads; CapacitorHttp stays disabled
  // globally (no fetch patching), request() called directly. Missing plugin
  // rejects nativeUnavailable so jget falls back to fetch. ---
  window.ProphetNative.fetchJson = function (url, opts) {
    if (!P.CapacitorHttp || !P.CapacitorHttp.request) {
      var err = new Error('native http unavailable');
      err.nativeUnavailable = true;
      return Promise.reject(err);
    }
    var o = opts || {};
    return P.CapacitorHttp.request({
      url: url, method: o.method || 'GET',
      headers: o.headers || undefined,
      data: (function () {
        if (!o.body) return undefined;
        if (typeof o.body === 'string') {
          try { return JSON.parse(o.body); } catch (e) { return o.body; }
        }
        return o.body;
      })(),
      connectTimeout: 20000, readTimeout: 20000
    }).then(function (r) {
      if (!r || r.status < 200 || r.status >= 300) throw new Error(String(r && r.status));
      var d = r.data;
      if (typeof d === 'string') {
        try { return JSON.parse(d); } catch (e) { return d; }
      }
      return d;
    });
  };

  // --- Lifecycle: refresh on resume, badge clear ---
  if (P.App) {
    P.App.addListener('appStateChange', function (s) {
      appActive = !!(s && s.isActive);
      syncAwake();
      if (appActive) refreshNow(); // stale window after sleep -> refetch
      document.dispatchEvent(new CustomEvent('prophet:lifecycle', { detail: s }));
    });
  }

  // --- Android hardware back: opt-in handlers, default exit preserved ---
  var backHandlers = [];
  window.ProphetNative.onBack = function (fn) {
    if (typeof fn !== 'function') return function () {};
    backHandlers.push(fn);
    return function () {
      var i = backHandlers.indexOf(fn);
      if (i !== -1) backHandlers.splice(i, 1);
    };
  };
  if (P.App && Cap.getPlatform && Cap.getPlatform() === 'android') {
    P.App.addListener('backButton', function () {
      for (var i = backHandlers.length - 1; i >= 0; i--) {
        try { if (backHandlers[i]() === true) return; } catch (e) { /* keep going */ }
      }
      document.dispatchEvent(new CustomEvent('prophet:back'));
      if (P.App.exitApp) P.App.exitApp();
    });
  }
  syncAwake();
})();
