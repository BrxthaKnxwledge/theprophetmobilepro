/* The Prophet — always-live layer (web PWA + native bridge hooks).
   Owner approved 2026-12-25. Display/delivery only: zero model weight,
   never touches v1.4.1 probabilities, gates, or the official call.
   - Install guidance (Add to Home Screen), dismissible + remembered
   - Pro-gated alerts toggle: Web Push subscribe when configured,
     honest not-yet state while VAPID/push API placeholders remain
   - Refresh on visibilitychange / online / SW message; offline banner
   - Native: forwards each rendered call to widget/Live Activity bridge
     and schedules local window alerts as push fallback (Pro only) */
(function () {
  'use strict';
  var cfg = window.ProphetPushConfig || {};
  var configured = !!(cfg.vapidPublicKey && cfg.vapidPublicKey.indexOf('YOUR-') !== 0 &&
    cfg.pushApiUrl && cfg.pushApiUrl.indexOf('YOUR-') === -1);
  var isNative = !!(window.ProphetNative && window.ProphetNative.isNative);
  var standalone = window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;
  var isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);

  function isPro() { return !!(window.ProphetTiers && ProphetTiers.isPro()); }
  function el(tag, style, text) {
    var e = document.createElement(tag);
    if (style) e.style.cssText = style;
    if (text) e.textContent = text;
    return e;
  }
  var CARD = 'border:1px solid rgba(167,139,250,.35);border-radius:18px;' +
    'padding:16px;margin:12px 0;background:linear-gradient(160deg,rgba(45,20,90,.75),rgba(29,15,61,.72))';
  var BTN = 'background:rgba(0,0,0,.3);color:#f3efff;border:1px solid #7c3aed;' +
    'border-radius:10px;padding:9px 13px;margin:4px 4px 4px 0;font-weight:700';

  // ---------- Refresh wiring (record + feeds) ----------
  function refreshAll() {
    ['pollRecord', 'pollMarket', 'pollSpot'].forEach(function (fn) {
      if (typeof window[fn] === 'function') { try { window[fn](); } catch (e) {} }
    });
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) refreshAll();
  });
  window.addEventListener('online', function () { setOffline(false); refreshAll(); });
  window.addEventListener('offline', function () { setOffline(true); });
  // Native shell: OS network state beats navigator.onLine in a WebView;
  // native-bridge.js relays it as 'prophet:network'.
  document.addEventListener('prophet:network', function (e) {
    setOffline(!(e.detail && e.detail.online));
  });
  if ('serviceWorker' in navigator && !isNative) {
    navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.type === 'prophet:refresh') refreshAll();
    });
  }
  var offlineBar = null;
  function setOffline(off) {
    if (off && !offlineBar) {
      offlineBar = el('div', 'position:sticky;top:0;z-index:50;background:#3b0764;' +
        'border:1px solid #f6c453;color:#fde68a;border-radius:12px;padding:9px 12px;' +
        'font-weight:800;font-size:12px;margin:8px 0',
        '⚠ OFFLINE — showing last loaded shell. Live call and record need a connection; nothing here is current.');
      document.body.insertBefore(offlineBar, document.body.firstChild);
    } else if (!off && offlineBar) { offlineBar.remove(); offlineBar = null; }
  }
  if (!navigator.onLine) setOffline(true);

  // ---------- Install guidance ----------
  function maybeInstallCard(anchor) {
    if (standalone || isNative) return;
    try { if (localStorage.getItem('prophet.installDismissed') === '1') return; } catch (e) {}
    var card = el('div', CARD);
    card.id = 'installCard';
    card.appendChild(el('h2', '', '📲 Put The Prophet on your Home Screen'));
    card.appendChild(el('div', 'color:#bdb0dc;font-size:13px;line-height:1.6',
      isIOS
        ? 'On iPhone: tap Share, then “Add to Home Screen.” The installed app opens full-screen and is the only way web alerts can reach a closed phone (iOS 16.4+).'
        : 'Install from your browser menu (“Install app” / “Add to Home Screen”) for full-screen open and alerts when closed.'));
    var later = el('button', BTN, 'Not now');
    later.onclick = function () {
      try { localStorage.setItem('prophet.installDismissed', '1'); } catch (e) {}
      card.remove();
    };
    card.appendChild(later);
    anchor.parentNode.insertBefore(card, anchor.nextSibling);
  }

  // ---------- Alerts card (Pro-gated) ----------
  function urlB64ToUint8(b64) {
    var pad = '='.repeat((4 - b64.length % 4) % 4);
    var raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function alertsCard(anchor) {
    var card = el('div', CARD);
    card.id = 'alertsCard';
    card.appendChild(el('h2', '', '🔔 Always-live alerts'));
    var status = el('div', 'color:#bdb0dc;font-size:13px;line-height:1.6');
    var btn = el('button', BTN, '');
    card.appendChild(status); card.appendChild(btn);
    anchor.parentNode.insertBefore(card, anchor.nextSibling);

    function render() {
      if (!isPro()) {
        status.textContent = 'Push alerts for each new live call are Prophet Pro. Free keeps the delayed call + full public record.';
        btn.textContent = '🔮 Start 7-day free trial';
        btn.onclick = function () { if (window.ProphetTiers) ProphetTiers.showPaywall('pushAlerts'); };
        return;
      }
      if (isNative) {
        status.textContent = 'Native alerts: local window alerts are scheduled on this device; server push turns on with the App Store build + APNs setup.';
        btn.textContent = 'Enable alerts on this device';
        btn.onclick = function () {
          if (window.ProphetNative.initPush) ProphetNative.initPush();
          if (window.ProphetNative.scheduleWindowAlerts) {
            ProphetNative.scheduleWindowAlerts(24).then(function (n) {
              status.textContent = 'Scheduled ' + n + ' local window alerts (next 6 hours, refreshed each open). Server push pending APNs.';
            });
          }
        };
        return;
      }
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        status.textContent = isIOS && !standalone
          ? 'iPhone web alerts need the Home Screen app first: Share → Add to Home Screen, then open Prophet from there and enable alerts.'
          : 'This browser does not support web push. The record still auto-updates whenever the app is open.';
        btn.style.display = 'none';
        return;
      }
      if (!configured) {
        status.textContent = 'Alert delivery is being set up (push server not configured yet) — you are NOT subscribed and nothing is faked. The record auto-updates every 15s while open and refreshes on reopen.';
        btn.textContent = 'Alerts coming soon';
        btn.disabled = true; btn.style.opacity = '.55';
        return;
      }
      navigator.serviceWorker.ready.then(function (reg) {
        return reg.pushManager.getSubscription();
      }).then(function (sub) {
        btn.disabled = false; btn.style.opacity = '';
        if (sub) {
          status.textContent = '✅ Alerts on for this device — new live call each window. Paper only.';
          btn.textContent = 'Turn alerts off';
          btn.onclick = function () {
            fetch(cfg.pushApiUrl + '/unsubscribe', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ endpoint: sub.endpoint })
            }).catch(function () {}).then(function () { return sub.unsubscribe(); })
              .then(render).catch(render);
          };
        } else {
          status.textContent = 'Get the live call pushed each window, even with the app closed.';
          btn.textContent = 'Enable alerts';
          btn.onclick = function () {
            Notification.requestPermission().then(function (perm) {
              if (perm !== 'granted') {
                status.textContent = 'Notifications were not allowed. Enable them in browser/site settings, then try again.';
                return null;
              }
              return navigator.serviceWorker.ready.then(function (reg) {
                return reg.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: urlB64ToUint8(cfg.vapidPublicKey)
                });
              });
            }).then(function (sub) {
              if (!sub) return;
              return fetch(cfg.pushApiUrl + '/subscribe', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ subscription: sub.toJSON(), tier: 'pro' })
              }).then(function (r) {
                if (!r.ok) throw new Error('push api ' + r.status);
                render();
              });
            }).catch(function () {
              status.textContent = 'Could not subscribe right now — not subscribed. Try again when back online.';
            });
          };
        }
      }).catch(function () {
        status.textContent = 'Alert status unavailable right now — not assumed subscribed.';
        btn.style.display = 'none';
      });
    }
    document.addEventListener('prophet:tier', render);
    render();
  }

  // ---------- Native: widget / Live Activity / local fallback ----------
  var lastTicker = null;
  document.addEventListener('prophet:call', function (e) {
    var c = e.detail || {};
    if (!isPro()) return; // live payload is Pro; free never receives it
    if (isNative && window.ProphetNative.updateWidget) ProphetNative.updateWidget(c);
    if (isNative && window.ProphetNative.updateLiveActivity) ProphetNative.updateLiveActivity(c);
    if (c.ticker && c.ticker !== lastTicker) {
      lastTicker = c.ticker;
      if (isNative && window.ProphetNative.scheduleWindowAlerts) {
        ProphetNative.scheduleWindowAlerts(24); // keep fallback window rolling
      }
      // Background-sync registration where supported (Chromium).
      if (!isNative && 'serviceWorker' in navigator && 'SyncManager' in window) {
        navigator.serviceWorker.ready.then(function (reg) {
          return reg.sync.register('prophet-record-refresh');
        }).catch(function () {});
      }
    }
  });

  function mount() {
    var anchor = document.getElementById('quickCard') || document.body.firstChild;
    if (!anchor || !anchor.parentNode) return;
    alertsCard(anchor);
    maybeInstallCard(anchor);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else mount();

  window.ProphetAlwaysLive = { setOffline: setOffline, refreshAll: refreshAll, configured: configured };
})();
