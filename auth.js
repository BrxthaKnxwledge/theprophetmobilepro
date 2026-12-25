/* The Prophet — OPTIONAL login, aligned with free/Pro tiers.
   Guest = Free delayed call + public record. Signed-in = same Free
   tier + synced preferences/push/saved windows (sign-in alone does
   NOT unlock live). Prophet Pro ($25/month, 7-day trial) = live call.
   Sign in with Apple (native Capacitor plugin) + email magic link,
   backend Supabase. Paper-only unchanged; no trading account, no money.
   Unconfigured backend => friendly guest Free state, never fake Pro. */
(function () {
  'use strict';
  var cfg = window.ProphetAuthConfig || {};
  var configured = !!(cfg.supabaseUrl && cfg.supabaseAnonKey &&
    cfg.supabaseUrl.indexOf('YOUR-') === -1 && cfg.supabaseAnonKey.indexOf('YOUR-') === -1);
  var Cap = window.Capacitor;
  var isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  var P = (Cap && Cap.Plugins) || {};
  var client = null, session = null, listeners = [];

  if (configured && window.supabase && window.supabase.createClient) {
    client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
  }

  function emit() {
    var state = { configured: configured, user: session ? session.user : null, guest: !session };
    listeners.forEach(function (fn) { try { fn(state); } catch (e) {} });
    document.dispatchEvent(new CustomEvent('prophet:auth', { detail: state }));
    renderAccountButton();
  }
  function notConfigured() {
    return { ok: false, error: 'Accounts are not switched on yet. Guest Free (delayed call + public record) keeps working.' };
  }

  /* ---------- guest preferences (localStorage, same keys the app uses) --- */
  function guestPrefs() {
    var p = {};
    try { p.view = localStorage.getItem('prophetView') || null; } catch (e) {}
    try { p.session = JSON.parse(localStorage.getItem('prophetSession') || '[]'); } catch (e) { p.session = []; }
    return p;
  }
  // On first sign-in, merge guest prefs up; server prefs win on later logins.
  function mergeGuestPrefs() {
    if (!client || !session) return Promise.resolve();
    var uid = session.user.id, g = guestPrefs();
    return client.from('preferences').select('*').eq('user_id', uid).maybeSingle()
      .then(function (r) {
        if (r.data) { // existing account prefs -> apply locally
          try { if (r.data.view) localStorage.setItem('prophetView', r.data.view); } catch (e) {}
          return null;
        }
        return client.from('preferences').insert({
          user_id: uid, view: g.view, alerts_enabled: true
        });
      }).catch(function () {});
  }

  /* ---------- push token registration (user_id or anonymous device) ----- */
  function registerPushToken(token) {
    if (!client || !token) return Promise.resolve();
    var row = {
      token: token, platform: 'ios',
      user_id: session ? session.user.id : null,
      updated_at: new Date().toISOString()
    };
    return client.from('push_tokens').upsert(row, { onConflict: 'token' })
      .then(function () {}, function () {});
  }
  document.addEventListener('prophet:push-token', function (e) {
    if (e.detail && e.detail.token) registerPushToken(e.detail.token);
  });

  /* ---------- session lifecycle ----------------------------------------- */
  function onSession(s) {
    session = s || null;
    emit();
    if (session) {
      mergeGuestPrefs();
      if (window.ProphetNative && ProphetNative.pushToken) registerPushToken(ProphetNative.pushToken);
      else if (window.ProphetNative && ProphetNative.initPush) ProphetNative.initPush();
    }
  }
  if (client) {
    client.auth.getSession().then(function (r) { onSession(r.data && r.data.session); });
    client.auth.onAuthStateChange(function (_evt, s) { onSession(s); });
  }

  /* ---------- deep-link return (magic link / OAuth) ---------------------- */
  function handleCallbackUrl(url) {
    if (!client || !url || url.indexOf(cfg.deepLinkScheme + '://') !== 0) return;
    try {
      var u = new URL(url);
      var code = u.searchParams.get('code');
      var hash = new URLSearchParams((u.hash || '').replace(/^#/, ''));
      if (code) { // PKCE flow
        client.auth.exchangeCodeForSession(code).then(function (r) {
          if (r.data) onSession(r.data.session);
          showSheetMessage(r.error ? 'That link expired. Request a new one.' : 'Signed in. Welcome back.');
        });
      } else if (hash.get('access_token')) { // implicit flow fallback
        client.auth.setSession({
          access_token: hash.get('access_token'),
          refresh_token: hash.get('refresh_token')
        }).then(function (r) {
          if (r.data) onSession(r.data.session);
          showSheetMessage(r.error ? 'That link expired. Request a new one.' : 'Signed in. Welcome back.');
        });
      }
    } catch (e) { /* ignore malformed links; guest mode continues */ }
  }
  if (isNative && P.App) {
    P.App.addListener('appUrlOpen', function (e) { handleCallbackUrl(e && e.url); });
    if (P.App.getLaunchUrl) P.App.getLaunchUrl().then(function (r) {
      if (r && r.url) handleCallbackUrl(r.url);
    }).catch(function () {});
  }

  /* ---------- sign-in methods ------------------------------------------- */
  function randomNonce() {
    var a = new Uint8Array(16);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a)
      : a.forEach(function (_v, i) { a[i] = Math.floor(Math.random() * 256); });
    return Array.from(a).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  function sha256Hex(text) {
    if (!(window.crypto && crypto.subtle)) return Promise.resolve(text);
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (buf) {
      return Array.from(new Uint8Array(buf)).map(function (b) {
        return b.toString(16).padStart(2, '0');
      }).join('');
    });
  }

  function signInWithApple() {
    if (!client) return Promise.resolve(notConfigured());
    if (!isNative || !P.SignInWithApple) {
      // Web fallback: Supabase-hosted Apple OAuth.
      return client.auth.signInWithOAuth({
        provider: 'apple', options: { redirectTo: cfg.authCallbackUrl }
      }).then(function (r) {
        return r.error ? { ok: false, error: r.error.message } : { ok: true };
      });
    }
    var rawNonce = randomNonce();
    return sha256Hex(rawNonce).then(function (hashed) {
      return P.SignInWithApple.authorize({
        clientId: cfg.appleClientId,
        redirectURI: cfg.appleRedirectUri,
        scopes: 'email name',
        state: randomNonce(),
        nonce: hashed
      });
    }).then(function (res) {
      var token = res && res.response && res.response.identityToken;
      if (!token) return { ok: false, error: 'Apple sign-in did not return a token.' };
      return client.auth.signInWithIdToken({ provider: 'apple', token: token, nonce: rawNonce })
        .then(function (r) {
          if (r.error) return { ok: false, error: r.error.message };
          onSession(r.data.session);
          return { ok: true };
        });
    }).catch(function (e) {
      // User cancelled the Apple sheet: not an error worth alarming about.
      var msg = (e && (e.message || e.code)) || '';
      if (/cancel/i.test(String(msg))) return { ok: false, cancelled: true };
      return { ok: false, error: 'Apple sign-in failed. Guest Free (delayed) still works.' };
    });
  }

  function signInWithEmail(email) {
    if (!client) return Promise.resolve(notConfigured());
    email = String(email || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return Promise.resolve({ ok: false, error: 'Enter a valid email address.' });
    }
    return client.auth.signInWithOtp({
      email: email, options: { emailRedirectTo: cfg.authCallbackUrl }
    }).then(function (r) {
      return r.error ? { ok: false, error: r.error.message }
        : { ok: true, message: 'Check your email — tap the link and you will land back here signed in.' };
    });
  }

  function signOut() {
    if (!client) { onSession(null); return Promise.resolve({ ok: true }); }
    return client.auth.signOut().then(function () {
      onSession(null); return { ok: true };
    }).catch(function () { onSession(null); return { ok: true }; });
  }

  /* Account deletion — Apple Guideline 5.1.1(v): in-app, complete.
     Calls the delete_my_account() RPC (see supabase/schema.sql), which
     removes profile/preferences/push tokens/saved windows and the auth
     user. Requires the security-definer function deployed by owner. */
  function deleteAccount() {
    if (!client || !session) return Promise.resolve(notConfigured());
    return client.rpc('delete_my_account').then(function (r) {
      if (r.error) return { ok: false, error: 'Deletion failed: ' + r.error.message };
      return signOut().then(function () { return { ok: true }; });
    });
  }

  /* ---------- saved windows ---------------------------------------------- */
  function saveWindow(w) {
    if (!client || !session) return Promise.resolve(notConfigured());
    return client.from('saved_windows').insert({
      user_id: session.user.id, ticker: w.ticker, direction: w.direction,
      prob_up: w.probUp, grade: w.grade, recommendation: w.recommendation,
      window_start: w.windowStart || null, note: w.note || null
    }).then(function (r) {
      return r.error ? { ok: false, error: r.error.message } : { ok: true };
    });
  }

  /* ---------- UI: account button + login sheet (black-purple) ------------ */
  var sheet, msgEl, emailEl, accountBtn;
  function el(tag, css, text) {
    var n = document.createElement(tag);
    if (css) n.style.cssText = css;
    if (text) n.textContent = text;
    return n;
  }
  function showSheetMessage(t) {
    if (msgEl) { msgEl.textContent = t; }
    if (sheet && t) sheet.style.display = 'flex';
  }
  function tierInfo() {
    var owner = false;
    try { owner = localStorage.getItem('prophet.ownerPreview') === '1'; } catch (e) {}
    var T = window.ProphetTiers;
    if (T && T.isOwnerPreview && T.isOwnerPreview()) owner = true;
    var pro = owner || !!(T && T.isPro && T.isPro());
    var st = (T && T.state && T.state()) || {};
    var trialDays = (T && T.trialDaysLeft && T.trialDaysLeft());
    return { ownerPreview: owner, pro: pro, trialing: !!st.trialing,
      trialDays: trialDays, signedIn: !!session };
  }
  function tierLabel() {
    var t = tierInfo();
    if (t.ownerPreview) return '🔮 Pro · Owner preview';
    if (t.pro && t.trialing) return '🔮 Pro trial' + (t.trialDays != null ? ' · ' + t.trialDays + 'd left' : '');
    if (t.pro) return '🔮 Pro · Live';
    return t.signedIn ? '👤 Account · Free' : '👤 Sign in · Free';
  }
  function tierStatusText() {
    var t = tierInfo();
    if (t.ownerPreview) return 'Current tier: Pro · Owner preview (this device only, not a subscription) — live call unlocked. Sign-in is separate and optional.';
    if (t.pro && t.trialing) return 'Current tier: Prophet Pro trial — live call unlocked. Then $25/month unless cancelled.';
    if (t.pro) return 'Current tier: Prophet Pro ($25/month) — live call unlocked.';
    if (t.signedIn) return 'Current tier: Signed-in Free — delayed previous call + public record, plus synced preferences/saved windows. Signing in alone does not unlock the live call; Pro ($25/month, 7-day trial) does.';
    return 'Current tier: Guest Free — delayed previous call + public record, no account needed. Sign in for sync (still Free), or Pro ($25/month, 7-day trial) for the live call.';
  }
  function renderAccountButton() {
    if (!accountBtn) return;
    accountBtn.textContent = tierLabel();
    accountBtn.setAttribute('aria-label', tierLabel() + '. Open account and tier options.');
    accountBtn.title = tierStatusText();
  }
  document.addEventListener('prophet:tier', function () {
    renderAccountButton(); refreshSheet();
  });
  function buildUI() {
    // UI polish 2026-12-25: pill mounts in-flow in the header slot so it
    // can never overlay the title; fixed fallback only if slot absent.
    var slot = document.getElementById('authSlot');
    accountBtn = el('button',
      (slot ? '' : 'position:fixed;top:calc(10px + env(safe-area-inset-top));right:12px;z-index:30;') +
      'background:rgba(13,6,32,.78);color:#d8b4fe;border:1px solid rgba(196,160,255,.35);' +
      'border-radius:999px;padding:6px 10px;font-size:11.5px;font-weight:700;white-space:nowrap;backdrop-filter:blur(12px)');
    accountBtn.setAttribute('aria-label', 'Sign in (optional) or account');
    accountBtn.onclick = function () { sheet.style.display = 'flex'; refreshSheet(); };
    (slot || document.body).appendChild(accountBtn);

    sheet = el('div',
      'display:none;position:fixed;inset:0;z-index:40;background:rgba(4,2,10,.72);' +
      'align-items:flex-end;justify-content:center;backdrop-filter:blur(6px)');
    var card = el('div',
      'width:min(480px,100%);max-height:88vh;overflow:auto;border-radius:24px 24px 0 0;' +
      'background:linear-gradient(160deg,rgba(58,34,105,.92),rgba(18,8,38,.97));' +
      'border:1px solid rgba(196,160,255,.3);padding:22px 20px calc(20px + env(safe-area-inset-bottom));' +
      'color:#f6f1ff;font-family:-apple-system,system-ui,sans-serif');
    card.appendChild(el('div', 'font-size:20px;font-weight:850', '🔮 The Prophet account'));
    card.appendChild(el('div', 'color:#bdb0dc;font-size:13px;line-height:1.5;margin:6px 0 14px',
      'Optional. Guest Free and signed-in Free both show the delayed previous call plus the ' +
      'full public record; an account only syncs preferences, personal push alerts, and saved ' +
      'windows. Prophet Pro ($25/month, 7-day free trial) unlocks the live call. ' +
      'Same model and record on every tier. Paper only: no trading account, no money, ever.'));
    var tierBox = el('div',
      'border:1px solid rgba(196,160,255,.35);border-radius:14px;padding:12px;' +
      'background:rgba(124,58,237,.12);color:#e9e2ff;font-size:13px;line-height:1.55;margin-bottom:12px');
    tierBox.id = 'prophet-auth-tier';
    tierBox.setAttribute('role', 'status');
    card.appendChild(tierBox);
    var proBtn = el('button',
      'width:100%;padding:13px;border-radius:14px;border:1px solid #a855f7;font-size:15px;' +
      'font-weight:800;color:#fff;background:rgba(124,58,237,.35);margin-bottom:10px',
      '🔮 Prophet Pro — live call');
    proBtn.id = 'prophet-auth-pro';
    proBtn.onclick = function () {
      sheet.style.display = 'none';
      if (window.ProphetTiers && ProphetTiers.showPaywall) ProphetTiers.showPaywall('account');
    };
    card.appendChild(proBtn);
    card.appendChild(el('div', 'color:#8b7bb8;font-size:11.5px;line-height:1.5;margin:0 0 12px',
      'Honest gating: on the web, Free hiding of live values is UI-level until the ' +
      'server-gated feed ships; the lifetime record is never paywalled.'));

    var guestBtn = el('button',
      'width:100%;padding:14px;border-radius:14px;border:0;font-size:15px;font-weight:800;color:#fff;' +
      'background:linear-gradient(90deg,#7c3aed,#a855f7);margin-bottom:10px',
      'Continue as guest · Free delayed');
    guestBtn.onclick = function () { sheet.style.display = 'none'; };
    card.appendChild(guestBtn);

    var appleBtn = el('button',
      'width:100%;padding:13px;border-radius:14px;border:0;font-size:15px;font-weight:700;' +
      'background:#000;color:#fff;margin-bottom:10px',
      '  Sign in with Apple');
    appleBtn.setAttribute('aria-label', 'Sign in with Apple');
    appleBtn.onclick = function () {
      showSheetMessage('Opening Apple sign-in…');
      signInWithApple().then(function (r) {
        showSheetMessage(r.ok ? 'Signed in. Welcome.' :
          r.cancelled ? '' : (r.error || 'Sign-in failed.'));
        refreshSheet();
      });
    };
    card.appendChild(appleBtn);

    emailEl = el('input',
      'width:100%;padding:13px;border-radius:14px;border:1px solid rgba(196,160,255,.35);' +
      'background:rgba(0,0,0,.35);color:#f6f1ff;font-size:15px;margin-bottom:8px');
    emailEl.type = 'email'; emailEl.placeholder = 'Email for a magic sign-in link';
    emailEl.autocomplete = 'email'; emailEl.inputMode = 'email';
    card.appendChild(emailEl);

    var emailBtn = el('button',
      'width:100%;padding:13px;border-radius:14px;font-size:15px;font-weight:700;color:#f6f1ff;' +
      'background:rgba(0,0,0,.3);border:1px solid #a855f7;margin-bottom:10px',
      'Email me a sign-in link');
    emailBtn.onclick = function () {
      showSheetMessage('Sending link…');
      signInWithEmail(emailEl.value).then(function (r) {
        showSheetMessage(r.ok ? r.message : r.error);
      });
    };
    card.appendChild(emailBtn);

    msgEl = el('div', 'color:#d8b4fe;font-size:13px;line-height:1.5;min-height:18px;margin:4px 0');
    card.appendChild(msgEl);

    var signedInBox = el('div', 'display:none;margin-top:8px');
    signedInBox.id = 'prophet-auth-signedin';
    var who = el('div', 'color:#bdb0dc;font-size:13px;margin-bottom:10px');
    who.id = 'prophet-auth-who';
    signedInBox.appendChild(who);
    var outBtn = el('button',
      'width:100%;padding:12px;border-radius:14px;font-size:14px;font-weight:700;color:#f6f1ff;' +
      'background:rgba(0,0,0,.3);border:1px solid rgba(196,160,255,.4);margin-bottom:8px', 'Sign out');
    outBtn.onclick = function () {
      signOut().then(function () { showSheetMessage('Signed out. Guest Free — delayed call + public record.'); refreshSheet(); });
    };
    signedInBox.appendChild(outBtn);
    var delBtn = el('button',
      'width:100%;padding:12px;border-radius:14px;font-size:14px;font-weight:700;color:#fecdd3;' +
      'background:rgba(80,10,25,.35);border:1px solid rgba(251,113,133,.55)', 'Delete my account');
    delBtn.onclick = function () {
      if (!window.confirm('Delete your account and all synced data (preferences, push tokens, saved windows)? This cannot be undone. Guest Free keeps working.')) return;
      showSheetMessage('Deleting account…');
      deleteAccount().then(function (r) {
        showSheetMessage(r.ok ? 'Account deleted. You are on Guest Free (delayed).' : r.error);
        refreshSheet();
      });
    };
    signedInBox.appendChild(delBtn);
    card.appendChild(signedInBox);

    sheet.appendChild(card);
    sheet.addEventListener('click', function (e) {
      if (e.target === sheet) sheet.style.display = 'none';
    });
    document.body.appendChild(sheet);
    renderAccountButton();
    if (!configured) showSheetMessage('');
  }
  function refreshSheet() {
    var tierBox = document.getElementById('prophet-auth-tier');
    if (tierBox) tierBox.textContent = tierStatusText();
    var proBtn = document.getElementById('prophet-auth-pro');
    if (proBtn) {
      var t = tierInfo();
      proBtn.textContent = t.ownerPreview ? '🔮 Pro · Owner preview — view options'
        : t.pro ? '🔮 Prophet Pro — view / manage'
        : '🔮 Start 7-day free trial — live call ($25/month after)';
    }
    renderAccountButton();
    var box = document.getElementById('prophet-auth-signedin');
    var who = document.getElementById('prophet-auth-who');
    if (!box) return;
    box.style.display = session ? 'block' : 'none';
    if (who && session) who.textContent = 'Signed in as ' + (session.user.email || session.user.id) +
      ' · ' + (tierInfo().pro ? 'Pro' : 'Free (delayed)');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildUI);
  else buildUI();

  window.ProphetAuth = {
    configured: configured,
    getUser: function () { return session ? session.user : null; },
    isGuest: function () { return !session; },
    onChange: function (fn) { listeners.push(fn); },
    signInWithApple: signInWithApple,
    signInWithEmail: signInWithEmail,
    signOut: signOut,
    deleteAccount: deleteAccount,
    saveWindow: saveWindow,
    registerPushToken: registerPushToken,
    tierInfo: tierInfo, tierLabel: tierLabel,
    openSheet: function () { if (sheet) { sheet.style.display = 'flex'; refreshSheet(); } }
  };
  emit();
})();
