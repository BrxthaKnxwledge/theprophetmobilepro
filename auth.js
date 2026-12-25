/* The Prophet — OPTIONAL login. Guest Free = delayed previous call +
   full public record; signed-in Free = same delayed call + sync;
   sign-in alone never unlocks the live call (that is Pro, tiers.js).
   Methods: create username+email+password, sign in with username-or-
   email + password, Sign in with Google, Sign in with Apple (native
   plugin), email magic link. Backend Supabase Auth. Paper-only
   unchanged: an account syncs preferences, personal push alerts, and
   saved windows. It never connects to any trading/gambling/financial
   account, and holds no money. Unconfigured backend => friendly guest. */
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
      auth: { persistSession: true, autoRefreshToken: true, flowType: 'pkce',
        detectSessionInUrl: !isNative } // web: Google/magic-link return in URL
    });
  }

  function emit() {
    var state = { configured: configured, user: session ? session.user : null, guest: !session };
    listeners.forEach(function (fn) { try { fn(state); } catch (e) {} });
    document.dispatchEvent(new CustomEvent('prophet:auth', { detail: state }));
    renderAccountButton();
  }
  function notConfigured() {
    return { ok: false, error: 'Accounts are not switched on yet. Guest Free — delayed call + full public record — keeps working with no account.' };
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
    if (session && !isNative && /[?&#](code|access_token)=/.test(location.href)) {
      try { history.replaceState(null, '', location.pathname); } catch (e) {}
    }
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
      return { ok: false, error: 'Apple sign-in failed. Guest mode still has everything.' };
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

  /* ---------- username / password + Google ------------------------------ */
  function normalizeUsername(u) { return String(u || '').trim().toLowerCase(); }
  function validUsername(u) { return /^[a-z0-9_]{3,20}$/.test(u); }
  function validEmail(e) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e); }
  function friendlyAuthError(r, fallback) {
    var m = (r && r.error && r.error.message) || fallback || 'Something went wrong. Try again.';
    if (/already registered|already exists/i.test(m)) return 'That email already has an account. Sign in instead.';
    if (/invalid login credentials/i.test(m)) return 'Username/email or password does not match.';
    if (/email not confirmed/i.test(m)) return 'Confirm your email first — tap the link we sent, then sign in.';
    if (/password/i.test(m) && /weak|short|least/i.test(m)) return 'Password too weak. Use at least 8 characters.';
    if (/rate|too many/i.test(m)) return 'Too many tries. Wait a minute and try again.';
    return m;
  }

  // Create account: username (public, unique) + email (login + recovery)
  // + password. Supabase emails a confirmation link when "Confirm email"
  // is on (recommended); session may be null until confirmed.
  function signUpWithPassword(username, email, password) {
    if (!client) return Promise.resolve(notConfigured());
    username = normalizeUsername(username);
    email = String(email || '').trim();
    if (!validUsername(username)) {
      return Promise.resolve({ ok: false, error: 'Username: 3–20 characters, letters, numbers, underscore.' });
    }
    if (!validEmail(email)) return Promise.resolve({ ok: false, error: 'Enter a valid email address.' });
    if (String(password || '').length < 8) {
      return Promise.resolve({ ok: false, error: 'Password needs at least 8 characters.' });
    }
    return client.rpc('username_available', { p_username: username }).then(function (chk) {
      if (chk && chk.data === false) return { ok: false, error: 'That username is taken. Pick another.' };
      return client.auth.signUp({
        email: email, password: password,
        options: {
          emailRedirectTo: isNative ? cfg.authCallbackUrl : cfg.webRedirectUrl,
          data: { username: username, display_name: username }
        }
      }).then(function (r) {
        if (r.error) return { ok: false, error: friendlyAuthError(r) };
        if (r.data && r.data.session) { onSession(r.data.session); return { ok: true, message: 'Account created. Welcome, ' + username + '.' }; }
        return { ok: true, needsConfirm: true,
          message: 'Account created. Check your email, tap confirm, then sign in.' };
      });
    }).catch(function () { return { ok: false, error: 'Could not reach accounts. Guest Free still works.' }; });
  }

  // Sign in with username OR email + password.
  function signInWithPassword(identifier, password) {
    if (!client) return Promise.resolve(notConfigured());
    identifier = String(identifier || '').trim();
    if (!identifier || !password) {
      return Promise.resolve({ ok: false, error: 'Enter your username or email, and password.' });
    }
    function attempt(email) {
      return client.auth.signInWithPassword({ email: email, password: password })
        .then(function (r) {
          if (r.error) return { ok: false, error: friendlyAuthError(r) };
          onSession(r.data.session);
          return { ok: true, message: 'Signed in. Welcome back.' };
        });
    }
    if (validEmail(identifier)) return attempt(identifier);
    if (!cfg.allowUsernameSignIn) {
      return Promise.resolve({ ok: false, error: 'Sign in with your email address.' });
    }
    var username = normalizeUsername(identifier);
    if (!validUsername(username)) {
      return Promise.resolve({ ok: false, error: 'Enter a valid username or email.' });
    }
    return client.rpc('resolve_username_email', { p_username: username }).then(function (r) {
      // Unknown username gets the same generic message as a bad password.
      if (!r || r.error || !r.data) return { ok: false, error: 'Username/email or password does not match.' };
      return attempt(r.data);
    }).catch(function () { return { ok: false, error: 'Could not reach accounts. Guest Free still works.' }; });
  }

  function resetPassword(email) {
    if (!client) return Promise.resolve(notConfigured());
    email = String(email || '').trim();
    if (!validEmail(email)) {
      return Promise.resolve({ ok: false, error: 'Enter the email on your account, then tap Forgot password.' });
    }
    return client.auth.resetPasswordForEmail(email, {
      redirectTo: isNative ? cfg.authCallbackUrl : cfg.webRedirectUrl
    }).then(function (r) {
      return r.error ? { ok: false, error: friendlyAuthError(r) }
        : { ok: true, message: 'If that email has an account, a reset link is on its way.' };
    });
  }

  // Sign in with Google via Supabase OAuth. Web redirects to Google and
  // back to webRedirectUrl; native returns via theprophet://auth-callback
  // (handled above). Provider must be enabled in Supabase + Google Cloud.
  function signInWithGoogle() {
    if (!client) return Promise.resolve(notConfigured());
    if (cfg.googleEnabled === false) {
      return Promise.resolve({ ok: false, error: 'Google sign-in is not switched on yet.' });
    }
    return client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: isNative ? cfg.authCallbackUrl : cfg.webRedirectUrl,
        queryParams: { prompt: 'select_account' }
      }
    }).then(function (r) {
      return r.error ? { ok: false, error: friendlyAuthError(r, 'Google sign-in failed.') } : { ok: true };
    }).catch(function () { return { ok: false, error: 'Google sign-in failed. Guest Free still works.' }; });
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
  function renderAccountButton() {
    if (!accountBtn) return;
    accountBtn.textContent = session ? '👤 Account' : '👤 Sign in';
  }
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
      'Optional. Guest Free: delayed previous call + full public record, no account needed. ' +
      'Signed-in Free: same delayed call, plus preferences, alerts, and saved windows synced. ' +
      'Sign-in alone does not unlock the live call — that is Pro. ' +
      'Paper only: no trading account, no money, ever.'));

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


    var googleBtn = el('button',
      'width:100%;padding:13px;border-radius:14px;border:0;font-size:15px;font-weight:700;' +
      'background:#fff;color:#1f1f1f;margin-bottom:10px',
      'G  Sign in with Google');
    googleBtn.setAttribute('aria-label', 'Sign in with Google');
    googleBtn.onclick = function () {
      showSheetMessage('Opening Google sign-in…');
      signInWithGoogle().then(function (r) {
        if (!r.ok) showSheetMessage(r.error || 'Google sign-in failed.');
        refreshSheet();
      });
    };
    card.appendChild(googleBtn);

    card.appendChild(el('div',
      'text-align:center;color:#8f7fb8;font-size:12px;font-weight:700;letter-spacing:.08em;margin:4px 0 10px',
      '— OR USERNAME + PASSWORD —'));

    // Create / Sign-in mode toggle
    var authMode = 'create';
    var modeRow = el('div', 'display:flex;gap:8px;margin-bottom:10px');
    var createTab = el('button',
      'flex:1;padding:11px;border-radius:12px;font-size:14px;font-weight:800;border:1px solid #a855f7;' +
      'background:linear-gradient(90deg,#7c3aed,#a855f7);color:#fff', 'Create account');
    var signinTab = el('button',
      'flex:1;padding:11px;border-radius:12px;font-size:14px;font-weight:800;' +
      'border:1px solid rgba(196,160,255,.4);background:rgba(0,0,0,.3);color:#d8b4fe', 'Sign in');
    modeRow.appendChild(createTab); modeRow.appendChild(signinTab);
    card.appendChild(modeRow);

    var inputCss = 'width:100%;padding:13px;border-radius:14px;border:1px solid rgba(196,160,255,.35);' +
      'background:rgba(0,0,0,.35);color:#f6f1ff;font-size:15px;margin-bottom:8px;box-sizing:border-box';
    var userEl = el('input', inputCss);
    userEl.type = 'text'; userEl.placeholder = 'Username (3–20, letters/numbers/_)';
    userEl.autocomplete = 'username'; userEl.autocapitalize = 'none'; userEl.spellcheck = false;
    card.appendChild(userEl);

    emailEl = el('input',
      'width:100%;padding:13px;border-radius:14px;border:1px solid rgba(196,160,255,.35);' +
      'background:rgba(0,0,0,.35);color:#f6f1ff;font-size:15px;margin-bottom:8px');
    emailEl.type = 'email'; emailEl.placeholder = 'Email';
    emailEl.autocomplete = 'email'; emailEl.inputMode = 'email';
    card.appendChild(emailEl);


    var passEl = el('input', inputCss);
    passEl.type = 'password'; passEl.placeholder = 'Password (at least 8 characters)';
    passEl.autocomplete = 'new-password';
    card.appendChild(passEl);

    var primaryBtn = el('button',
      'width:100%;padding:14px;border-radius:14px;border:0;font-size:15px;font-weight:800;color:#fff;' +
      'background:linear-gradient(90deg,#7c3aed,#a855f7);margin-bottom:8px',
      'Create account');
    function setMode(m) {
      authMode = m;
      var on = 'background:linear-gradient(90deg,#7c3aed,#a855f7);color:#fff;border:1px solid #a855f7';
      var off = 'background:rgba(0,0,0,.3);color:#d8b4fe;border:1px solid rgba(196,160,255,.4)';
      createTab.style.cssText += ';' + (m === 'create' ? on : off);
      signinTab.style.cssText += ';' + (m === 'signin' ? on : off);
      userEl.placeholder = m === 'create' ? 'Username (3–20, letters/numbers/_)' : 'Username or email';
      emailEl.style.display = m === 'create' ? '' : 'none';
      passEl.placeholder = m === 'create' ? 'Password (at least 8 characters)' : 'Password';
      passEl.autocomplete = m === 'create' ? 'new-password' : 'current-password';
      primaryBtn.textContent = m === 'create' ? 'Create account' : 'Sign in';
      forgotBtn.style.display = m === 'signin' ? '' : 'none';
    }
    createTab.onclick = function () { setMode('create'); };
    signinTab.onclick = function () { setMode('signin'); };
    primaryBtn.onclick = function () {
      primaryBtn.disabled = true;
      showSheetMessage(authMode === 'create' ? 'Creating account…' : 'Signing in…');
      var work = authMode === 'create'
        ? signUpWithPassword(userEl.value, emailEl.value, passEl.value)
        : signInWithPassword(userEl.value, passEl.value);
      work.then(function (r) {
        primaryBtn.disabled = false;
        showSheetMessage(r.ok ? (r.message || 'Signed in. Welcome.') : (r.error || 'Failed.'));
        if (r.ok && !r.needsConfirm) passEl.value = '';
        refreshSheet();
      });
    };
    card.appendChild(primaryBtn);

    var forgotBtn = el('button',
      'width:100%;padding:8px;border:0;background:none;color:#d8b4fe;font-size:13px;font-weight:700;margin-bottom:6px;display:none',
      'Forgot password?');
    forgotBtn.onclick = function () {
      var idf = String(userEl.value || '').trim();
      showSheetMessage('Sending reset link…');
      resetPassword(validEmail(idf) ? idf : emailEl.value).then(function (r) {
        showSheetMessage(r.ok ? r.message : r.error);
      });
    };
    card.appendChild(forgotBtn);
    setMode('create');

    var emailBtn = el('button',
      'width:100%;padding:13px;border-radius:14px;font-size:15px;font-weight:700;color:#f6f1ff;' +
      'background:rgba(0,0,0,.3);border:1px solid #a855f7;margin-bottom:10px',
      'Email me a magic sign-in link instead');
    emailBtn.onclick = function () {
      showSheetMessage('Sending link…');
      signInWithEmail(validEmail(String(emailEl.value||'').trim()) ? emailEl.value : userEl.value).then(function (r) {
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
      signOut().then(function () { showSheetMessage('Signed out. Guest Free — delayed call + record.'); refreshSheet(); });
    };
    signedInBox.appendChild(outBtn);
    var delBtn = el('button',
      'width:100%;padding:12px;border-radius:14px;font-size:14px;font-weight:700;color:#fecdd3;' +
      'background:rgba(80,10,25,.35);border:1px solid rgba(251,113,133,.55)', 'Delete my account');
    delBtn.onclick = function () {
      if (!window.confirm('Delete your account and all synced data (preferences, push tokens, saved windows)? This cannot be undone. Guest mode keeps working.')) return;
      showSheetMessage('Deleting account…');
      deleteAccount().then(function (r) {
        showSheetMessage(r.ok ? 'Account deleted. You are in Guest Free.' : r.error);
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
    var box = document.getElementById('prophet-auth-signedin');
    var who = document.getElementById('prophet-auth-who');
    if (!box) return;
    box.style.display = session ? 'block' : 'none';
    if (who && session) who.textContent = 'Signed in as ' + ((session.user.user_metadata && session.user.user_metadata.username) || session.user.email || session.user.id) + ' · Free (sign-in alone does not unlock live; Pro does)';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildUI);
  else buildUI();

  window.ProphetAuth = {
    configured: configured,
    getUser: function () { return session ? session.user : null; },
    isGuest: function () { return !session; },
    onChange: function (fn) { listeners.push(fn); },
    signInWithApple: signInWithApple,
    signInWithGoogle: signInWithGoogle,
    signUpWithPassword: signUpWithPassword,
    signInWithPassword: signInWithPassword,
    resetPassword: resetPassword,
    signInWithEmail: signInWithEmail,
    signOut: signOut,
    deleteAccount: deleteAccount,
    saveWindow: saveWindow,
    registerPushToken: registerPushToken,
    openSheet: function () { if (sheet) { sheet.style.display = 'flex'; refreshSheet(); } }
  };
  emit();
})();
