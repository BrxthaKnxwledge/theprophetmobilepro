/* The Prophet — live chart tickers (owner request 2026-12-25).
   Every chart panel carries a price/clock/print-age ticker updating
   ~1s while visible, pauses when the tab is hidden, and resumes
   instantly on return (render + candle/tape re-poll, throttled).
   Display/feed only, zero model weight: reads S/DOM values the frozen
   v1.4.1 render already produced; never mutates model inputs.
   Live values are Pro-gated exactly like the charts they label. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function isPro() { return !!(window.ProphetTiers && window.ProphetTiers.isPro()); }
  function text(id) { var e = $(id); return e ? (e.textContent || '').trim() : ''; }
  function money(v) {
    return v == null || !isFinite(v) ? '—' : '$' + Number(v).toLocaleString(
      undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function clock() {
    return new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York',
      hour: 'numeric', minute: '2-digit', second: '2-digit',
      hour12: true }).format(new Date()) + ' ET';
  }

  var style = document.createElement('style');
  style.textContent = '.liveTick{font-size:12.5px;font-weight:700;' +
    'color:var(--acc,#c084fc);margin:2px 0 4px;' +
    'font-variant-numeric:tabular-nums}';
  document.head.appendChild(style);

  var PANELS = [
    ['gcPrice', 'Price'], ['gcRsi', 'RSI'], ['gcMacd', 'MACD'],
    ['gfContractChart', 'Contract Yes/No'], ['contractChart', 'Contract ask'],
    ['spark', 'Prob path'], ['suCpCanvas', 'Checkpoint path'],
    ['suCalCanvas', 'Calibration']
  ];
  var labs = {};
  PANELS.forEach(function (p) {
    var el = $(p[0]);
    if (!el || !el.parentNode) return;
    var d = document.createElement('div');
    d.className = 'liveTick';
    d.id = 'lt-' + p[0];
    d.setAttribute('aria-hidden', 'true');
    d.textContent = p[1] + ' · waiting…';
    el.parentNode.insertBefore(d, el);
    labs[p[0]] = { d: d, name: p[1] };
  });

  function panelVal(id) {
    var lr = (typeof S !== 'undefined') ? S.lastResult : null;
    if (id === 'gcRsi') return 'RSI ' + (text('gcRsiVal') || text('rsi') || '—');
    if (id === 'gcMacd') return 'MACD ' + (text('gcMacdVal') || '—');
    if (id === 'gfContractChart') {
      var y = text('centUp'), n = text('centDown');
      return (y && n) ? 'Yes ' + y + ' · No ' + n : 'collecting…';
    }
    if (id === 'contractChart') return 'ask vs max ' + (text('askmax') || '—');
    if (id === 'spark' || id === 'suCpCanvas') {
      return lr && lr.r ? 'UP ' + lr.r.prediction.up_pct.toFixed(1) + '%' : '—';
    }
    if (id === 'suCalCanvas') return text('recordFresh') || 'record feed';
    return money(typeof S !== 'undefined' ? S.spot : null);
  }

  /* Prob-path sparkline: checkpoint points + live P(UP) point, so the
     canvas moves every second instead of only at minute checkpoints.
     Same geometry as renderCheckpoints; originals never rewritten. */
  function drawSparkLive() {
    var cv = $('spark');
    if (!cv || typeof S === 'undefined' || !S.mkt) return;
    var cps = S.checkpoints[S.mkt.ticker] || {};
    var elapsed = 15 - Math.max(0,
      (new Date(S.mkt.close_time) - Date.now()) / 60000);
    var ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = '#33205c';
    ctx.beginPath(); ctx.moveTo(0, 56); ctx.lineTo(700, 56); ctx.stroke();
    var pts = [1, 3, 5, 7].filter(function (cp) { return cps[cp]; })
      .map(function (cp) { return [60 + (cp - 1) * 100, 112 - cps[cp].up * 1.12]; });
    var lr = S.lastResult;
    if (lr && lr.r) {
      pts.push([60 + Math.max(0, Math.min(14, elapsed - 1)) * 100,
        112 - lr.r.prediction.up_pct * 1.12]);
    }
    if (pts.length < 2) return;
    ctx.strokeStyle = '#c084fc'; ctx.lineWidth = 3; ctx.beginPath();
    pts.forEach(function (p, i) {
      if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
    });
    ctx.stroke();
    ctx.fillStyle = '#f3efff';
    pts.forEach(function (p) {
      ctx.beginPath(); ctx.arc(p[0], p[1], 5, 0, 7); ctx.fill();
    });
  }

  function tick() {
    if (document.hidden) return; // pause hidden; resume() is instant
    var pro = isPro();
    var now = Date.now();
    var age = (typeof S !== 'undefined' && S.spotT)
      ? (now - S.spotT) / 1000 : null;
    var state = age == null ? 'WAITING' : (age > 10 ? 'DELAYED' : 'LIVE');
    PANELS.forEach(function (p) {
      var L = labs[p[0]];
      if (!L) return;
      L.d.textContent = pro
        ? '● ' + state + ' ' + L.name + ' · ' + panelVal(p[0]) + ' · ' +
          clock() + ' · print ' + (age == null ? '—' : age.toFixed(0) + 's ago') +
          ' · ~1s while visible'
        : '🔒 Pro · ' + L.name;
    });
    if (pro) { try { drawSparkLive(); } catch (e) {} }
  }

  var lastResumePoll = 0;
  function resume() {
    if (document.hidden) return;
    if (typeof render === 'function') { try { render(); } catch (e) {} }
    tick();
    var n = Date.now();
    if (n - lastResumePoll > 10000) { // refresh chart data, rate-safe
      lastResumePoll = n;
      if (typeof pollCandles === 'function') { try { pollCandles(); } catch (e) {} }
      if (typeof pollTape === 'function') { try { pollTape(); } catch (e) {} }
    }
  }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('pageshow', resume);
  window.addEventListener('focus', resume);
  window.addEventListener('online', resume);
  document.addEventListener('prophet:tier', tick);
  setInterval(tick, 1000);
  tick();
  window.ProphetLiveCharts = { tick: tick, resume: resume };
})();
