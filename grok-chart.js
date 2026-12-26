/* The Prophet — Grok-version chart section (owner-approved 2026-12-25).
   Replaces the old EMA-line chart in Full §2 MARKET (bottom-nav Chart
   target) with the Grok layout: live BTC price card (cyan line, dark
   purple grid, dashed target level, time axis), RSI panel with 30/70
   bands, MACD panel (line + signal + histogram), compact tape context.
   Display only, zero model weight, shadow/context — never the source
   of the call. Reads values the frozen v1.4.1 render already wrote to
   the Pro DOM (stripSpot/stripTarget/rsi/spMomentum/tape); history is
   device-sampled while open (rolling 15 min), starts empty, and is
   never backfilled or invented. Live chart is Pro: free tier gets a
   blurred skeleton + lock, every live value cleared — same gating as
   the chart it replaces. Contract price chart stays separate (More). */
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
  function money(v) {
    return v == null || isNaN(v) ? '—' : '$' + Number(v).toLocaleString(undefined,
      { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function clock(t) {
    /* Viewer's own timezone, 12-hour AM/PM — never army time / fixed ET. */
    return new Intl.DateTimeFormat([], {
      hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(t));
  }
  function tzLabel() {
    try {
      var p = new Intl.DateTimeFormat([], { timeZoneName: 'short' })
        .formatToParts(new Date()).filter(function (x) { return x.type === 'timeZoneName'; })[0];
      return p ? ' ' + p.value : '';
    } catch (e) { return ''; }
  }

  /* --- Device-sampled history (rolling 15 min, while open only) ------- */
  var hist = [], lastPush = 0;
  var KEEP_MS = 15 * 60 * 1000;
  function sample() {
    var spot = num(text('stripSpot'));
    if (spot == null) spot = num(text('spot'));
    if (spot == null || spot <= 0) return;
    var now = Date.now();
    var last = hist[hist.length - 1];
    if (last && now - lastPush < 3000 && spot === last.spot) return;
    if (now - lastPush < 1000) return;
    lastPush = now;
    var rsi = num(text('rsi'));
    var macd = null;
    var mm = text('spMomentum').match(/MACD\s+(-?\d+(?:\.\d+)?)/);
    if (mm) macd = parseFloat(mm[1]);
    hist.push({ t: now, spot: spot, rsi: rsi, macd: macd });
    while (hist.length && now - hist[0].t > KEEP_MS) hist.shift();
    if (hist.length > 600) hist.shift();
  }

  /* --- Canvas helpers -------------------------------------------------- */
  var GRID = 'rgba(124,58,237,.28)', AXIS = '#bdb0dc', CYAN = '#22d3ee';
  function ctxOf(id) {
    var cv = $(id);
    if (!cv) return null;
    var c = cv.getContext('2d');
    c.clearRect(0, 0, cv.width, cv.height);
    c.fillStyle = 'rgba(13,6,32,.55)';
    c.fillRect(0, 0, cv.width, cv.height);
    return { c: c, W: cv.width, H: cv.height };
  }
  function grid(c, W, H, padL, padR, padT, padB, rows) {
    c.strokeStyle = GRID; c.lineWidth = 1;
    for (var i = 0; i <= rows; i++) {
      var y = padT + (H - padT - padB) * i / rows;
      c.beginPath(); c.moveTo(padL, y); c.lineTo(W - padR, y); c.stroke();
    }
    for (var j = 0; j <= 4; j++) {
      var x = padL + (W - padL - padR) * j / 4;
      c.beginPath(); c.moveTo(x, padT); c.lineTo(x, H - padB); c.stroke();
    }
  }
  function label(c, txt, x, y, color, align) {
    c.fillStyle = color || AXIS; c.font = '19px sans-serif';
    c.textAlign = align || 'left'; c.fillText(txt, x, y); c.textAlign = 'left';
  }
  function xFor(t, t0, t1, padL, W, padR) {
    if (t1 <= t0) return padL;
    return padL + (t - t0) / (t1 - t0) * (W - padL - padR);
  }
  function timeAxis(c, W, H, padL, padR) {
    if (hist.length < 2) return;
    var t0 = hist[0].t, t1 = hist[hist.length - 1].t;
    label(c, clock(t0), padL, H - 6);
    label(c, clock((t0 + t1) / 2), W / 2, H - 6, AXIS, 'center');
    label(c, clock(t1) + tzLabel(), W - padR, H - 6, AXIS, 'right');
  }
  function collecting(c, W, H, what) {
    label(c, 'Collecting ' + what + ' while open — no backfill…', 16, H / 2 + 6);
  }

  /* --- Price panel: cyan spot line + dashed target level --------------- */
  function drawPrice(target) {
    var g = ctxOf('gcPrice'); if (!g) return;
    var c = g.c, W = g.W, H = g.H, pL = 14, pR = 118, pT = 16, pB = 34;
    grid(c, W, H, pL, pR, pT, pB, 4);
    var vals = hist.map(function (h) { return h.spot; });
    if (target != null) vals.push(target);
    if (!vals.length) { collecting(c, W, H, 'BTC spot samples'); return; }
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    var pad = Math.max(8, (max - min) * 0.18); min -= pad; max += pad;
    var yFor = function (v) { return pT + (max - v) / (max - min) * (H - pT - pB); };
    label(c, money(max), W - pR + 8, pT + 6);
    label(c, money(min), W - pR + 8, H - pB);
    if (target != null) {
      var ty = yFor(target);
      c.strokeStyle = '#f6c453'; c.lineWidth = 2; c.setLineDash([8, 6]);
      c.beginPath(); c.moveTo(pL, ty); c.lineTo(W - pR, ty); c.stroke();
      c.setLineDash([]);
      label(c, 'target', W - pR + 8, ty - 4, '#f6c453');
      label(c, money(target), W - pR + 8, ty + 18, '#f6c453');
    }
    if (hist.length < 2) { collecting(c, W, H, 'BTC spot samples'); return; }
    var t0 = hist[0].t, t1 = hist[hist.length - 1].t;
    c.strokeStyle = CYAN; c.lineWidth = 3; c.lineJoin = 'round'; c.beginPath();
    hist.forEach(function (h, i) {
      var x = xFor(h.t, t0, t1, pL, W, pR), y = yFor(h.spot);
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    });
    c.stroke();
    var last = hist[hist.length - 1];
    c.fillStyle = CYAN;
    c.beginPath(); c.arc(xFor(last.t, t0, t1, pL, W, pR), yFor(last.spot), 5, 0, 7); c.fill();
    label(c, money(last.spot), W - pR + 8, yFor(last.spot) + 6, CYAN);
    timeAxis(c, W, H, pL, pR);
  }

  /* --- RSI panel: 0-100, 30/70 bands ----------------------------------- */
  function drawRsi() {
    var g = ctxOf('gcRsi'); if (!g) return;
    var c = g.c, W = g.W, H = g.H, pL = 14, pR = 118, pT = 12, pB = 30;
    var yFor = function (v) { return pT + (100 - v) / 100 * (H - pT - pB); };
    c.fillStyle = 'rgba(255,125,143,.13)';
    c.fillRect(pL, yFor(100), W - pL - pR, yFor(70) - yFor(100));
    c.fillStyle = 'rgba(46,230,168,.13)';
    c.fillRect(pL, yFor(30), W - pL - pR, yFor(0) - yFor(30));
    grid(c, W, H, pL, pR, pT, pB, 2);
    [70, 50, 30].forEach(function (v) {
      c.strokeStyle = 'rgba(216,180,254,.45)'; c.setLineDash([6, 6]);
      c.beginPath(); c.moveTo(pL, yFor(v)); c.lineTo(W - pR, yFor(v)); c.stroke();
      c.setLineDash([]);
      label(c, String(v), W - pR + 8, yFor(v) + 6);
    });
    var pts = hist.filter(function (h) { return h.rsi != null; });
    if (pts.length < 2) { collecting(c, W, H, 'RSI samples'); return; }
    var t0 = hist[0].t, t1 = hist[hist.length - 1].t;
    c.strokeStyle = '#c084fc'; c.lineWidth = 3; c.lineJoin = 'round'; c.beginPath();
    pts.forEach(function (h, i) {
      var x = xFor(h.t, t0, t1, pL, W, pR), y = yFor(Math.max(0, Math.min(100, h.rsi)));
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    });
    c.stroke();
    var last = pts[pts.length - 1];
    label(c, 'RSI ' + last.rsi.toFixed(1), W - pR + 8,
      Math.max(pT + 14, Math.min(H - pB, yFor(last.rsi) + 6)), '#c084fc');
    timeAxis(c, W, H, pL, pR);
  }

  /* --- MACD panel: histogram + MACD line + signal (EMA9 of sampled
         MACD, labeled as such — display smoothing, not a model input) -- */
  function drawMacd() {
    var g = ctxOf('gcMacd'); if (!g) return;
    var c = g.c, W = g.W, H = g.H, pL = 14, pR = 118, pT = 12, pB = 30;
    grid(c, W, H, pL, pR, pT, pB, 2);
    var pts = hist.filter(function (h) { return h.macd != null; });
    if (pts.length < 2) { collecting(c, W, H, 'MACD samples'); return; }
    var k = 2 / (9 + 1), sig = pts[0].macd;
    pts.forEach(function (h) { sig = h.macd * k + sig * (1 - k); h._sig = sig; });
    var vals = [0];
    pts.forEach(function (h) { vals.push(h.macd, h._sig, h.macd - h._sig); });
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    var pad = Math.max(1, (max - min) * 0.15); min -= pad; max += pad;
    var yFor = function (v) { return pT + (max - v) / (max - min) * (H - pT - pB); };
    var t0 = hist[0].t, t1 = hist[hist.length - 1].t;
    var bw = Math.max(2, (W - pL - pR) / Math.max(24, pts.length) * 0.6);
    pts.forEach(function (h) {
      var d = h.macd - h._sig, x = xFor(h.t, t0, t1, pL, W, pR);
      c.fillStyle = d >= 0 ? 'rgba(46,230,168,.55)' : 'rgba(255,125,143,.55)';
      c.fillRect(x - bw / 2, Math.min(yFor(0), yFor(d)), bw,
        Math.max(1, Math.abs(yFor(d) - yFor(0))));
    });
    c.strokeStyle = 'rgba(243,239,255,.6)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(pL, yFor(0)); c.lineTo(W - pR, yFor(0)); c.stroke();
    [['macd', CYAN], ['_sig', '#f6c453']].forEach(function (s) {
      c.strokeStyle = s[1]; c.lineWidth = 2.5; c.lineJoin = 'round'; c.beginPath();
      pts.forEach(function (h, i) {
        var x = xFor(h.t, t0, t1, pL, W, pR), y = yFor(h[s[0]]);
        if (i) c.lineTo(x, y); else c.moveTo(x, y);
      });
      c.stroke();
    });
    var last = pts[pts.length - 1];
    label(c, 'MACD ' + (last.macd >= 0 ? '+' : '') + last.macd.toFixed(2),
      W - pR + 8, pT + 14, CYAN);
    label(c, 'signal ' + (last._sig >= 0 ? '+' : '') + last._sig.toFixed(2),
      W - pR + 8, pT + 36, '#f6c453');
    timeAxis(c, W, H, pL, pR);
  }

  /* --- Header + compact tape context ------------------------------------ */
  function renderHeader(target) {
    var spot = num(text('stripSpot'));
    if (spot == null) spot = num(text('spot'));
    var set = function (id, v) { var e = $(id); if (e) e.textContent = v; };
    set('gcSpot', money(spot));
    set('gcTarget', money(target));
    if (spot != null && target != null) {
      var d = spot - target;
      var el = $('gcDist');
      if (el) {
        el.textContent = (d >= 0 ? '+' : '−') + money(Math.abs(d)) + ' ' +
          (d >= 0 ? 'above' : 'below');
        el.style.color = d >= 0 ? 'var(--up)' : 'var(--down)';
      }
    } else set('gcDist', '—');
    var pill = $('gfPrintAge'), ageEl = $('gcPrintAge');
    if (ageEl) ageEl.innerHTML = pill && pill.innerHTML ? pill.innerHTML :
      '<span class="liveDot wait" aria-hidden="true"></span>WAITING · updated —';
    set('gcSamples', hist.length + ' samples · last 15 min while open');
    var rsi = num(text('rsi'));
    set('gcRsiVal', rsi == null ? '—' : rsi.toFixed(1) +
      (rsi >= 70 ? ' · overbought zone' : rsi <= 30 ? ' · oversold zone' : ''));
    var mm = text('spMomentum').match(/MACD\s+(-?\d+(?:\.\d+)?)/);
    set('gcMacdVal', mm ? ((parseFloat(mm[1]) >= 0 ? '+' : '') +
      parseFloat(mm[1]).toFixed(2)) : '—');
    // Tape: "Buy X BTC (n trades) · Sell Y (m) · delta ±Z · imbalance ±w"
    var tape = text('tape');
    var buy = tape.match(/Buy\s+([\d.]+)\s*BTC/), sell = tape.match(/Sell\s+([\d.]+)/);
    var imb = tape.match(/imbalance\s+([+-]?[\d.]+)/);
    var bar = $('gcTapeBuy'), lab = $('gcTapeLab');
    if (buy && sell && bar && lab) {
      var b = parseFloat(buy[1]), s = parseFloat(sell[1]), tot = b + s;
      bar.style.width = (tot > 0 ? b / tot * 100 : 50) + '%';
      lab.textContent = 'Tape buy ' + b.toFixed(3) + ' BTC · sell ' +
        s.toFixed(3) + ' BTC' + (imb ? ' · imbalance ' + imb[1] : '') +
        ' · multi-venue context, zero weight';
    } else if (lab) {
      if (bar) bar.style.width = '50%';
      lab.textContent = 'Tape unavailable right now — context only, never guessed.';
    }
  }

  /* --- Tier gate: free = blurred skeleton, all live values cleared ----- */
  function clearLive() {
    hist = []; lastPush = 0;
    ['gcSpot', 'gcTarget', 'gcDist', 'gcRsiVal', 'gcMacdVal'].forEach(function (id) {
      var e = $(id); if (e) { e.textContent = '🔒 Pro'; e.style.color = ''; }
    });
    var set = function (id, v) { var e = $(id); if (e) e.textContent = v; };
    var ageEl = $('gcPrintAge');
    if (ageEl) ageEl.innerHTML = '<span class="liveDot wait" aria-hidden="true"></span>WAITING · updated —';
    set('gcSamples', 'live chart is Prophet Pro');
    set('gcTapeLab', '🔒 Live tape context is Prophet Pro.');
    var bar = $('gcTapeBuy'); if (bar) bar.style.width = '50%';
    // Legacy chart values the frozen render wrote during a Pro session
    // must not linger visible on free tier.
    ['spot', 'emas', 'rsi'].forEach(function (id) { set(id, '🔒 Pro'); });
    set('chartRead', '🔒 Live chart read is Prophet Pro — free shows the delayed call + public record.');
    ['gcPrice', 'gcRsi', 'gcMacd', 'chart'].forEach(function (id) {
      var cv = $(id);
      if (cv) cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
    });
    var wrap = $('gcWrap'); if (wrap) wrap.classList.add('gcLocked');
    var lock = $('gcLock'); if (lock) lock.style.display = '';
  }
  function tick() {
    if (!isPro()) { clearLive(); return; }
    var wrap = $('gcWrap'); if (wrap) wrap.classList.remove('gcLocked');
    var lock = $('gcLock'); if (lock) lock.style.display = 'none';
    sample();
    var target = num(text('stripTarget'));
    if (target == null) target = num(text('target'));
    drawPrice(target);
    drawRsi();
    drawMacd();
    renderHeader(target);
  }
  function init() {
    if (!$('gcPrice')) return;
    tick();
    setInterval(tick, 1000);
  }
  document.addEventListener('prophet:tier', tick);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else init();
})();
