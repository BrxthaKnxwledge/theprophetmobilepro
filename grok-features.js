/* The Prophet — Grok-version features (owner-approved 2026-12-25, items 1-8).
   Display only, zero model weight. Reads values the frozen v1.4.1 render
   already wrote to the Pro DOM (plus embedded historical session stats);
   never computes or alters probabilities, gates, or max price.
   Live features are Pro-gated: on free tier every value here is cleared
   and hidden — the delayed call + blurred teaser + public record remain. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function isPro() { return !!(window.ProphetTiers && window.ProphetTiers.isPro()); }
  function num(txt) {
    if (!txt) return null;
    var m = String(txt).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  }
  function text(id) { var e = $(id); return e ? (e.textContent || '').trim() : ''; }

  /* --- 1. Contract price action: Yes/No ask sampled while open --------
     Device-side history from the existing feed render (centUp/centDown),
     reset each window. Starts empty on open — never backfilled/invented. */
  var hist = [], histKey = null, lastPush = 0;
  function sampleContract() {
    var yes = num(text('centUp')), no = num(text('centDown'));
    if (yes == null || no == null || yes <= 0 || no <= 0) return;
    var key = Math.floor(Date.now() / 900000); // 15-min window
    if (key !== histKey) { hist = []; histKey = key; }
    if (Date.now() - lastPush < 4000) return;
    lastPush = Date.now();
    hist.push({ t: Date.now(), yes: yes, no: no });
    if (hist.length > 240) hist.shift();
  }
  function drawContract() {
    var cv = $('gfContractChart');
    if (!cv) return;
    var c = cv.getContext('2d'), W = cv.width, H = cv.height;
    c.clearRect(0, 0, W, H);
    c.strokeStyle = 'rgba(216,180,254,.25)'; c.setLineDash([6, 6]);
    c.beginPath(); c.moveTo(0, H / 2); c.lineTo(W, H / 2); c.stroke();
    c.setLineDash([]);
    c.fillStyle = '#bdb0dc'; c.font = '19px sans-serif';
    c.fillText('50¢', 10, H / 2 - 8);
    if (hist.length < 2) {
      c.fillStyle = '#bdb0dc'; c.font = '21px sans-serif';
      c.fillText('Collecting Yes/No ask samples while open…', 16, H / 2 + 34);
      return;
    }
    [['yes', '#2ee6a8'], ['no', '#ff7d8f']].forEach(function (s) {
      c.strokeStyle = s[1]; c.lineWidth = 3; c.beginPath();
      hist.forEach(function (a, i) {
        var x = 10 + (i / Math.max(1, hist.length - 1)) * (W - 20);
        var y = H - 12 - (Math.max(0, Math.min(100, a[s[0]])) / 100) * (H - 24);
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      });
      c.stroke();
    });
    var last = hist[hist.length - 1];
    var lab = $('gfContractLab');
    if (lab) lab.textContent = 'Yes ' + last.yes.toFixed(1) + '¢ · No ' +
      last.no.toFixed(1) + '¢ · ' + hist.length + ' samples this window (device-side, while open)';
  }

  /* --- 2. Distance-to-target gauge + flip-needs ------------------------
     Center = target; marker clamped at ±$150 for scale, label is exact. */
  function renderDistance() {
    var distTxt = text('railDistance'); // e.g. +$18.42 / −$18.42
    var dist = num(distTxt);
    var marker = $('gfDistMarker'), lab = $('gfDistLab'), flip = $('gfFlipLab');
    if (dist == null || !marker) return;
    if (/−|-/.test(distTxt)) dist = -Math.abs(dist);
    var pct = 50 + Math.max(-50, Math.min(50, (dist / 150) * 50));
    marker.style.left = 'calc(' + pct + '% - 2px)';
    marker.style.background = dist >= 0 ? 'var(--up)' : 'var(--down)';
    if (lab) lab.textContent = (dist >= 0 ? '+' : '−') + '$' +
      Math.abs(dist).toFixed(2) + ' ' + (dist >= 0 ? 'above' : 'below') +
      ' target (BRTI approx, never grading)';
    if (flip) flip.textContent = text('flipneeds') || '—';
  }

  /* --- 3. Risk/reward promoted (mirrors rrMax/rrEv, big) -------------- */
  function renderRiskReward() {
    var m = $('gfRrMax'), e = $('gfRrEv'), a = $('gfRrAsk');
    if (m) m.textContent = text('rrMax') || '—';
    if (e) {
      e.textContent = text('rrEv') || '—';
      var ev = num(e.textContent);
      e.style.color = ev == null ? '' : (ev >= 0 ? 'var(--up)' : 'var(--down)');
    }
    if (a) a.textContent = text('spCost') || '—';
  }

  /* --- 4. Edge vs market in hero ----------------------------------------
     Model P(UP) vs market-implied P(UP), signed toward the called side. */
  function renderEdge() {
    var el = $('gfEdge');
    if (!el) return;
    var model = num(text('spModelP')), implied = num(text('spImpliedP'));
    var dir = text('spDir');
    if (model == null || implied == null) { el.textContent = 'Edge vs market: —'; return; }
    var down = /^DOWN/.test(dir);
    var edge = down ? (implied - model) : (model - implied);
    el.textContent = 'Edge vs market: model ' + (down ? (100 - model) : model).toFixed(1) +
      '% vs market ' + (down ? (100 - implied) : implied).toFixed(1) + '% = ' +
      (edge >= 0 ? '+' : '') + edge.toFixed(1) + ' pts' +
      (edge < 5 ? ' · under the 5-pt bar' : ' · clears the 5-pt bar');
    el.style.color = edge >= 5 ? 'var(--up)' : 'var(--warn)';
  }

  /* --- 5. Agreement score summary atop disagreement rows --------------- */
  function renderAgreement() {
    var el = $('gfAgreementSummary');
    if (!el) return;
    var score = num(text('spAgreement')); // "Agreement 0.62 · rows..."
    var dEl = $('disagree');
    var rows = dEl ? (dEl.textContent || dEl.innerHTML || '') : '';
    var sup = (rows.match(/▲/g) || []).length;
    var con = (rows.match(/▼/g) || []).length;
    var neu = (rows.match(/•/g) || []).length;
    if (score == null || (!sup && !con && !neu)) {
      el.textContent = 'Agreement: waiting for the live feed.';
      return;
    }
    el.innerHTML = '<b>Agreement ' + score.toFixed(2) + '</b> · ' + sup +
      ' supporting · ' + con + ' conflicting · ' + neu + ' neutral' +
      '<div class="gfAgreeBar"><i style="width:' +
      Math.max(0, Math.min(100, score * 100)) + '%"></i></div>' +
      '<span class="mut">Weighted share supporting the call. Rows are not independent evidence.</span>';
  }

  /* --- 6. LIVE freshness pill ------------------------------------------
     Mirrors the existing lastPrint line (feed ages from render). */
  function renderPrintAge() {
    var pill = $('gfPrintAge');
    if (!pill) return;
    var t = text('lastPrint');
    var age = num(t);
    if (!t || /waiting/i.test(t)) {
      pill.innerHTML = '<span class="liveDot wait" aria-hidden="true"></span>WAITING · updated —';
      pill.className = 'gfPrintAge wait';
      return;
    }
    var delayed = /DELAYED|STALE/i.test(t);
    pill.innerHTML = '<span class="liveDot' + (delayed ? ' delayed' : '') +
      '" aria-hidden="true"></span>' + (delayed ? 'DELAYED' : 'LIVE') +
      ' · updated ' + (age == null ? '—' : age.toFixed(0) + 's ago');
    pill.className = 'gfPrintAge' + (delayed ? ' stale' : '');
  }

  /* --- 7. Session base rate (embedded historical stats, display-only) --
     SESSION_STATS is the frozen build's embedded history (n=35,040
     windows). Shown with n; if unavailable, labeled — never invented. */
  function renderSessionBase() {
    var el = $('gfSessionBase');
    if (!el) return;
    try {
      if (typeof SESSION_STATS === 'undefined' || !SESSION_STATS.by_hour) throw 0;
      var parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York', hour: 'numeric', hour12: false
      }).formatToParts(new Date());
      var hour = parseInt(parts.filter(function (p) { return p.type === 'hour'; })[0].value, 10) % 24;
      var cell = SESSION_STATS.by_hour[String(hour)];
      /* Display the ET session hour in the viewer's own timezone, AM/PM.
         Internal cell lookup above stays ET (frozen model context). */
      var etMinute = parseInt(new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York', minute: 'numeric'
      }).format(new Date()), 10) || 0;
      var hourStartLocal = new Date(Date.now() - etMinute * 60000)
        .toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
      var overall = SESSION_STATS.overall;
      if (!cell || !cell.n) throw 0;
      var sess = (typeof HOUR_SESSION !== 'undefined' && HOUR_SESSION[hour]) || 'session';
      el.textContent = 'Session base rate: ' + sess + ' · this hour (' +
        hourStartLocal + ' your time) historically UP ' +
        (cell.up_rate * 100).toFixed(1) + '% of windows (n=' +
        cell.n.toLocaleString() + '; all hours ' +
        (overall.up_rate * 100).toFixed(1) + '%, n=' +
        overall.n.toLocaleString() + '). Historical context inside the frozen model, capped — display-only here.';
    } catch (e) {
      el.textContent = 'Session base rate: insufficient history on this build — not shown rather than guessed.';
    }
  }

  /* --- 8. Menu-sheet tab shortcuts into existing Space sections -------
     Call=Quick top · Chart=Full §2 market charts · Learn=learn.js ·
     Record=Full §3 (public) · More=More mode. The tabs are the same
     #gfBottomNav data-gfnav buttons, now inside the floating Menu
     sheet (nav-sheets.js owns open/close); density pills live in the
     gear Settings sheet. */
  var activeNav = 'call';
  function paintNav() {
    document.querySelectorAll('#gfBottomNav button').forEach(function (b) {
      var on = b.dataset.gfnav === activeNav;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
  }
  function setMode(mode) {
    var btn = $(mode === 'quick' ? 'viewQuick' : mode === 'more' ? 'viewMore' : 'viewFull');
    if (btn) btn.click(); // existing density wiring owns mode state
  }
  function expandSection(id) {
    // ui-polish collapsibles: sticky-nav jump expands; reuse that path.
    var link = document.querySelector('.stickyNav a[href="#' + id + '"]');
    if (link) link.click();
  }
  function goSection(id) {
    setMode('full');
    expandSection(id);
    // Let mode/collapsible paint, then scroll section under sticky bars.
    setTimeout(function () {
      var el = $(id);
      if (el) window.scrollTo(0, Math.max(0,
        el.getBoundingClientRect().top + window.scrollY - 96));
    }, 60);
  }
  function wireNav() {
    var nav = $('gfBottomNav');
    if (!nav || nav.dataset.wired) return;
    nav.dataset.wired = '1';
    nav.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-gfnav]') : null;
      if (!b) return;
      activeNav = b.dataset.gfnav;
      paintNav();
      if (activeNav === 'call') { setMode('quick'); window.scrollTo(0, 0); }
      else if (activeNav === 'more') { setMode('more'); window.scrollTo(0, 0); }
      else if (activeNav === 'record') goSection('sec-record'); // public on free
      else if (activeNav === 'chart') goSection('sec-market');
    });
    // Density pills used directly -> keep nav active state honest.
    [['viewQuick', 'call'], ['viewMore', 'more']].forEach(function (pair) {
      var btn = $(pair[0]);
      if (btn) btn.addEventListener('click', function () {
        activeNav = pair[1]; paintNav();
      });
    });
    paintNav();
  }

  /* --- Tier gate: free clears + hides every live value here ------------ */
  var LIVE_IDS = ['gfEdge', 'gfRrMax', 'gfRrEv', 'gfRrAsk', 'gfDistLab',
    'gfFlipLab', 'gfContractLab', 'gfAgreementSummary'];
  function clearLive() {
    LIVE_IDS.forEach(function (id) { var e = $(id); if (e) e.textContent = '🔒 Pro'; });
    hist = []; histKey = null;
    var cv = $('gfContractChart');
    if (cv) cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
    var marker = $('gfDistMarker');
    if (marker) marker.style.left = 'calc(50% - 2px)';
    var pill = $('gfPrintAge');
    if (pill) { pill.innerHTML = '<span class="liveDot wait" aria-hidden="true"></span>WAITING · updated —'; pill.className = 'gfPrintAge wait'; }
  }
  function tick() {
    if (!isPro()) { clearLive(); return; }
    sampleContract();
    drawContract();
    renderDistance();
    renderRiskReward();
    renderEdge();
    renderAgreement();
    renderPrintAge();
  }
  function init() {
    wireNav();
    renderSessionBase(); // historical stats, same on both tiers (in-model)
    tick();
    setInterval(tick, 1000);
    setInterval(function(){if(!document.hidden)renderSessionBase();},1000);
  }
  document.addEventListener('prophet:tier', function () {
    if (!isPro()) clearLive(); else tick();
  });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else init();
})();
