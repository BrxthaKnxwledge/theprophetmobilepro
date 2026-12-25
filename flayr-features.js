/* The Prophet — FLAYR-inspired record presentation (owner-approved
   2026-12-25), adapted into the current black-purple / serif / crystal-ball
   style. Display-only, zero model weight: reads the public snapshot/feed
   text already rendered, this device's session journal, and prophet:call
   events. Never computes probabilities, gates, or max price.
   Gating: public record/ledger/profit-at-size are free; the live
   skipped/NO TRADE reason is Pro-only and cleared on free tier. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function text(id) { var e = $(id); return e ? (e.textContent || '').trim() : ''; }
  function isPro() { return !!(window.ProphetTiers && window.ProphetTiers.isPro()); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function mk(tag, id, cls, html) {
    var e = document.createElement(tag);
    if (id) e.id = id;
    if (cls) e.className = cls;
    if (html) e.innerHTML = html;
    return e;
  }
  function money(v) {
    if (v == null || !isFinite(v)) return '—';
    return (v >= 0 ? '+' : '−') + '$' + Math.abs(v).toFixed(2);
  }

  /* Community/support placeholders — honest until owner configures real
     destinations. Set window.ProphetCommunityConfig before this script
     loads (or edit here at launch): {supportEmail:'', discordUrl:''}.
     Discord delivery is parked; no link is shown until configured. */
  var community = window.ProphetCommunityConfig || {};
  if (!window.ProphetCommunityConfig) window.ProphetCommunityConfig = community;

  /* ---- 8 · Subtle black variant within current style (remembered) ---- */
  var style = mk('style', 'flayrStyle', '', [
    '.flHeroTiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:10px 0}',
    '.flHeroTiles .tile .val{font-size:clamp(19px,5.5vw,27px);overflow-wrap:anywhere}',
    '.flProfit{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:10px 0}',
    '.flProfit .tile .val{font-size:clamp(18px,5vw,25px);overflow-wrap:anywhere}',
    '.flLedgerWrap{max-height:320px;overflow:auto;border:1px solid var(--line);border-radius:12px}',
    '.flLedger{width:100%;border-collapse:collapse;font-size:13px}',
    '.flLedger th{position:sticky;top:0;background:rgba(19,8,42,.96);color:#d8b4fe;text-align:left;padding:8px;letter-spacing:.06em;font-size:11px;z-index:1}',
    '.flLedger td{padding:7px 8px;border-bottom:1px solid var(--line);vertical-align:top;overflow-wrap:anywhere}',
    '.flLedger tr:last-child td{border-bottom:none}',
    '.flEngines{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;margin:10px 0}',
    '@media(max-width:520px){.flEngines{grid-template-columns:minmax(0,1fr)}}',
    '.flEngine{border:1px solid var(--line);border-radius:14px;padding:12px;background:rgba(0,0,0,.28);min-width:0}',
    '.flEngine h3{margin-top:0}',
    '.flSkip{border:1px solid rgba(246,196,83,.55);background:rgba(246,196,83,.07);border-radius:14px;padding:11px 12px;margin:10px 0}',
    '.flSkip.paper{border-color:rgba(46,230,168,.5);background:rgba(46,230,168,.06)}',
    '.flFooter{margin-top:10px;line-height:1.8}',
    '.flFooter a{color:#d8b4fe}',
    '#flUiToggle{background:rgba(0,0,0,.3);color:var(--mut);border:1px solid var(--line);border-radius:999px;padding:7px 13px;font-size:12px;font-weight:800;font-family:inherit;cursor:pointer}',
    '#flUiToggle.on{color:#fff;border-color:var(--acc);background:rgba(124,58,237,.35)}',
    /* Black variant: same layout, serif, ball and violet identity —
       deeper black surfaces, quieter glow. Not a rebrand. */
    'body[data-ui="black"]{--bg:#000;--card:rgba(10,8,14,.92);--line:rgba(167,139,250,.22);background:radial-gradient(700px 420px at 80% -5%,rgba(124,58,237,.16),transparent 60%),#000}',
    'body[data-ui="black"]::before{opacity:.45}',
    'body[data-ui="black"] header{background:linear-gradient(165deg,rgba(24,16,38,.85),rgba(0,0,0,.6));border-color:rgba(167,139,250,.18)}',
    'body[data-ui="black"] .card{background:linear-gradient(160deg,rgba(16,12,24,.94),rgba(5,4,8,.94));box-shadow:0 16px 40px rgba(0,0,0,.65)}',
    'body[data-ui="black"] h1,body[data-ui="black"] .headTitles h1{text-shadow:0 0 14px rgba(124,58,237,.35)}',
    'body[data-ui="black"] #gfBottomNav{background:rgba(5,4,8,.94);border-color:rgba(167,139,250,.28)}',
    'body[data-ui="black"] .flLedger th{background:rgba(8,6,12,.97)}',
    'body[data-ui="black"] .stickyRecord{background:rgba(5,4,8,.94)}'
  ].join('\n'));
  document.head.appendChild(style);

  function applyUiVariant(v) {
    var black = v === 'black';
    if (black) document.body.setAttribute('data-ui', 'black');
    else document.body.removeAttribute('data-ui');
    var btn = $('flUiToggle');
    if (btn) {
      btn.classList.toggle('on', black);
      btn.setAttribute('aria-pressed', black ? 'true' : 'false');
      btn.textContent = black ? '◐ Black variant: ON' : '◐ Black variant: OFF';
    }
    try { localStorage.setItem('prophetUiVariant', black ? 'black' : 'purple'); } catch (e) {}
  }
  var savedVariant = 'purple';
  try { savedVariant = localStorage.getItem('prophetUiVariant') || 'purple'; } catch (e) {}
  var toggleRow = mk('div', 'flUiRow', '', '<button type="button" id="flUiToggle" aria-pressed="false">◐ Black variant: OFF</button> <span class="small mut">same Prophet style, deeper black — remembered on this device</span>');
  toggleRow.style.margin = '8px 0 2px';
  var freshness = $('freshness');
  if (freshness && freshness.parentNode) freshness.parentNode.insertBefore(toggleRow, freshness.nextSibling);
  var uiBtn = toggleRow.querySelector('#flUiToggle') || $('flUiToggle');
  if (uiBtn) uiBtn.addEventListener('click', function () {
    applyUiVariant(document.body.getAttribute('data-ui') === 'black' ? 'purple' : 'black');
  });
  applyUiVariant(savedVariant);

  /* ---- Containers ---- */
  /* 4 · Hit-rate + W-L hero tiles, in Quick under the record rows. */
  var heroTiles = mk('div', 'flHeroTiles', 'flHeroTiles',
    '<div class="tile"><div class="lab">HIT RATE</div><div class="val" id="flHitRate">—</div><div class="note">graded windows, lifetime</div></div>' +
    '<div class="tile"><div class="lab">RECORD W–L</div><div class="val" id="flWinLoss">—</div><div class="note">every graded window counts</div></div>' +
    '<div class="tile"><div class="lab">EVIDENCE</div><div class="val" id="flEvidence">—</div><div class="note">distinct windows</div></div>');
  var quickBtn = document.querySelector('#quickCard [data-goto="full"]');
  if (quickBtn && quickBtn.parentNode) quickBtn.parentNode.insertBefore(heroTiles, quickBtn);

  /* 3 · Skipped / NO TRADE state card (live reason = Pro only). */
  var skipCard = mk('div', 'flSkipCard', 'flSkip liveOnly',
    '<b id="flSkipTitle">Window state: waiting on the print.</b>' +
    '<div class="small" id="flSkipReason">No live reason until market + spot land — nothing is guessed.</div>' +
    '<div class="small mut" id="flSkipFeed">Feed updated: —</div>');
  var liveWrap = document.querySelector('#quickCard .liveOnly');
  if (liveWrap) liveWrap.insertBefore(skipCard, liveWrap.firstChild);

  /* 1+2+6 · Ledger table + profit-at-size, Full §3 RECORD. */
  var recordCard = mk('div', 'flRecordCard', 'card',
    '<h2>Calls ledger · profit at size <span class="tag">paper · public record</span></h2>' +
    '<div class="flProfit">' +
    '<div class="tile"><div class="lab">AT $1 / CALL</div><div class="val" id="flProfit1">—</div><div class="note">scaled paper</div></div>' +
    '<div class="tile"><div class="lab">AT $10 / CALL</div><div class="val" id="flProfit10">—</div><div class="note">scaled paper</div></div>' +
    '<div class="tile"><div class="lab">AT $100 / CALL</div><div class="val" id="flProfit100">—</div><div class="note">scaled paper</div></div></div>' +
    '<div class="small mut" id="flProfitNote">Scaled linearly from the real $5-every-call paper book. Paper sizing only — not a promise, not achievable-size proof, fees/slippage at size not modeled.</div>' +
    '<h3>Calls ledger — newest first</h3>' +
    '<div class="flLedgerWrap"><table class="flLedger" aria-label="Calls ledger">' +
    '<thead><tr><th>Window</th><th>Call</th><th>Entry</th><th>Result</th></tr></thead>' +
    '<tbody id="flLedgerBody"><tr><td colspan="4">Ledger loading…</td></tr></tbody></table></div>' +
    '<div class="small mut" id="flLedgerNote">Backend ledger governs. Entry = ask on the called side when recorded; “—” means not in the public snapshot/feed, never invented.</div>');
  var journalHead = null;
  document.querySelectorAll('#sec-record ~ .card h2').forEach(function (h) {
    if (/Journal/.test(h.textContent)) journalHead = h;
  });
  if (journalHead) {
    var journalCard = journalHead.closest('.card');
    journalCard.parentNode.insertBefore(recordCard, journalCard);
  } else {
    var secRecord = $('sec-record');
    if (secRecord && secRecord.parentNode) secRecord.parentNode.insertBefore(recordCard, secRecord.nextSibling);
  }

  /* 5 · Second engine slot: Prophet 1 live record vs Prophet 2.0
     status-only. No 2.0 calls, no blended record. */
  var engines = mk('div', 'flEnginesCard', 'card',
    '<h2>Engines</h2><div class="flEngines">' +
    '<div class="flEngine"><h3>🔮 Prophet 1 · v1.4.1 frozen</h3>' +
    '<div class="big" id="flEng1Record" style="font-size:20px">—</div>' +
    '<div class="small mut" id="flEng1Note">Live BTC 15-minute analyzer. Record above is Prophet 1 only.</div></div>' +
    '<div class="flEngine"><h3>✦ Prophet 2.0 · shadow challenger</h3>' +
    '<div class="big" style="font-size:20px">No calls yet</div>' +
    '<div class="small" id="flEng2Status">Status loading…</div>' +
    '<div class="small mut">Separate record placeholder: — W–L. Prophet 2 earns its crown before it makes a call; its record will never be blended into Prophet 1.</div></div>' +
    '</div>');
  var p2Head = null;
  document.querySelectorAll('#sec-health ~ .card h2').forEach(function (h) {
    if (/Prophet 2\.0/.test(h.textContent)) p2Head = h;
  });
  if (p2Head) {
    var p2Card = p2Head.closest('.card');
    p2Card.parentNode.insertBefore(engines, p2Card);
  }

  /* 7 · Community/support footer (honest placeholders). */
  var footer = document.querySelector('footer.sub');
  if (footer) {
    var support = community.supportEmail
      ? '<a href="mailto:' + esc(community.supportEmail) + '">' + esc(community.supportEmail) + '</a>'
      : 'support email coming soon';
    var discord = community.discordUrl && /^https:\/\//.test(community.discordUrl)
      ? '<a href="' + esc(community.discordUrl) + '" target="_blank" rel="noopener">Discord community</a>'
      : 'Discord community coming soon';
    footer.appendChild(mk('div', 'flFooter', 'flFooter small',
      'The Prophet — BTC 15-Minute Analyzer · paper only, not financial advice.<br>' +
      'Support: ' + support + ' · ' + discord));
  }

  /* ---- Public record rendering (snapshot + already-rendered DOM) ---- */
  var snap = null;
  function loadSnap() {
    fetch('snapshot.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) { snap = d; renderPublic(); })
      .catch(function () { renderPublic(); });
  }
  function sessionRows() {
    try {
      var s = JSON.parse(localStorage.getItem('prophetSession') || '[]');
      return Array.isArray(s) ? s : [];
    } catch (e) { return []; }
  }
  function parsePrevious(prev) {
    /* e.g. "10:45-11:00 AM DOWN 56.6% -> UP (wrong)" */
    var m = String(prev || '').match(/^(.*?)\s+(UP|DOWN)\s+([\d.]+)%\s*->\s*(UP|DOWN)\s*\((right|wrong)\)/i);
    if (!m) return prev ? { window: prev, call: '—', entry: null, result: '—' } : null;
    return {
      window: m[1], call: m[2].toUpperCase() + ' ' + m[3] + '%', entry: null,
      result: m[5].toLowerCase() === 'right' ? 'WIN' : 'LOSS',
      settled: m[4].toUpperCase()
    };
  }
  function feedRows() {
    /* Future live record feed may carry recent_calls/calls/journal rows;
       render them if present, newest first. Absent = snapshot + device. */
    var src = snap || {};
    var rows = src.recent_calls || src.calls || src.journal ||
      (src.record && (src.record.recent_calls || src.record.calls));
    if (!Array.isArray(rows) || !rows.length) return null;
    return rows.slice().reverse().map(function (r) {
      var entry = r.entry_cents != null ? r.entry_cents
        : r.ask_cents != null ? r.ask_cents
        : r.entry != null ? r.entry * (r.entry <= 1 ? 100 : 1)
        : r.ask != null ? r.ask * (r.ask <= 1 ? 100 : 1) : null;
      var result = r.result || (r.settled && r.call
        ? (String(r.settled).toUpperCase() === String(r.call).toUpperCase() ? 'WIN' : 'LOSS')
        : 'PENDING');
      return {
        window: r.window || r.window_label || r.ticker || '—',
        call: (r.call || r.direction || '—') +
          (r.confidence_pct != null ? ' ' + Number(r.confidence_pct).toFixed(1) + '%' : ''),
        entry: entry, result: String(result).toUpperCase(), settled: r.settled || ''
      };
    });
  }
  function badge(result) {
    var cls = result === 'WIN' ? 'win' : result === 'LOSS' ? 'loss' : 'pend';
    return '<span class="wlBadge ' + cls + '">' + esc(result) + '</span>';
  }
  function renderPublic() {
    var r = (snap && snap.record) || {};
    var b = (snap && snap.five_dollar_book) || {};
    /* Prefer fresher DOM book text for P&L when the live feed updated it. */
    var domPnl = (text('book5') || text('topBook5')).match(/([+−-])\$([\d.]+)/);
    var pnl5 = domPnl ? (domPnl[1] === '+' ? 1 : -1) * parseFloat(domPnl[2])
      : (b.pnl_usd != null ? Number(b.pnl_usd) : null);

    if ($('flHitRate')) $('flHitRate').textContent = r.win_pct != null ? r.win_pct + '%' : '—';
    if ($('flWinLoss')) $('flWinLoss').textContent =
      r.right != null ? r.right + 'W–' + r.wrong + 'L' : '—';
    if ($('flEvidence')) $('flEvidence').textContent =
      r.evidence_windows != null ? r.evidence_windows : '—';
    if ($('flEng1Record')) $('flEng1Record').textContent =
      r.right != null ? r.right + 'R/' + r.wrong + 'W · ' + r.win_pct + '%' : '—';
    var p2 = (snap && snap.prophet2) || {};
    if ($('flEng2Status')) $('flEng2Status').textContent =
      (p2.phase || 'Phase 1 — Data Recorder only') + '. ' +
      (p2.status_note || 'Recorder only — no probabilities, no calls.') +
      ' Status snapshot ' + (snap && snap.generated_at
        ? new Date(snap.generated_at).toLocaleString() : 'unavailable') + '.';

    [1, 10, 100].forEach(function (size) {
      var el = $('flProfit' + size);
      if (!el) return;
      var v = pnl5 == null ? null : pnl5 / 5 * size;
      el.textContent = money(v);
      el.style.color = v == null ? '' : v >= 0 ? 'var(--up)' : 'var(--down)';
    });
    var pn = $('flProfitNote');
    if (pn) pn.textContent = 'Scaled linearly from the real $5-every-call paper book' +
      (pnl5 != null ? ' (' + money(pnl5) + ' at $5/call, ' +
        (b.wins != null ? b.wins + 'W–' + b.losses + 'L' : 'record above') + ')' : '') +
      '. Paper sizing only — not a promise, not achievable-size proof, fees/slippage at size not modeled. ' +
      'Record freshness: ' + (text('recordFresh') || 'checking…') + '.';

    /* Ledger: feed rows if the record feed provides them; otherwise the
       public previous settled window + this device's session (labeled). */
    var rows = feedRows();
    var sourceNote;
    if (rows) {
      sourceNote = 'Source: public record feed/snapshot recent calls, newest first. Backend ledger governs.';
    } else {
      rows = [];
      var prev = parsePrevious(r.previous_window || text('recPrev'));
      sessionRows().slice().reverse().forEach(function (s) {
        rows.push({
          window: s.window || s.ticker || '—',
          call: (s.call || '—') + (s.conf != null ? ' ' + Number(s.conf).toFixed(1) + '%' : '') +
            (s.decision ? ' · ' + s.decision : ''),
          entry: s.ask != null ? Number(s.ask) * 100 : null,
          result: !s.result ? 'PENDING' : (s.result === s.call ? 'WIN' : 'LOSS'),
          settled: s.result || '', device: true
        });
      });
      if (prev) rows.push(prev);
      sourceNote = 'Source: public snapshot previous settled window' +
        (snap && snap.generated_at ? ' (snapshot ' + new Date(snap.generated_at).toLocaleString() + ')' : '') +
        ' plus windows opened on this device (manual grading, labeled in Journal). ' +
        'Full per-window ledger rows arrive with the live record feed — not invented here. Backend ledger governs.';
    }
    var body = $('flLedgerBody');
    if (body) {
      body.innerHTML = rows.length ? rows.map(function (row) {
        return '<tr><td>' + esc(row.window) + (row.device ? ' <span class="mut">(device)</span>' : '') +
          '</td><td>' + esc(row.call) + '</td><td>' +
          (row.entry != null && isFinite(row.entry) ? Number(row.entry).toFixed(1) + '¢' : '—') +
          '</td><td>' + badge(row.result || 'PENDING') +
          (row.settled ? ' <span class="mut">settled ' + esc(row.settled) + '</span>' : '') +
          '</td></tr>';
      }).join('') : '<tr><td colspan="4">No ledger rows in the public snapshot yet — record above is still public; nothing is guessed.</td></tr>';
    }
    var ln = $('flLedgerNote');
    if (ln) ln.textContent = sourceNote +
      ' Entry = ask on the called side when recorded; “—” means not in the public snapshot/feed, never invented. ' +
      'Skipped/NO TRADE windows stay in the record — direction graded every window, purchase is a separate scoreboard.';
  }

  /* ---- 3 · Live skipped/NO TRADE card (Pro only) ---- */
  var lastCall = null;
  document.addEventListener('prophet:call', function (e) {
    if (!isPro() || !e.detail) return;
    lastCall = e.detail;
    renderSkip();
  });
  function renderSkip() {
    var card = $('flSkipCard');
    if (!card) return;
    if (!isPro()) {
      card.style.display = 'none';
      if ($('flSkipTitle')) $('flSkipTitle').textContent = '🔒 Pro';
      if ($('flSkipReason')) $('flSkipReason').textContent = '';
      if ($('flSkipFeed')) $('flSkipFeed').textContent = '';
      lastCall = null;
      return;
    }
    card.style.display = '';
    var rec = lastCall && lastCall.recommendation;
    var title = $('flSkipTitle'), reason = $('flSkipReason'), feed = $('flSkipFeed');
    if (!rec) {
      card.classList.remove('paper');
      if (title) title.textContent = 'Window state: waiting on the print.';
      if (reason) reason.textContent = 'No live reason until market + spot land — nothing is guessed.';
    } else if (rec === 'NO TRADE') {
      card.classList.remove('paper');
      if (title) title.textContent = '⏭ Skipped — NO TRADE this window' +
        (lastCall.windowLabel ? ' · ' + lastCall.windowLabel : '');
      var why = text('why').split('\n').filter(function (l) { return /^FAIL/.test(l); })
        .slice(0, 3).join(' · ');
      if (reason) reason.textContent = (text('spReason') || 'Price/gates fail — direction is still graded.') +
        (why ? ' Failed: ' + why : '') +
        ' Skipped windows stay in the public record.';
    } else {
      card.classList.add('paper');
      if (title) title.textContent = '✓ Not skipped — ' + rec +
        (lastCall.windowLabel ? ' · ' + lastCall.windowLabel : '');
      if (reason) reason.textContent = text('spReason') ||
        'All gates pass at this price — paper only, nothing is placed.';
    }
    if (feed) feed.textContent = 'Feed updated: ' +
      (lastCall && lastCall.updatedAt
        ? new Date(lastCall.updatedAt * 1000).toLocaleTimeString()
        : '—') +
      ' · ' + (text('freshness') || 'freshness checking…') +
      ' · record ' + (text('recordFresh') || 'checking…');
  }

  function tick() { renderPublic(); renderSkip(); }
  document.addEventListener('prophet:tier', tick);
  setInterval(tick, 2000);
  setInterval(loadSnap, 300000);
  loadSnap(); tick();
  window.ProphetFlayrFeatures = {
    tick: tick, applyUiVariant: applyUiVariant,
    _test: { parsePrevious: parsePrevious, money: money, renderPublic: renderPublic }
  };
})();
