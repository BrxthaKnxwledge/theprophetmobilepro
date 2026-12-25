/* The Prophet — free / Prophet Pro ($25/month) tiers.
   Owner decision 2026-12-25: FREE = public proof + DELAYED call (previous
   graded window, labeled history, never live): full lifetime record, $5
   book, evidence scoreboard, Prophecies Fulfilled, learning basics.
   PRO = LIVE call + speed/depth. 7-day free trial for all new subscribers;
   promo codes (Apple offer codes / RevenueCat promotional entitlements)
   for owner's people. Same model/record for every tier — Pro never
   promises better picks or accuracy. Paper-only.
   Purchases: Apple In-App Purchase via RevenueCat (StoreKit). No external
   payment links inside the iOS app (App Store guideline 3.1.1).
   Unconfigured (no RevenueCat key / web) => free tier, paywall shows an
   honest "coming soon" state. No fake purchases, ever. */
(function () {
  'use strict';
  var cfg = window.ProphetTiersConfig || {};
  var configured = !!(cfg.revenueCatIosApiKey &&
    cfg.revenueCatIosApiKey.indexOf('YOUR-') === -1);
  var Cap = window.Capacitor;
  var isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  var Purchases = (Cap && Cap.Plugins && Cap.Plugins.Purchases) || null;

  var FREE_FEATURES = ['delayedCall', 'lifetimeRecord', 'fiveDollarBook',
    'evidenceScoreboard', 'propheciesFulfilled', 'recentCalls',
    'learningBasics', 'guestAccount'];
  var PRO_FEATURES = ['liveCall', 'quickCall', 'probabilities', 'grade',
    'flipRisk', 'tradeDecision', 'maxPrice', 'pushAlerts',
    'widgetLiveActivity', 'fullHistory', 'historyExport', 'deepScoreboard',
    'reversalDetail', 'fullCourse', 'customAlertRules', 'savedWindowsNotes'];

  var state = { tier: 'free', configured: configured, native: isNative,
    product: null, expiresAt: null, trialing: false, trialEndsAt: null,
    promo: false, willRenew: null };
  var listeners = [];

  function emit() {
    listeners.forEach(function (fn) { try { fn(state); } catch (e) {} });
    document.dispatchEvent(new CustomEvent('prophet:tier', { detail: state }));
    renderProButton();
  }
  function isPro() { return state.tier === 'pro'; }
  function has(feature) {
    if (FREE_FEATURES.indexOf(feature) !== -1) return true;
    if (PRO_FEATURES.indexOf(feature) !== -1) return isPro();
    return false;
  }
  // Gate helper: returns true if allowed; otherwise opens paywall.
  function requirePro(feature) {
    if (has(feature)) return true;
    showPaywall(feature);
    return false;
  }

  function applyCustomerInfo(info) {
    var ent = info && info.entitlements && info.entitlements.active &&
      info.entitlements.active[cfg.entitlementId || 'pro'];
    state.tier = ent ? 'pro' : 'free'; // trialing/promo = full Pro access
    state.expiresAt = ent ? (ent.expirationDate || null) : null;
    // RevenueCat periodType: NORMAL | TRIAL | INTRO. Introductory free
    // trial reports TRIAL; promotional grants report store PROMOTIONAL.
    state.trialing = !!(ent && ent.periodType === 'TRIAL');
    state.trialEndsAt = state.trialing ? state.expiresAt : null;
    state.promo = !!(ent && (ent.store === 'PROMOTIONAL' ||
      ent.periodType === 'PROMOTIONAL'));
    state.willRenew = ent ? (ent.willRenew !== false) : null;
    emit();
  }
  function trialDaysLeft() {
    if (!state.trialing || !state.trialEndsAt) return null;
    return Math.max(0, Math.ceil((new Date(state.trialEndsAt) - Date.now()) / 86400000));
  }

  function init() {
    if (!configured || !isNative || !Purchases) { emit(); return Promise.resolve(state); }
    return Purchases.configure({ apiKey: cfg.revenueCatIosApiKey })
      .then(function () { return Purchases.getCustomerInfo(); })
      .then(function (r) { applyCustomerInfo(r.customerInfo); return state; })
      .catch(function () { state.tier = 'free'; emit(); return state; });
  }

  function loadProduct() {
    if (!configured || !isNative || !Purchases) return Promise.resolve(null);
    return Purchases.getOfferings().then(function (offerings) {
      var pkgs = offerings && offerings.current && offerings.current.availablePackages;
      if (pkgs && pkgs.length) {
        state.product = pkgs.filter(function (p) {
          return p.product && p.product.identifier === cfg.productId;
        })[0] || pkgs[0];
      }
      return state.product;
    }).catch(function () { return null; });
  }

  function purchase() {
    if (!configured || !isNative || !Purchases) {
      return Promise.resolve({ ok: false, comingSoon: true,
        error: 'Prophet Pro is not switched on yet. Everything free keeps working.' });
    }
    return loadProduct().then(function (pkg) {
      if (!pkg) return { ok: false, error: 'Pro plan unavailable right now. Try again later.' };
      return Purchases.purchasePackage({ aPackage: pkg }).then(function (r) {
        applyCustomerInfo(r.customerInfo);
        return { ok: isPro() };
      });
    }).catch(function (e) {
      if (e && (e.userCancelled || e.code === '1')) return { ok: false, cancelled: true };
      return { ok: false, error: 'Purchase did not complete. You were not charged by us.' };
    });
  }

  function restore() {
    if (!configured || !isNative || !Purchases) {
      return Promise.resolve({ ok: false, comingSoon: true,
        error: 'Restore is available in the iOS app once Pro launches.' });
    }
    return Purchases.restorePurchases().then(function (r) {
      applyCustomerInfo(r.customerInfo);
      return { ok: true, tier: state.tier };
    }).catch(function () { return { ok: false, error: 'Restore failed. Try again.' }; });
  }

  // Promo codes: Apple offer-code redemption sheet (StoreKit) via
  // RevenueCat. Owner's people redeem codes generated in App Store
  // Connect (offer codes) or RevenueCat promotional entitlements.
  function redeemPromo() {
    if (!isNative || !Purchases || !Purchases.presentCodeRedemptionSheet) {
      return Promise.resolve({ ok: false, comingSoon: true,
        error: 'Promo codes redeem in the iOS app (App Store offer codes). On the web, ask the owner for access.' });
    }
    return Purchases.presentCodeRedemptionSheet().then(function () {
      return Purchases.getCustomerInfo();
    }).then(function (r) {
      applyCustomerInfo(r.customerInfo);
      return { ok: true, tier: state.tier };
    }).catch(function () {
      return { ok: false, error: 'Code redemption did not complete. Check the code and try again.' };
    });
  }

  /* ---------- paywall UI (black-purple, matches app) ---------- */
  var sheet = null, proBtn = null;
  function el(tag, css, text) {
    var n = document.createElement(tag);
    if (css) n.style.cssText = css;
    if (text) n.textContent = text;
    return n;
  }
  function row(free, pro) {
    var r = el('div', 'display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-bottom:1px solid #2a1650;font-size:13px');
    r.appendChild(el('span', 'color:#e9e2ff', free));
    r.appendChild(el('span', 'color:#c4b5fd;font-weight:700;text-align:right', pro));
    return r;
  }
  function showPaywall(feature) {
    closePaywall();
    var overlay = el('div', 'position:fixed;inset:0;background:rgba(5,2,12,.72);z-index:9998;display:flex;align-items:flex-end;justify-content:center');
    overlay.id = 'prophet-paywall';
    var card = el('div', 'background:linear-gradient(180deg,#160a2e,#0b0614);color:#fff;width:100%;max-width:460px;max-height:92vh;overflow:auto;border-radius:22px 22px 0 0;border:1px solid #4c2a85;padding:20px 20px 28px;font-family:-apple-system,system-ui,sans-serif;box-sizing:border-box');
    card.appendChild(el('div', 'width:44px;height:5px;background:#4c2a85;border-radius:99px;margin:0 auto 14px'));
    card.appendChild(el('div', 'text-align:center;font-size:30px', '🔮'));
    card.appendChild(el('div', 'text-align:center;font-weight:800;font-size:21px;letter-spacing:1px', 'PROPHET PRO'));
    card.appendChild(el('div', 'text-align:center;color:#a7f3d0;font-size:15px;font-weight:800;margin:6px 0 4px',
      '7 days free, then $25/month. Cancel anytime.'));
    card.appendChild(el('div', 'text-align:center;color:#b79cff;font-size:13px;margin:2px 0 4px',
      'Same Prophet, same record — Pro is the live call, speed and depth.'));
    var price = el('div', 'text-align:center;margin:10px 0 2px');
    price.appendChild(el('span', 'font-size:34px;font-weight:800', '$25'));
    price.appendChild(el('span', 'color:#b79cff;font-size:14px', ' / month'));
    card.appendChild(price);
    card.appendChild(el('div', 'text-align:center;color:#c4b5fd;font-size:12.5px;line-height:1.7;margin-top:6px',
      'Day 0: full Pro access, no charge · Day 5: we remind you · Day 7: $25/month begins unless cancelled'));
    if (state.trialing) {
      card.appendChild(el('div', 'text-align:center;color:#a7f3d0;font-size:13px;font-weight:700;margin-top:6px',
        'Your free trial is active — ' + trialDaysLeft() + ' day(s) left' +
        (state.trialEndsAt ? ' (ends ' + new Date(state.trialEndsAt).toLocaleDateString() + ')' : '') +
        '. Cancel in App Store settings before it ends to pay nothing.'));
    }
    card.appendChild(el('div', 'font-size:11px;letter-spacing:1px;color:#8b7bb8;margin:16px 0 4px', 'FREE — THE PROOF STAYS PUBLIC'));
    [['Delayed call (previous graded window)', '✓ Free'],
     ['Full lifetime record + $5 book', '✓ Free'],
     ['Evidence scoreboard + Prophecies Fulfilled', '✓ Free'],
     ['Learning basics', '✓ Free']].forEach(function (r) { card.appendChild(row(r[0], r[1])); });
    card.appendChild(el('div', 'font-size:11px;letter-spacing:1px;color:#8b7bb8;margin:16px 0 4px', 'PRO ADDS'));
    [['LIVE call: probabilities, grade, flip risk, max price', 'Pro'],
     ['Push alerts: new call, flip, PAPER TRADE', 'Pro'],
     ['Home-screen widget + Live Activity', 'Pro'],
     ['Full history, search + export', 'Pro'],
     ['Deep scoreboard: calibration, Brier vs market', 'Pro'],
     ['Reversal Advisory detail', 'Pro'],
     ['Full 10-module trading course', 'Pro'],
     ['Custom alert rules, saved windows + notes', 'Pro']].forEach(function (r) { card.appendChild(row(r[0], r[1])); });

    var status = el('div', 'text-align:center;font-size:13px;color:#fbbf24;min-height:18px;margin:14px 0 8px');
    card.appendChild(status);

    var buy = el('button', 'width:100%;padding:14px;border:none;border-radius:13px;background:#7c3aed;color:#fff;font-weight:800;font-size:16px',
      configured && isNative ? 'Start 7-day free trial' : 'Prophet Pro — coming soon');
    buy.onclick = function () {
      buy.disabled = true; status.textContent = '';
      purchase().then(function (r) {
        buy.disabled = false;
        if (r.ok) { status.style.color = '#a7f3d0'; status.textContent = 'Welcome to Pro. 🔮'; setTimeout(closePaywall, 900); }
        else if (!r.cancelled) status.textContent = r.error || '';
      });
    };
    card.appendChild(buy);

    var restoreBtn = el('button', 'width:100%;padding:12px;border:1px solid #4c2a85;border-radius:13px;background:transparent;color:#c4b5fd;font-weight:700;font-size:14px;margin-top:10px', 'Restore purchases');
    restoreBtn.onclick = function () {
      restore().then(function (r) {
        status.style.color = r.ok && r.tier === 'pro' ? '#a7f3d0' : '#fbbf24';
        status.textContent = r.ok ? (r.tier === 'pro' ? 'Pro restored. 🔮' : 'No active Pro subscription found.') : (r.error || '');
      });
    };
    card.appendChild(restoreBtn);

    var promoBtn = el('button', 'width:100%;padding:12px;border:none;background:transparent;color:#c4b5fd;font-weight:700;font-size:14px;margin-top:4px', 'Have a promo code?');
    promoBtn.onclick = function () {
      redeemPromo().then(function (r) {
        status.style.color = r.ok && r.tier === 'pro' ? '#a7f3d0' : '#fbbf24';
        status.textContent = r.ok ? (r.tier === 'pro' ? 'Promo applied — welcome to Pro. 🔮' : 'No Pro access from that code yet.') : (r.error || '');
        if (r.ok && r.tier === 'pro') setTimeout(closePaywall, 1200);
      });
    };
    card.appendChild(promoBtn);

    var links = el('div', 'text-align:center;font-size:12px;color:#8b7bb8;margin-top:14px;line-height:1.7');
    links.innerHTML = '7-day free trial for new subscribers, then $25/month auto-renews until cancelled in App Store settings. Cancel at least 24h before trial end to avoid charge. ' +
      '<a href="' + (cfg.manageSubscriptionUrl || 'https://apps.apple.com/account/subscriptions') + '" style="color:#c4b5fd">Manage subscription</a><br>' +
      '<a href="' + (cfg.termsUrl || '#') + '" style="color:#c4b5fd">Terms</a> · ' +
      '<a href="' + (cfg.privacyUrl || '#') + '" style="color:#c4b5fd">Privacy</a>';
    card.appendChild(links);
    card.appendChild(el('div', 'text-align:center;font-size:11.5px;color:#8b7bb8;margin-top:10px;line-height:1.6',
      'Pro does not change the calls or promise better accuracy. Paper trading only — no real money, no orders, ever.'));
    var close = el('button', 'width:100%;padding:12px;border:none;background:transparent;color:#b79cff;font-weight:700;font-size:14px;margin-top:6px', 'Continue free');
    close.onclick = closePaywall;
    card.appendChild(close);
    overlay.appendChild(card);
    overlay.onclick = function (e) { if (e.target === overlay) closePaywall(); };
    document.body.appendChild(overlay);
    sheet = overlay;
  }
  function closePaywall() {
    if (sheet && sheet.parentNode) sheet.parentNode.removeChild(sheet);
    sheet = null;
  }

  function renderProButton() {
    if (!document.body) return;
    if (!proBtn) {
      proBtn = el('button', 'position:fixed;right:14px;bottom:86px;z-index:9990;background:rgba(124,58,237,.28);border:1px solid #7c3aed;color:#fff;border-radius:999px;padding:7px 13px;font-size:12px;font-weight:800;font-family:-apple-system,system-ui,sans-serif');
      proBtn.onclick = function () { showPaywall(); };
      document.body.appendChild(proBtn);
    }
    proBtn.textContent = state.trialing ? '🔮 Pro trial · ' + trialDaysLeft() + 'd left' : isPro() ? '🔮 Pro' : '🔮 Try Pro free';
  }

  window.ProphetTiers = {
    init: init, state: function () { return state; },
    isPro: isPro, has: has, requirePro: requirePro,
    purchase: purchase, restore: restore, redeemPromo: redeemPromo,
    trialDaysLeft: trialDaysLeft,
    showPaywall: showPaywall, closePaywall: closePaywall,
    FREE_FEATURES: FREE_FEATURES, PRO_FEATURES: PRO_FEATURES,
    onChange: function (fn) { listeners.push(fn); }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { renderProButton(); init(); });
  } else { renderProButton(); init(); }
})();
