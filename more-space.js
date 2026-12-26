/* The Prophet — More section matched to owner Space video (2026-12-25).
   Layout/density only, current serif/violet style. Display-only, zero
   model weight: mirrors values the frozen v1.4.1 render already wrote
   to the Pro DOM; never computes probabilities, gates, or max price.
   Free tier: every live mirror is cleared (cards are .liveOnly and the
   tier gate hides them; this is belt-and-braces so no live value sits
   in free DOM). Public record tiles come from snapshot.json only. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function isPro() { return !!(window.ProphetTiers && window.ProphetTiers.isPro()); }
  function text(id) { var e = $(id); return e ? (e.textContent || '').trim() : ''; }
  function set(id, v) { var e = $(id); if (e) e.textContent = v; }
  function num(txt) {
    if (!txt) return null;
    var m = String(txt).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  }
  var LIVE_IDS = ['mlMissed', 'mlFresh', 'mlCloses', 'mlLiveMeta', 'mlVerdict',
    'mlLean', 'mlGradeLine', 'mlLiveLean', 'mlBallPct', 'mlBallLab',
    'mlPriceSide', 'mlPriceLine', 'mlPriceLab', 'mlTileDir', 'mlTileDirNote',
    'mlTileData', 'mlTileDataNote', 'mlTileExec', 'mlTileExecNote',
    'mlTickerSpot', 'mlTickerMeta', 'mlTickerDist', 'mlFinalNote',
    'mlTapeSummary', 'mlRiskSpot', 'mlRiskDist', 'mlRiskTime',
    'mlRiskMinute', 'mlRiskFlip', 'mlRiskFlow', 'mlRiskOdds',
    'mlRiskReversal', 'mlModelVsMarket'];
  function clearLive() {
    LIVE_IDS.forEach(function (id) { set(id, '🔒 Pro'); });
    var chips = $('mlChips');
    if (chips) chips.innerHTML = '<span class="mlChip">🔒 Pro</span>';
    ['mlSplitUp', 'mlSplitDn'].forEach(function (id) {
      var e = $(id); if (e) e.style.width = '50%';
    });
    var tb = $('mlTapeBuy'); if (tb) tb.style.width = '50%';
  }

  function renderWarnings() {
    var sig = text('signalsList');
    var missed = [];
    [1, 3, 5, 7].forEach(function (cp) {
      var re = new RegExp('Minute ' + cp + '[^\\n]*missed', 'i');
      if (re.test(sig)) missed.push(cp);
    });
    set('mlMissed', missed.length
      ? '⚠ Missed checkpoints: minute ' + missed.join(', ') +
        ' — labeled MISSED, never backfilled'
      : '✓ No missed checkpoints this window while open — missed stays missed, never backfilled');
    var fresh = text('freshness'), printAge = text('gfPrintAge');
    set('mlFresh', 'Freshness: ' + (fresh || 'feeds loading…') +
      (printAge ? ' · ' + printAge : '') +
      ' · REST polling, not streaming. What the model believes, how strong ' +
      'the evidence is, and whether the price is worth acting on — in that order.');
  }

  function renderDecision() {
    var dec2 = text('spDecision2'); // "NO TRADE · UP 94.2% · grade A"
    var verdict = /PAPER/.test(dec2) ? 'PAPER TRADE' :
      (/NO TRADE/.test(dec2) ? 'NO TRADE' : 'WAITING');
    var vEl = $('mlVerdict');
    if (vEl) {
      vEl.textContent = verdict;
      vEl.className = 'mlVerdict' + (verdict === 'PAPER TRADE' ? ' paper' : '');
    }
    var up = num(text('probUpLab')), down = num(text('probDownLab'));
    var side = up != null && down != null ? (up >= down ? 'UP' : 'DOWN') : null;
    set('mlLean', up == null ? 'LEAN —' :
      'LEAN UP ' + up.toFixed(1) + '% · DOWN ' + down.toFixed(1) + '%');
    set('mlGradeLine', text('spGrade') || ('Grade ' + (text('grade') || '—')));
    set('mlLiveLean', '● LIVE display: lean ' + (side || '—') + ' ' +
      (side === 'UP' ? up : down) + '% · flip risk ' +
      (text('spFlipVal') || text('flip') || '—') +
      ' · frozen v1.4.1 — official call stays on the snapshot, live lean can move first.');
    set('mlBallPct', side ? (side === 'UP' ? up : down).toFixed(1) + '%' : '—');
    set('mlBallLab', side ? side + ' lean' : 'lean');
    if (up != null) {
      var su = $('mlSplitUp'), sd = $('mlSplitDn');
      if (su) su.style.width = Math.max(0, Math.min(100, up)) + '%';
      if (sd) sd.style.width = Math.max(0, Math.min(100, 100 - up)) + '%';
    }
    set('mlCloses', text('windowLabel') ?
      text('windowLabel') + ' · closes in ' + (text('leftLabel') || '—') : 'closes —');
    set('mlLiveMeta', 'model snapshot · ' + (text('gfPrintAge') || 'WAITING · updated —') +
      ' · ticker + odds live while visible');
    // Price discipline mirror (ask/max parsed from frozen render spCost)
    var cost = text('spCost'); // "Costs 99.9¢ · worth paying 90.0¢"
    var ask = num(cost), max = null;
    var mm = cost.match(/worth paying\s*([\d.]+)/);
    if (mm) max = parseFloat(mm[1]);
    set('mlPriceSide', side ? 'YES · ' + side : '—');
    set('mlPriceLine', ask == null ? 'Ask vs max loading…' :
      max == null ? 'ask ' + ask.toFixed(1) + '¢ · no max entry — gates fail, no trade at any price shown' :
      ask > max + 5 ? 'ask ' + ask.toFixed(1) + '¢ is above max+5 ' +
        (max + 5).toFixed(1) + '¢ — outside the all-three paper gate, NO TRADE' :
      ask > max ? 'ask ' + ask.toFixed(1) + '¢ is above max ' + max.toFixed(1) +
        '¢ but within max+5 — PAPER only if conf ≥55% and EV > 0¢ also pass' :
        'ask ' + ask.toFixed(1) + '¢ is at/under max entry ' + max.toFixed(1) +
        '¢ — inside paper gate (paper only if all three pass)');
    set('mlPriceLab', text('spBarLab') || 'MAX — · ASK —');
    if (max != null) {
      var gz = $('mlGreenZone'), hz = $('mlHatch'), mk = $('mlMaxMark');
      var mp = Math.max(0, Math.min(100, max));
      if (gz) gz.style.width = mp + '%';
      if (hz) { hz.style.left = mp + '%'; hz.style.width = (100 - mp) + '%'; }
      if (mk) mk.style.left = 'calc(' + mp + '% - 1px)';
    }
    if (ask != null) {
      var am = $('mlAskMark');
      if (am) am.style.left = 'calc(' + Math.max(0, Math.min(100, ask)) + '% - 1px)';
    }
    // Directional / Data / Execution tiles (display labels only)
    var conf = side ? (side === 'UP' ? up : down) : null;
    set('mlTileDir', conf == null ? '—' :
      conf >= 75 ? 'STRONG LEAN' : conf >= 65 ? 'LEAN' :
      conf >= 56 ? 'WEAK LEAN' : 'COIN FLIP');
    set('mlTileDirNote', side ? side + ' ' + conf.toFixed(1) + '% · ' +
      (text('spGrade') || '') : 'lean + grade');
    var stale = /STALE/i.test(text('lastPrint')) ||
      /stale/i.test(($('gfPrintAge') || {}).className || '');
    set('mlTileData', stale ? 'STALE' : 'GOOD');
    set('mlTileDataNote', (text('gfPrintAge') || 'WAITING · updated —') +
      ' · BRTI approx · snapshot governs');
    set('mlTileExec', ask == null ? '—' :
      max == null ? 'NO ENTRY' : ask > max ? 'POOR PRICE' : 'FAIR PRICE');
    set('mlTileExecNote', (text('askmax') || 'ask vs max —') +
      ' · EV ' + (text('ev') || '—'));
  }

  function renderTickerTape() {
    set('mlTickerSpot', text('stripSpot') || '—');
    set('mlTickerMeta', 'BTC vs target (BRTI approximation — not official BRTI) · ' +
      (text('gfPrintAge') || 'WAITING · updated —') + ' · ~1s while visible, pauses hidden');
    set('mlTickerDist', (text('stripDist') || '—') + ' ' +
      (text('stripDistNote') || 'vs target') + ' · target ' +
      (text('stripTarget') || '—') + ' · amber dashed = official window target on chart');
    var left = text('stripLeft');
    var mins = num(left);
    set('mlFinalNote', mins != null && mins < 3 ?
      'Final minutes — leads can still flip. ' + left + ' left.' : '');
    if (window.ProphetLiveTape) return; // live-tape.js owns More tape summary
    var tape = text('tape');
    var buy = tape.match(/Buy\s+([\d.]+)\s*BTC/), sell = tape.match(/Sell\s+([\d.]+)\s*BTC/);
    if (buy && sell) {
      var b = parseFloat(buy[1]), s2 = parseFloat(sell[1]);
      var pct = b + s2 > 0 ? b / (b + s2) * 100 : 50;
      var tb = $('mlTapeBuy'); if (tb) tb.style.width = pct + '%';
      set('mlTapeSummary', 'Buys ' + b.toFixed(3) + ' BTC · Sells ' +
        s2.toFixed(3) + ' BTC · ' +
        (b >= s2 ? 'buyers pressing' : 'sellers pressing') +
        ' · display-only context');
    } else {
      set('mlTapeSummary', tape || 'Tape loading…');
    }
  }

  function renderRisk() {
    set('mlRiskSpot', text('stripSpot') || '—');
    set('mlRiskDist', text('railDistance') || text('stripDist') || '—');
    set('mlRiskTime', text('ringTime') || text('stripLeft') || '—');
    set('mlRiskMinute', text('progressElapsed') || 'minute — of 15');
    set('mlRiskFlip', text('flip') || '—');
    set('mlRiskFlow', text('flow') || '—');
    set('mlRiskOdds', (text('centUp') || '—') + ' / ' + (text('centDown') || '—'));
    set('mlRiskReversal', text('engReversal') || text('reversal') || 'watching');
    set('mlModelVsMarket', 'Model vs market: model P(UP) ' +
      (text('spModelP') || '—') + ' · market-implied ' +
      (text('spImpliedP') || '—') + ' · ' + (text('gfEdge') || '') +
      ' · agreement ' + (text('spAgreement') || '—'));
    var sig = text('signalsList');
    var chips = $('mlChips');
    if (chips) {
      chips.innerHTML = [1, 3, 5, 7].map(function (cp) {
        var done = new RegExp('Minute ' + cp + '[^\\n]*%').test(sig);
        var missed = new RegExp('Minute ' + cp + '[^\\n]*missed', 'i').test(sig);
        var m = sig.match(new RegExp('Minute ' + cp + '[^\\n]*'));
        var lab = m ? m[0].replace('Minute ', 'min ').replace(' — ', ' · ') :
          'min ' + cp + ' pending';
        return '<span class="mlChip' + (done ? ' done' : missed ? ' missed' : '') +
          '">' + lab.replace(/</g, '&lt;') + '</span>';
      }).join('');
    }
  }

  function tick() {
    if (!isPro()) { clearLive(); return; }
    renderWarnings(); renderDecision(); renderTickerTape(); renderRisk();
  }

  /* Public record extra tiles: LIVE record feed first (auto-updating),
     static snapshot.json only as fallback if the feed is unreachable. */
  var RECORD_URL = window.PROPHET_RECORD_URL ||
    'https://prophet-record.marquezmcd1.workers.dev/record';
  function loadPublicRecord() {
    fetch(RECORD_URL + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.record) { renderTiles(d, 'live feed'); return null; }
        return fetch('snapshot.json?t=' + Date.now(), { cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (s) {
            if (!s) throw new Error('no record');
            renderTiles(s, 'snapshot fallback');
          });
      }).catch(function () {
        set('mlDiscBook', 'unavailable — not guessed');
        set('mlShadowBook', 'unavailable — not guessed');
        set('mlRecordSrc', 'record unavailable');
      });
  }
  function renderTiles(s, src) {
    var d = s.disciplined_book || {};
    set('mlDiscBook', d.trades != null ?
      d.wins + 'W–' + d.losses + 'L · ' + (d.pnl_usd >= 0 ? '+$' : '−$') +
      Math.abs(d.pnl_usd).toFixed(2) : '—');
    var v = ((s.shadow_looser_prospective || {}).variants || {}).ev_positive || {};
    set('mlShadowBook', v.trades != null ?
      v.wins + 'W–' + v.losses + 'L · ' + (v.pnl >= 0 ? '+$' : '−$') +
      Math.abs(v.pnl).toFixed(2) + ' paper' : '—');
    if (s.model && s.model.version) {
      set('mlModelVer', 'v' + s.model.version + (s.model.frozen ? ' frozen' : ''));
    } else if (s.model_version) {
      set('mlModelVer', 'v' + s.model_version + ' frozen');
    }
    var when = s.generated_at ? new Date(s.generated_at).toLocaleTimeString([], {hour:'numeric',minute:'2-digit',second:'2-digit',hour12:true}) : '—';
    set('mlRecordSrc', src + ' · updated ' + when + ' · server settlement ledger (canonical) governs');
  }

  document.addEventListener('prophet:tier', tick);
  document.addEventListener('prophet:call', tick);
  setInterval(tick, 1000);
  tick(); loadPublicRecord();
  setInterval(function(){if(!document.hidden)loadPublicRecord();},15000);
})();
