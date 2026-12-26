/* The Prophet — Space-level upgrades (owner-approved 2026-12-25).
   Display-only mirrors of already-rendered DOM + public snapshot.
   Zero model weight; never computes probabilities/gates/max price.
   Live panels live inside .liveOnly cards and clear on free tier. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function text(id) { var e = $(id); return e ? (e.textContent || '').trim() : ''; }
  function isPro() { return !!(window.ProphetTiers && window.ProphetTiers.isPro()); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  function mk(tag, id, cls, html) {
    var e = document.createElement(tag); if (id) e.id = id;
    if (cls) e.className = cls; if (html) e.innerHTML = html; return e;
  }
  function insertAfter(anchorId, el) {
    var a = $(anchorId); if (a && a.parentNode) a.parentNode.insertBefore(el, a.nextSibling);
    return el;
  }

  /* 10 · Scheduled-release heads-up: structure only. No dates are shown
     unless owner configures window.PROPHET_RELEASES=[{name,atISO}] with
     verified dates — nothing is guessed. Zero model weight. */
  var banner = mk('div', 'suRelease', 'badbox');
  banner.style.display = 'none';
  // Density pills live in the gear Settings sheet now; the release
  // heads-up must stay visible in the header, after the paper banner.
  var bannerAnchor = document.querySelector('header .paperBanner') || $('freshness');
  if (bannerAnchor && bannerAnchor.parentNode) {
    bannerAnchor.parentNode.insertBefore(banner, bannerAnchor.nextSibling);
  }
  function renderRelease() {
    var list = (window.PROPHET_RELEASES || []).filter(function (r) {
      return r && r.name && r.atISO && new Date(r.atISO) > new Date();
    }).sort(function (a, b) { return new Date(a.atISO) - new Date(b.atISO); });
    if (!list.length) { banner.style.display = 'none'; return; }
    var r = list[0], mins = Math.round((new Date(r.atISO) - Date.now()) / 60000);
    banner.style.display = '';
    banner.textContent = '⚠ Scheduled release heads-up: ' + r.name + ' in ~' +
      (mins >= 60 ? (mins/60).toFixed(1) + 'h' : mins + 'm') +
      ' — volatility context only, zero model weight, call unchanged.';
  }

  /* Containers */
  insertAfter('checkpoints', mk('div', 'suCpWrap', '',
    '<canvas id="suCpCanvas" width="700" height="220" style="width:100%;max-width:100%"></canvas>' +
    '<div class="small mut" id="suCpNote">Checkpoint path: device-sampled while open; missed = missed, never backfilled.</div>'));
  insertAfter('reversalNote', mk('div', 'suRevPanel', 'small', 'Reversal panel loading…'));
  insertAfter('spMomentum', mk('div', 'suTelemetry', 'small', 'Telemetry loading…'));
  insertAfter('disagree', mk('div', 'suContrib', 'small', 'Contributions loading…'));
  insertAfter('gateLine', mk('div', 'suRecordFeed', 'small', 'Record feed: checking…'));
  insertAfter('suRecordFeed', mk('div', 'suCalWrap', '',
    '<canvas id="suCalCanvas" width="700" height="300" style="width:100%;max-width:100%"></canvas>' +
    '<div class="small mut" id="suCalNote">Calibration: loading snapshot…</div>'));
  insertAfter('recentCallsNote', mk('div', 'suJournalFeed', 'small', 'Journal feed: loading…'));

  /* 2 · Checkpoint timeline: prob path sampled from prophet:call events. */
  var path = [], pathTicker = null;
  document.addEventListener('prophet:call', function (e) {
    if (!isPro() || !e.detail) return;
    if (e.detail.ticker !== pathTicker) { pathTicker = e.detail.ticker; path = []; }
    var elapsed = 15 - (e.detail.minsLeft || 15);
    path.push({min: elapsed, up: e.detail.probUp});
    if (path.length > 900) path = path.slice(-900);
  });
  function drawCheckpoints() {
    var cv = $('suCpCanvas'); if (!cv) return;
    var c = cv.getContext('2d'); c.clearRect(0, 0, 700, 220);
    c.strokeStyle = '#33205c'; c.beginPath(); c.moveTo(40, 110); c.lineTo(680, 110); c.stroke();
    c.fillStyle = '#a78bfa'; c.font = '20px sans-serif'; c.fillText('50%', 2, 116);
    var x = function (m) { return 40 + (m / 15) * 640; };
    var y = function (up) { return 200 - (up / 100) * 180; };
    if (path.length > 1) {
      c.strokeStyle = '#c084fc'; c.lineWidth = 3; c.beginPath();
      path.forEach(function (p, i) { i ? c.lineTo(x(p.min), y(p.up)) : c.moveTo(x(p.min), y(p.up)); });
      c.stroke();
    }
    var cpText = text('checkpoints') + ' ' + text('signalsList');
    var elapsed = path.length ? path[path.length - 1].min : 0;
    var origSide = null;
    [1,3,5,7,11].forEach(function (cp) {
      var near = path.reduce(function (a, p) {
        return (!a || Math.abs(p.min - cp) < Math.abs(a.min - cp)) ? p : a; }, null);
      var sampled = near && Math.abs(near.min - cp) <= 1;
      var missed = !sampled && elapsed >= cp + 1;
      if (cp === 1 && sampled) origSide = near.up >= 50 ? 'UP' : 'DOWN';
      var flip = sampled && origSide && ((near.up >= 50 ? 'UP' : 'DOWN') !== origSide);
      c.fillStyle = missed ? '#f6c453' : (flip ? '#ff7d8f' : '#2ee6a8');
      c.beginPath();
      if (sampled) c.arc(x(cp), y(near.up), 7, 0, 7); else c.arc(x(cp), 110, 7, 0, 7);
      c.fill();
      c.fillStyle = '#e9d5ff'; c.font = '18px sans-serif';
      c.fillText('m' + cp + (missed ? ' MISSED' : flip ? ' FLIP' : ''), x(cp) - 16, 216);
    });
    var note = $('suCpNote');
    if (note) note.textContent = 'Checkpoint path (device-sampled P(UP) while open): ' +
      (path.length ? path.length + ' samples this window' : 'collecting — open app to sample') +
      ' · markers minute 1/3/5/7/11 · missed/flip labeled · ' + (cpText ? '' : '') +
      'checkpoints are not independent samples.';
  }

  /* 3 · Reversal Advisory panel */
  function renderReversal() {
    var e = $('suRevPanel'); if (!e) return;
    var t = text('reversal');
    var strength = (t.match(/^(WEAK|DEVELOPING|CONFIRMED|HIGH)/i) || [])[1] || 'watching';
    var persist = (t.match(/persistence\s+(\d+)/i) || [])[1];
    var clusters = (t.match(/clusters\s+([\d.]+)/i) || [])[1];
    var revPct = (t.match(/reversal side\s+([\d.]+)%/i) || [])[1];
    var score = strength.toLowerCase() === 'confirmed' || strength.toLowerCase() === 'high' ? 100 :
      strength.toLowerCase() === 'developing' ? 66 : strength.toLowerCase() === 'weak' ? 33 : 0;
    e.innerHTML = '<b>Reversal Advisory:</b> ' + esc(strength.toUpperCase()) +
      (revPct ? ' · reversal side ' + revPct + '%' : '') +
      ' · persistence ' + (persist || '—') + ' · independent clusters ' + (clusters || '—') +
      '<div class="bar"><i style="width:' + score + '%;background:' +
      (score >= 100 ? 'var(--down)' : score >= 66 ? 'var(--warn)' : 'var(--acc)') + '"></i></div>' +
      '<span class="mut">Advisory only — original call never rewritten. Silence is not safety.</span>';
  }

  /* 4 · Telemetry + Momentum ages/slopes (device-sampled spot slope) */
  var spotHist = [];
  function renderTelemetry() {
    var e = $('suTelemetry'); if (!e) return;
    var spot = parseFloat(text('stripSpot').replace(/[^0-9.]/g, ''));
    if (isFinite(spot)) {
      spotHist.push({t: Date.now(), v: spot});
      spotHist = spotHist.filter(function (p) { return Date.now() - p.t < 300000; });
    }
    function slope(ms) {
      var old = spotHist.filter(function (p) { return Date.now() - p.t >= ms; })[0];
      if (!old || !spotHist.length) return 'collecting';
      var d = spotHist[spotHist.length - 1].v - old.v;
      return (d >= 0 ? '+' : '−') + '$' + Math.abs(d).toFixed(2);
    }
    e.textContent = 'Feed ages: ' + (text('gfPrintAge') || 'WAITING · updated —') + ' · ' +
      (text('ltFresh') || 'tape freshness waiting') +
      ' · spot slope 1m ' + slope(60000) + ' · 5m ' + slope(300000) +
      ' (device-sampled while open) · ' + (text('spTelemetry') || '');
  }

  /* 5 · Indicator contributions ranked bars (parse disagreement rows) */
  function renderContrib() {
    var e = $('suContrib'); if (!e) return;
    var rows = text('disagree').split('\n').map(function (l) { return l.trim(); })
      .filter(Boolean).slice(0, 20);
    if (!rows.length || rows[0] === '—') { e.textContent = 'Contributions: waiting for the live feed.'; return; }
    var parsed = rows.map(function (l, i) {
      var support = /support/i.test(l), conflict = /conflict|contradict/i.test(l);
      return {label: l.slice(0, 90), score: support ? 1 : conflict ? -1 : 0, i: i};
    }).sort(function (a, b) { return Math.abs(b.score) - Math.abs(a.score) || a.i - b.i; });
    e.innerHTML = '<b>Indicator contributions (ranked, display-only)</b>' + parsed.map(function (r) {
      var w = r.score === 0 ? 18 : 72;
      var col = r.score > 0 ? 'var(--up)' : r.score < 0 ? 'var(--down)' : 'var(--acc)';
      return '<div style="margin:4px 0"><div>' + esc(r.label) + '</div>' +
        '<div class="bar"><i style="width:' + w + '%;background:' + col + '"></i></div></div>';
    }).join('') + '<span class="mut">Rows are not independent evidence.</span>';
  }

  /* 1/6/7 · Public record: Server settlement record (canonical) LIVE feed first, archive snapshot secondary fallback only.
     Journal + calibration read whichever source answered, labeled. */
  var snap = null, snapLive = false;
  var RECORD_URL = window.PROPHET_RECORD_URL ||
    'https://prophet-record.marquezmcd1.workers.dev/record';
  function loadSnap() {
    fetch(RECORD_URL + '?t=' + Date.now(), {cache: 'no-store'})
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.record) { snap = d; snapLive = true; renderPublic(); return null; }
        return fetch('snapshot.json?t=' + Date.now(), {cache: 'no-store'})
          .then(function (r) { return r.json(); })
          .then(function (d2) { snap = d2; snapLive = false; renderPublic(); });
      })
      .catch(function () { renderPublic(); });
  }
  function renderPublic() {
    var fresh = text('recordFresh');
    var rf = $('suRecordFeed');
    if (rf) rf.textContent = 'Record feed: ' + (fresh || 'checking…') +
      (/^live/.test(fresh) ? ' · live worker feed active.'
        : ' · snapshot fallback — live feed unreachable right now (not faked).') +
      ' Polls every 15s; ledger governs.';
    var jf = $('suJournalFeed');
    if (jf) {
      var prev = snap && snap.record && (window.ProphetLocalTime ? ProphetLocalTime.previousWindowText(snap.record) : snap.record.previous_window);
      jf.textContent = 'Journal (' + (snapLive ? 'live feed' : 'public snapshot fallback') + '): previous settled window ' +
        (prev || 'unavailable — not guessed') +
        ' · device journal above is this phone only · backend ledger is source of truth.';
    }
    drawCalibration();
  }
  function drawCalibration() {
    var cv = $('suCalCanvas'), note = $('suCalNote');
    if (!cv) return;
    var c = cv.getContext('2d'); c.clearRect(0, 0, 700, 300);
    c.strokeStyle = '#33205c'; c.strokeRect(60, 20, 600, 240);
    c.strokeStyle = '#a78bfa'; c.setLineDash([6, 6]); c.beginPath();
    c.moveTo(60, 260); c.lineTo(660, 20); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#a78bfa'; c.font = '18px sans-serif';
    c.fillText('perfect calibration', 470, 44); c.fillText('predicted →', 560, 292);
    var r = snap && snap.record;
    if (r && r.mean_confidence_pct != null && r.win_pct != null) {
      var px = 60 + (r.mean_confidence_pct / 100) * 600;
      var py = 260 - (r.win_pct / 100) * 240;
      c.fillStyle = '#2ee6a8'; c.beginPath(); c.arc(px, py, 9, 0, 7); c.fill();
      if (note) note.textContent = 'Calibration: mean confidence ' + r.mean_confidence_pct +
        '% vs win rate ' + r.win_pct + '% · Brier ' + (r.brier != null ? r.brier : '—') +
        ' · ECE ' + (r.ece != null ? r.ece : '—') + ' · evidence ' +
        (r.evidence_windows || '—') + ' windows. Per-bucket curve needs backend bucket data — not invented from one point.';
    } else if (note) note.textContent = 'Calibration: record unavailable — not guessed.';
  }

  /* 9 · Number flash on change, reduced-motion safe */
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduced && window.MutationObserver) {
    var style = mk('style', '', '', '.suFlash{transition:color .15s;text-shadow:0 0 12px rgba(192,132,252,.95)}' +
      '@media (prefers-reduced-motion: reduce){.suFlash{transition:none;text-shadow:none}}');
    document.head.appendChild(style);
    ['spBallPct','stripSpot','stripDist','ltSummary','recordFresh'].forEach(function (id) {
      var el = $(id); if (!el) return;
      new MutationObserver(function () {
        el.classList.add('suFlash');
        setTimeout(function () { el.classList.remove('suFlash'); }, 220);
      }).observe(el, {childList: true, characterData: true, subtree: true});
    });
  }

  function clearLive() {
    path = []; spotHist = [];
    ['suRevPanel','suTelemetry','suContrib'].forEach(function (id) {
      var e = $(id); if (e) e.textContent = '🔒 Pro';
    });
    var cv = $('suCpCanvas');
    if (cv) cv.getContext('2d').clearRect(0, 0, 700, 220);
    var n = $('suCpNote'); if (n) n.textContent = '🔒 Checkpoint path for Pro';
  }
  function tick() {
    renderRelease(); renderPublic();
    if (!isPro()) return clearLive();
    drawCheckpoints(); renderReversal(); renderTelemetry(); renderContrib();
  }
  document.addEventListener('prophet:tier', tick);
  setInterval(tick, 2000);
  setInterval(function(){if(!document.hidden)loadSnap();},15000);
  loadSnap(); tick();
  window.ProphetSpaceUpgrades = {tick: tick, _test: {renderRelease: renderRelease}};
})();
