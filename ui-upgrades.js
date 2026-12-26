/* The Prophet Mobile Pro — UI upgrades (owner-approved 2026-12-26).
   DISPLAY ONLY, zero model weight. Frozen v1.4.1 parity untouched: this
   layer only reads values the frozen render already wrote to the DOM,
   the prophet:call event, and the public record feed. It never computes
   or alters probabilities, gates, max price, or the record.
   Tier gating UNCHANGED: live values render only when ProphetTiers.isPro()
   (Pro / trial / promo). Free tier sees the delayed previous window and
   the public record, labeled DELAYED — live DOM values are never read
   into this layer on free, and everything live is cleared on downgrade.
   Record is never paywalled. Paper only, no guaranteed calls.
   Reversible: remove this file + its <script> tag in index.html. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function isPro() { return !!(window.ProphetTiers && window.ProphetTiers.isPro()); }
  function text(id) { var e = $(id); return e ? (e.textContent || '').trim() : ''; }
  function num(txt) {
    if (!txt) return null;
    var m = String(txt).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  }
  var reduced = false;
  try {
    reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {}
  function local12(t) {
    return new Date(t).toLocaleTimeString([], {
      hour: 'numeric', minute: '2-digit', hour12: true
    });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ================= CSS (black-purple crystal, phone-first) ============ */
  var css = [
    ':root{--pu-nav-h:64px}',
    'body{padding-bottom:calc(var(--pu-nav-h) + 92px + env(safe-area-inset-bottom))}',
    '#prophetMenuBtn{bottom:calc(var(--pu-nav-h) + 16px + env(safe-area-inset-bottom))}',
    /* sticky decision bar */
    '#puSticky{position:sticky;top:calc(6px + env(safe-area-inset-top));z-index:30;',
    ' display:flex;gap:8px;align-items:center;min-width:0;margin:8px 0;',
    ' background:rgba(13,6,32,.94);border:1px solid rgba(167,139,250,.55);',
    ' border-radius:999px;padding:8px 14px;backdrop-filter:blur(14px);',
    ' box-shadow:0 10px 30px rgba(0,0,0,.5),0 0 16px rgba(124,58,237,.35);font-size:13px}',
    '#puStickySide{font-weight:900;font-size:16px;white-space:nowrap}',
    '#puStickySide.up{color:var(--up)}#puStickySide.down{color:var(--down)}',
    '#puStickySide.delayed{color:#d8b4fe;font-size:13px;letter-spacing:.6px}',
    '#puStickyMeta{flex:1;min-width:0;color:var(--mut);white-space:nowrap;',
    ' overflow:hidden;text-overflow:ellipsis;font-family:"IBM Plex Mono",monospace;font-size:12px}',
    '#puStickyVerdict{flex:none;font-weight:900;font-size:12px;letter-spacing:.6px;',
    ' border-radius:999px;padding:5px 11px;border:1px solid var(--line)}',
    '#puStickyVerdict.paper{color:var(--up);border-color:rgba(46,230,168,.65);background:rgba(46,230,168,.12)}',
    '#puStickyVerdict.notrade{color:var(--warn);border-color:rgba(246,196,83,.65);background:rgba(246,196,83,.10)}',
    '#puStickyVerdict.delayed{color:#d8b4fe}',
    /* big-number glance */
    '#puGlance{border:1px solid rgba(167,139,250,.5);border-radius:16px;',
    ' padding:12px 14px;margin:10px 0;background:linear-gradient(160deg,rgba(76,29,149,.45),rgba(13,6,32,.65));',
    ' display:flex;gap:14px;align-items:center;min-width:0}',
    '#puGlanceArrow{font-size:44px;line-height:1;flex:none;transition:transform .45s ease}',
    '#puGlanceArrow.up{color:var(--up)}#puGlanceArrow.down{color:var(--down)}',
    '#puGlanceArrow.flip{transform:rotateX(180deg)}',
    '#puGlanceMain{flex:1;min-width:0}',
    '#puGlancePct{font-family:"Chakra Petch",Archivo,sans-serif;font-weight:800;',
    ' font-size:clamp(52px,16vw,76px);line-height:1;letter-spacing:1px}',
    '#puGlancePct.up{color:var(--up)}#puGlancePct.down{color:var(--down)}',
    '#puGlancePct.delayed{color:#d8b4fe;font-size:clamp(26px,8vw,36px)}',
    '#puGlanceSub{color:var(--mut);font-size:13px;line-height:1.5;overflow-wrap:anywhere}',
    '#puGlanceSub b{color:var(--txt)}',
    '.puShareBtn{flex:none;align-self:flex-start}',
    /* ticker strip */
    '#puTicker{display:flex;gap:6px;overflow-x:auto;padding:2px 0 6px;margin:4px 0;',
    ' -webkit-overflow-scrolling:touch;scrollbar-width:none}',
    '#puTicker::-webkit-scrollbar{display:none}',
    '.puTick{flex:none;border:1px solid var(--line);border-radius:999px;padding:6px 12px;',
    ' font-size:12px;font-weight:800;color:var(--mut);background:rgba(0,0,0,.3);white-space:nowrap}',
    '.puTick b{color:var(--txt);font-family:"IBM Plex Mono",monospace}',
    '.puTick .puUnavail{color:var(--warn)}',
    /* skeleton shimmer */
    '.puSkel{border-radius:10px;min-height:18px;margin:6px 0;',
    ' background:linear-gradient(100deg,rgba(124,58,237,.22) 40%,rgba(216,180,254,.45) 50%,rgba(124,58,237,.22) 60%);',
    ' background-size:220% 100%;animation:puShimmer 1.4s linear infinite}',
    '@keyframes puShimmer{from{background-position:180% 0}to{background-position:-60% 0}}',
    /* bottom thumb nav */
    '#puThumbNav{position:fixed;left:0;right:0;bottom:0;z-index:9200;',
    ' display:flex;background:rgba(10,4,26,.96);backdrop-filter:blur(16px);',
    ' border-top:1px solid rgba(167,139,250,.45);',
    ' padding:6px 6px calc(6px + env(safe-area-inset-bottom))}',
    '#puThumbNav button{flex:1;min-width:0;min-height:52px;border:none;background:none;',
    ' color:var(--mut);font-family:inherit;font-weight:800;font-size:12px;cursor:pointer;',
    ' border-radius:14px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:4px 2px}',
    '#puThumbNav button .puNavIco{font-size:19px;line-height:1}',
    '#puThumbNav button.on{color:#fff;background:rgba(124,58,237,.45);',
    ' box-shadow:inset 0 0 0 1px rgba(167,139,250,.7)}',
    '#puThumbNav button:focus-visible{outline:3px solid #d8b4fe;outline-offset:-3px}',
    /* tap-to-explain */
    '.puExplainBtn{display:inline-flex;align-items:center;justify-content:center;',
    ' width:22px;height:22px;min-width:22px;border-radius:50%;margin-left:6px;',
    ' border:1px solid rgba(167,139,250,.65);background:rgba(124,58,237,.25);',
    ' color:#d8b4fe;font-size:12px;font-weight:900;cursor:pointer;vertical-align:middle;padding:0}',
    '.puSheetOverlay{position:fixed;inset:0;z-index:9996;display:flex;align-items:flex-end;',
    ' justify-content:center;background:rgba(4,2,10,.72);backdrop-filter:blur(6px)}',
    '.puSheetOverlay[hidden]{display:none!important}',
    '.puSheet{width:min(520px,100%);max-height:86vh;max-height:86dvh;overflow:auto;',
    ' border-radius:24px 24px 0 0;border:1px solid rgba(167,139,250,.45);border-bottom:none;',
    ' background:linear-gradient(165deg,rgba(45,20,90,.97),rgba(13,6,32,.98));',
    ' padding:16px 18px calc(20px + env(safe-area-inset-bottom));color:var(--txt)}',
    '.puSheet h2{margin:0 0 8px}.puSheet p{line-height:1.65;font-size:15px}',
    '.puSheet img{width:100%;border-radius:16px;border:1px solid var(--line);display:block}',
    /* equity sparkline + crosshair readout */
    '#puEquity{margin:10px 0}#puEquity canvas{height:72px}',
    '#puCrossRead{font-size:12.5px;color:var(--mut);margin:6px 0 2px;min-height:18px;',
    ' font-family:"IBM Plex Mono",monospace;overflow-wrap:anywhere}',
    '.gcWrap{position:relative}',
    '#puCross{position:absolute;border:none;',
    ' background:transparent;pointer-events:none;border-radius:14px}',
    '#gcPrice{touch-action:pan-y}',
    /* colorblind shapes: pattern + shape, never color alone */
    'body.pu-shapes .probbar .dn,body.pu-shapes .mlSplit .dn,',
    'body.pu-shapes #spSellBar,body.pu-shapes .mlTapeBar .sell,',
    'body.pu-shapes #gcTapeSell{background:repeating-linear-gradient(45deg,var(--down) 0 6px,rgba(255,125,143,.45) 6px 12px)}',
    'body.pu-shapes .probbar .up,body.pu-shapes .mlSplit .up,',
    'body.pu-shapes #spBuyBar,body.pu-shapes .mlTapeBar .buy,',
    'body.pu-shapes #gcTapeBuy{background:repeating-linear-gradient(-45deg,var(--up) 0 6px,rgba(46,230,168,.5) 6px 12px)}',
    'body.pu-shapes .wlBadge.win::before{content:"✓ "}',
    'body.pu-shapes .wlBadge.loss::before{content:"✕ "}',
    'body.pu-shapes .wlBadge.pend::before{content:"◆ "}',
    /* text size (settings, persisted) */
    'body.pu-text-lg .small,body.pu-text-lg .sub,body.pu-text-lg .row{font-size:15.5px}',
    'body.pu-text-lg .tile .lab{font-size:12px}',
    'body.pu-text-xl .small,body.pu-text-xl .sub,body.pu-text-xl .row{font-size:18px;line-height:1.7}',
    'body.pu-text-xl .tile .lab{font-size:13px}',
    'body.pu-text-xl .tile .val{font-size:27px}',
    'body.pu-text-xl #puSticky{font-size:15px}',
    '.puSetRow{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0}',
    '.puSetRow button{flex:1;min-height:48px;border-radius:999px;border:1px solid var(--line);',
    ' background:rgba(0,0,0,.3);color:var(--mut);font-weight:800;font-size:14px;font-family:inherit;cursor:pointer;padding:10px 6px}',
    '.puSetRow button.on{background:var(--acc);color:#fff}',
    '#puRingCap{font-size:11px;color:var(--mut);margin-top:2px}',
    '@media (prefers-reduced-motion: reduce){',
    ' .puSkel{animation:none}#puGlanceArrow{transition:none}',
    ' .ballRing .arc{transition:none}}'
  ].join('\n');
  var style = document.createElement('style');
  style.id = 'puStyle';
  style.textContent = css;
  document.head.appendChild(style);

  /* ================= state ============================================= */
  var lastCall = null;      // prophet:call detail (Pro only)
  var shownPct = null;      // animated glance number
  var shownSide = null;
  var animId = null;
  var spotSamples = [];     // crosshair series, device-sampled while open
  var equity = null;        // {points, n, source} public record derived

  /* ================= DOM build ========================================= */
  function el(tag, id, cls, html) {
    var e = document.createElement(tag);
    if (id) e.id = id;
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  // Sticky decision bar — right after the header, always in reach.
  var sticky = el('div', 'puSticky', null,
    '<span id="puStickySide" class="delayed">◆ …</span>' +
    '<span id="puStickyMeta">loading…</span>' +
    '<span id="puStickyVerdict" class="delayed">PAPER ONLY</span>');
  sticky.setAttribute('role', 'status');
  sticky.setAttribute('aria-label', 'Decision summary');
  var header = document.querySelector('header');
  if (header && header.parentNode) {
    header.parentNode.insertBefore(sticky, header.nextSibling);
  } else document.body.insertBefore(sticky, document.body.firstChild);

  // Ticker strip under the sticky bar.
  var ticker = el('div', 'puTicker', null, '');
  ticker.setAttribute('aria-label', 'Market ticker, context only');
  sticky.parentNode.insertBefore(ticker, sticky.nextSibling);

  // Big-number glance at the top of the Quick card.
  var glance = el('div', 'puGlance', null,
    '<div id="puGlanceArrow" aria-hidden="true">◆</div>' +
    '<div id="puGlanceMain"><div id="puGlancePct" class="delayed">…</div>' +
    '<div id="puGlanceSub"><div class="puSkel" style="width:72%"></div>' +
    '<div class="puSkel" style="width:48%"></div></div></div>' +
    '<button type="button" class="act puShareBtn" id="puShareBtn">Share card</button>');
  var quick = $('quickCard');
  if (quick) quick.insertBefore(glance, quick.firstChild);

  // $5 equity sparkline under the $5 book row (public, both tiers).
  var equityBox = el('div', 'puEquity', null,
    '<h3>$5 book equity — recent graded calls <span class="tag">public record</span></h3>' +
    '<div class="puSkel" id="puEquitySkel" style="width:100%;height:72px"></div>' +
    '<canvas id="puEquityCanvas" width="700" height="144" style="display:none" ' +
    'aria-label="$5 paper book equity sparkline from recent graded calls"></canvas>' +
    '<div class="small mut" id="puEquityCap">Loading the public record…</div>');
  var topBook = $('topBook5');
  var bookRow = topBook ? topBook.closest('.row') : null;
  if (bookRow && bookRow.parentNode) {
    bookRow.parentNode.insertBefore(equityBox, bookRow.nextSibling);
  } else if (quick) quick.appendChild(equityBox);

  // Ring caption: elapsed % + close time (viewer-local, 12-hour).
  var ringLeft = $('ringLeft');
  var ringCap = el('div', 'puRingCap', null, '');
  if (ringLeft && ringLeft.parentNode) {
    ringLeft.parentNode.insertBefore(ringCap, ringLeft.nextSibling);
  }

  /* ================= bottom thumb nav + swipe ========================== */
  var TABS = [
    ['call', '⚡', 'Call'], ['chart', '📈', 'Chart'], ['learn', '🎓', 'Learn'],
    ['record', '✦', 'Record'], ['more', '▦', 'More']
  ];
  var thumb = el('nav', 'puThumbNav', null, '');
  thumb.setAttribute('aria-label', 'Primary');
  TABS.forEach(function (t) {
    var b = el('button', null, null,
      '<span class="puNavIco" aria-hidden="true">' + t[1] + '</span>' + t[2]);
    b.type = 'button';
    b.dataset.puNav = t[0];
    b.setAttribute('aria-label', t[2]);
    // Route through the existing Menu-sheet buttons so every current
    // handler (mode switching, Learn open/close, section jumps) runs.
    b.addEventListener('click', function () { goTab(t[0]); });
    thumb.appendChild(b);
  });
  document.body.appendChild(thumb);

  function activeTab() {
    var on = document.querySelector('#gfBottomNav button.on');
    return on ? on.dataset.gfnav : 'call';
  }
  function goTab(name) {
    var target = document.querySelector(
      '#gfBottomNav button[data-gfnav="' + name + '"]');
    if (target) target.click();
    paintThumb();
  }
  function paintThumb() {
    var cur = activeTab();
    thumb.querySelectorAll('button').forEach(function (b) {
      var on = b.dataset.puNav === cur;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
  }
  // Keep thumb state honest when navigation happens elsewhere.
  var menuNav = $('gfBottomNav');
  if (menuNav && window.MutationObserver) {
    new MutationObserver(paintThumb).observe(menuNav, {
      attributes: true, subtree: true, attributeFilter: ['class']
    });
  }
  paintThumb();

  // Swipe left/right cycles tabs. Ignores canvases (crosshair), sheets,
  // paywall, inputs, and mostly-vertical scrolls.
  var touch0 = null;
  document.addEventListener('touchstart', function (e) {
    if (e.touches.length !== 1) { touch0 = null; return; }
    var t = e.touches[0];
    touch0 = { x: t.clientX, y: t.clientY, at: Date.now(), target: e.target };
  }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (!touch0 || !e.changedTouches.length) return;
    var t = e.changedTouches[0];
    var dx = t.clientX - touch0.x, dy = t.clientY - touch0.y;
    var el0 = touch0.target, startedAt = touch0.at;
    touch0 = null;
    if (Date.now() - startedAt > 700) return;
    if (Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
    if (document.body.classList.contains('prophet-sheet-open')) return;
    if ($('prophet-paywall')) return;
    if (el0 && el0.closest && el0.closest(
      'canvas,input,textarea,select,#puThumbNav,#puTicker,.prophetSheet,.puSheet')) return;
    var order = TABS.map(function (x) { return x[0]; });
    var i = order.indexOf(activeTab());
    var next = i + (dx < 0 ? 1 : -1);
    if (next < 0 || next >= order.length) return;
    goTab(order[next]);
  }, { passive: true });

  /* ================= explain sheet ===================================== */
  var EXPLAIN = {
    verdict: ['PAPER TRADE vs NO TRADE',
      'Direction and price are different questions. PAPER TRADE shows only when all three paper parameters pass: EV at the ask above 0¢, confidence at least 55% with positive EV, and the ask no more than 5¢ above the max worth paying. Otherwise NO TRADE — even when the direction lean is strong. Paper only: nothing is ever placed.'],
    max: ['Max worth paying',
      'The highest price (in cents) the frozen model says this side is worth after fees and a safety margin. Paying above it means overpaying for the probability, however good the direction looks. It is never lowered to force a trade.'],
    ev: ['EV at ask',
      'Expected value per contract at the current ask, after the market taker fee. Positive means the price is below what the model thinks the side is worth; negative means the market is charging more than the probability justifies.'],
    flip: ['Flip risk',
      'The minority probability — how likely the other side is. 40% flip risk on an UP lean means DOWN still happens about 4 times in 10. Near 50% is a coin flip, and the app says so.'],
    grade: ['Grade A–D',
      'Evidence quality, not confidence: how strong and clean the inputs behind this call are (feed freshness, agreement, sample depth). A high-confidence call can still carry a low grade when the evidence is thin.'],
    book: ['$5 book (paper)',
      'What a flat $5 paper stake on every graded call would have done, wins and losses included. It is a separate scoreboard from directional accuracy and from the disciplined book — the three are never blended. Paper only.'],
    target: ['Target',
      'The exact official window strike BTC must finish above (UP) or below (DOWN) at settlement. Spot shown in the app is a BRTI approximation for display; official settlement is what grades the call.'],
    record: ['Server settlement record',
      'The canonical lifetime ledger: every graded window, right and wrong, settled on official results. It is always public, never paywalled, and history is never rewritten.']
  };
  var sheetOverlay = el('div', null, 'puSheetOverlay',
    '<div class="puSheet" role="dialog" aria-modal="true" aria-label="Explanation">' +
    '<div class="prophetSheetHead"><h2 id="puSheetTitle"></h2>' +
    '<button type="button" class="prophetSheetClose" id="puSheetClose" aria-label="Close">✕</button></div>' +
    '<div id="puSheetBody"></div></div>');
  sheetOverlay.hidden = true;
  document.body.appendChild(sheetOverlay);
  function openSheet(title, bodyHtml) {
    $('puSheetTitle').textContent = title;
    $('puSheetBody').innerHTML = bodyHtml;
    sheetOverlay.hidden = false;
    var c = $('puSheetClose'); if (c) c.focus();
  }
  function closeSheet() { sheetOverlay.hidden = true; }
  sheetOverlay.addEventListener('click', function (e) {
    if (e.target === sheetOverlay || e.target.id === 'puSheetClose') closeSheet();
  });
  document.addEventListener('keydown', function (e) {
    if (!sheetOverlay.hidden && (e.key === 'Escape' || e.key === 'Esc')) closeSheet();
  });
  function explainBtn(key) {
    var b = el('button', null, 'puExplainBtn', '?');
    b.type = 'button';
    b.setAttribute('aria-label', 'Explain: ' + EXPLAIN[key][0]);
    b.addEventListener('click', function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      openSheet(EXPLAIN[key][0], '<p>' + esc(EXPLAIN[key][1]) + '</p>' +
        '<p class="mut small">Display-only explanation · frozen v1.4.1 · paper only · no guaranteed calls.</p>');
    });
    return b;
  }
  function addExplain(anchorId, key, where) {
    var a = $(anchorId);
    if (!a || a.dataset.puExplain) return;
    a.dataset.puExplain = '1';
    if (where === 'after' && a.parentNode) {
      a.parentNode.insertBefore(explainBtn(key), a.nextSibling);
    } else a.appendChild(explainBtn(key));
  }
  addExplain('spDecision', 'verdict', 'after');
  addExplain('spGrade', 'grade', 'after');
  // Tile labels / headings without ids: match by their label text.
  document.querySelectorAll('.tile .lab, h3').forEach(function (lab) {
    var t = (lab.textContent || '').trim().toUpperCase();
    if (t === 'MAX WORTH PAYING' && !lab.dataset.puExplain) {
      lab.dataset.puExplain = '1'; lab.appendChild(explainBtn('max'));
    } else if (t === 'EV AT ASK' && !lab.dataset.puExplain) {
      lab.dataset.puExplain = '1'; lab.appendChild(explainBtn('ev'));
    } else if (/^FLIP RISK/.test(t) && !lab.dataset.puExplain) {
      lab.dataset.puExplain = '1'; lab.appendChild(explainBtn('flip'));
    }
  });

  /* ================= settings: shapes + text size ====================== */
  var SHAPE_KEY = 'prophet.uiShapes', TEXT_KEY = 'prophet.uiTextSize';
  function applyPrefs() {
    var shapes = true, size = 'md';
    try {
      shapes = localStorage.getItem(SHAPE_KEY) !== '0';
      size = localStorage.getItem(TEXT_KEY) || 'md';
    } catch (e) {}
    document.body.classList.toggle('pu-shapes', shapes);
    document.body.classList.toggle('pu-text-lg', size === 'lg');
    document.body.classList.toggle('pu-text-xl', size === 'xl');
    return { shapes: shapes, size: size };
  }
  (function buildSettings() {
    var sheet = $('prophetSettingsSheet');
    if (!sheet || $('puSettings')) return;
    var sec = el('div', 'puSettings', 'prophetSettingsSec',
      '<h3>Accessibility</h3>' +
      '<div class="small mut">Shapes + patterns, so UP/DOWN never relies on color alone.</div>' +
      '<div class="puSetRow"><button type="button" id="puShapeOn">▲▼ Shapes ON</button>' +
      '<button type="button" id="puShapeOff">Shapes OFF</button></div>' +
      '<div class="small mut">Text size</div>' +
      '<div class="puSetRow"><button type="button" data-pu-text="md">Standard</button>' +
      '<button type="button" data-pu-text="lg">Large</button>' +
      '<button type="button" data-pu-text="xl">Extra large</button></div>');
    sheet.appendChild(sec);
    function paint() {
      var p = applyPrefs();
      $('puShapeOn').classList.toggle('on', p.shapes);
      $('puShapeOff').classList.toggle('on', !p.shapes);
      sec.querySelectorAll('[data-pu-text]').forEach(function (b) {
        b.classList.toggle('on', b.dataset.puText === p.size);
      });
    }
    $('puShapeOn').addEventListener('click', function () {
      try { localStorage.setItem(SHAPE_KEY, '1'); } catch (e) {} paint();
    });
    $('puShapeOff').addEventListener('click', function () {
      try { localStorage.setItem(SHAPE_KEY, '0'); } catch (e) {} paint();
    });
    sec.querySelectorAll('[data-pu-text]').forEach(function (b) {
      b.addEventListener('click', function () {
        try { localStorage.setItem(TEXT_KEY, b.dataset.puText); } catch (e) {}
        paint();
      });
    });
    paint();
  })();
  applyPrefs();

  /* ================= $5 equity sparkline (public record) =============== */
  // Derived display only: flat $5 at each recent call's entry price.
  // Win pays $5 x (100-entry)/entry, loss is -$5. Fees are NOT in this
  // derivation, so the official $5 book total in the record governs.
  function equityPoints(recentCalls) {
    var pts = [0], cum = 0, n = 0;
    (recentCalls || []).forEach(function (c) {
      var entry = Number(c && c.entry_cents);
      var result = String((c && c.result) || '').toUpperCase();
      if (!(entry > 0 && entry < 100)) return;
      if (result !== 'WIN' && result !== 'LOSS') return;
      cum += result === 'WIN' ? 5 * (100 - entry) / entry : -5;
      pts.push(Math.round(cum * 100) / 100);
      n++;
    });
    return { points: pts, n: n };
  }
  function drawEquity() {
    var cv = $('puEquityCanvas'), cap = $('puEquityCap'), skel = $('puEquitySkel');
    if (!cv || !cap) return;
    if (!equity || equity.n < 2) {
      if (skel) skel.style.display = 'none';
      cv.style.display = 'none';
      cap.textContent = 'Equity sparkline unavailable — the public record ' +
        'feed did not return enough graded calls. Nothing is guessed; ' +
        'the $5 book total above still governs.';
      return;
    }
    if (skel) skel.style.display = 'none';
    cv.style.display = '';
    var c = cv.getContext('2d'), W = cv.width, H = cv.height;
    var pts = equity.points;
    var min = Math.min.apply(null, pts.concat([0]));
    var max = Math.max.apply(null, pts.concat([0]));
    if (max - min < 1) { max += 0.5; min -= 0.5; }
    var xFor = function (i) { return 12 + i / (pts.length - 1) * (W - 24); };
    var yFor = function (v) { return 12 + (max - v) / (max - min) * (H - 24); };
    c.clearRect(0, 0, W, H);
    c.strokeStyle = 'rgba(216,180,254,.4)'; c.setLineDash([6, 6]);
    c.beginPath(); c.moveTo(0, yFor(0)); c.lineTo(W, yFor(0)); c.stroke();
    c.setLineDash([]);
    var end = pts[pts.length - 1];
    c.strokeStyle = end >= 0 ? '#2ee6a8' : '#ff7d8f';
    c.lineWidth = 3.5; c.beginPath();
    pts.forEach(function (v, i) {
      if (i) c.lineTo(xFor(i), yFor(v)); else c.moveTo(xFor(i), yFor(v));
    });
    c.stroke();
    c.fillStyle = c.strokeStyle;
    c.beginPath(); c.arc(xFor(pts.length - 1), yFor(end), 6, 0, 7); c.fill();
    c.font = 'bold 24px sans-serif';
    c.fillText((end >= 0 ? '▲ +$' : '▼ −$') + Math.abs(end).toFixed(2),
      Math.max(12, W - 190), Math.max(28, yFor(end) - 14));
    cap.textContent = 'Last ' + equity.n + ' graded calls from the ' +
      equity.source + ', flat $5 at entry price, derived for display ' +
      '(fees not included) — the official $5 book total above governs. ' +
      'Paper only.';
  }
  function loadEquity() {
    var recordUrl = window.PROPHET_RECORD_URL ||
      'https://prophet-record.marquezmcd1.workers.dev/record';
    function use(data, source) {
      var rc = data && data.record && data.record.recent_calls;
      var eq = equityPoints(rc);
      if (eq.n >= 2) { equity = { points: eq.points, n: eq.n, source: source }; }
      drawEquity();
    }
    fetch(recordUrl + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (d) { use(d, 'server settlement record feed'); })
      .catch(function () {
        fetch('snapshot.json', { cache: 'no-store' })
          .then(function (r) { if (!r.ok) throw 0; return r.json(); })
          .then(function (d) { use(d, 'archive snapshot (secondary)'); })
          .catch(function () { equity = null; drawEquity(); });
      });
  }

  /* ================= chart crosshair (Pro, sampled while open) ========= */
  var cross = null, crossRead = null;
  (function buildCrosshair() {
    var price = $('gcPrice');
    if (!price || !price.parentNode) return;
    var wrap = price.parentNode;
    if (getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative';
    cross = el('canvas', 'puCross', null, '');
    cross.width = 700; cross.height = 440;
    wrap.appendChild(cross);
    // Overlay must sit exactly on the price canvas (the wrap also holds
    // the RSI/MACD panels below it).
    function placeCross() {
      cross.style.top = price.offsetTop + 'px';
      cross.style.left = price.offsetLeft + 'px';
      cross.style.width = price.offsetWidth + 'px';
      cross.style.height = price.offsetHeight + 'px';
    }
    placeCross();
    window.addEventListener('resize', placeCross);
    setInterval(placeCross, 2000);
    crossRead = el('div', 'puCrossRead', null,
      'Drag on the price chart for a crosshair read (sampled while open).');
    // Readout lives outside the blurred panels so the free-tier lock
    // label stays readable; live values only ever render for Pro.
    var gcWrap = $('gcWrap');
    if (gcWrap && gcWrap.parentNode) {
      gcWrap.parentNode.insertBefore(crossRead, gcWrap.nextSibling);
    } else wrap.appendChild(crossRead);
    function handle(ev) {
      if (!isPro()) return;
      var rect = price.getBoundingClientRect();
      var clientX = ev.touches ? ev.touches[0].clientX : ev.clientX;
      var clientY = ev.touches ? ev.touches[0].clientY : ev.clientY;
      var fx = (clientX - rect.left) / rect.width;
      var fy = (clientY - rect.top) / rect.height;
      if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return;
      drawCross(fx, fy);
    }
    price.addEventListener('pointermove', handle);
    price.addEventListener('pointerdown', handle);
    price.addEventListener('touchmove', handle, { passive: true });
    price.addEventListener('pointerleave', clearCross);
  })();
  function clearCross() {
    if (cross) cross.getContext('2d').clearRect(0, 0, cross.width, cross.height);
  }
  function drawCross(fx, fy) {
    if (!cross || !crossRead) return;
    var c = cross.getContext('2d'), W = cross.width, H = cross.height;
    c.clearRect(0, 0, W, H);
    var x = fx * W, y = fy * H;
    c.strokeStyle = 'rgba(216,180,254,.85)'; c.lineWidth = 2;
    c.setLineDash([8, 6]);
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke();
    c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
    c.setLineDash([]);
    c.fillStyle = '#d8b4fe';
    c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill();
    if (spotSamples.length < 2) {
      crossRead.textContent = 'Crosshair: collecting spot samples while ' +
        'open — no read yet, nothing backfilled.';
      return;
    }
    var t0 = spotSamples[0].t, t1 = spotSamples[spotSamples.length - 1].t;
    var want = t0 + fx * Math.max(1, t1 - t0);
    var best = spotSamples[0];
    spotSamples.forEach(function (s) {
      if (Math.abs(s.t - want) < Math.abs(best.t - want)) best = s;
    });
    var target = text('stripTarget') || text('gcTarget');
    crossRead.textContent = 'Crosshair · ' + local12(best.t) + ' your time · ' +
      'BTC spot (est.) $' + best.spot.toLocaleString(undefined, {
        minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
      (target && target !== '—' ? ' · target ' + target : '') +
      ' · sampled while open, BRTI approx, never grading';
  }

  /* ================= ticker (existing feeds, unavailable labeled) ====== */
  function factorDetail(id) {
    try {
      if (!window.ProphetDataIntel) return null;
      var f = window.ProphetDataIntel.factors()[id];
      if (!f || f.state === 'unavailable' || !f.detail) return null;
      return f.detail;
    } catch (e) { return null; }
  }
  function renderTicker() {
    if (!ticker) return;
    var items = [];
    if (!isPro()) {
      // Existing gating: live market context is Pro. Label, never leak.
      ['BTC', 'ETH', 'Funding', 'Fear & Greed'].forEach(function (name) {
        items.push('<span class="puTick">' + name +
          ' <span class="puUnavail">🔒 Pro live</span></span>');
      });
      ticker.innerHTML = items.join('');
      return;
    }
    var btc = text('stripSpot') || text('gcSpot');
    items.push('<span class="puTick">BTC <b>' +
      (btc && btc !== '—' ? esc(btc) : '<span class="puUnavail">unavailable</span>') +
      '</b></span>');
    var eth = factorDetail('eth');
    var ethM = eth && eth.match(/ETH ([+-]?[\d.]+%)/);
    items.push('<span class="puTick">ETH 1h <b>' +
      (ethM ? esc(ethM[1]) : '<span class="puUnavail">unavailable</span>') +
      '</b></span>');
    var fund = factorDetail('funding');
    var fundM = fund && fund.match(/funding ([+-]?[\d.]+)%/);
    items.push('<span class="puTick">Funding/8h <b>' +
      (fundM ? esc(fundM[1]) + '%' : '<span class="puUnavail">unavailable</span>') +
      '</b></span>');
    var fg = factorDetail('fearGreed');
    var fgM = fg && fg.match(/Fear & Greed (\d+) \(([^)]+)\)/);
    items.push('<span class="puTick">Fear &amp; Greed <b>' +
      (fgM ? esc(fgM[1]) + ' · ' + esc(fgM[2])
           : '<span class="puUnavail">unavailable</span>') +
      '</b></span>');
    items.push('<span class="puTick">context only · zero weight</span>');
    ticker.innerHTML = items.join('');
  }

  /* ================= sticky + glance render ============================ */
  function animatePct(to) {
    var pctEl = $('puGlancePct');
    if (!pctEl) return;
    if (reduced || shownPct == null || Math.abs(to - shownPct) < 0.05) {
      shownPct = to;
      pctEl.textContent = to.toFixed(1) + '%';
      return;
    }
    var from = shownPct, start = performance.now();
    if (animId) cancelAnimationFrame(animId);
    function step(now) {
      var k = Math.min(1, (now - start) / 550);
      var v = from + (to - from) * (1 - Math.pow(1 - k, 3));
      pctEl.textContent = v.toFixed(1) + '%';
      if (k < 1) animId = requestAnimationFrame(step);
      else { shownPct = to; pctEl.textContent = to.toFixed(1) + '%'; }
    }
    animId = requestAnimationFrame(step);
  }
  function renderDecision() {
    var sideEl = $('puStickySide'), meta = $('puStickyMeta'),
        verdict = $('puStickyVerdict');
    var pctEl = $('puGlancePct'), sub = $('puGlanceSub'),
        arrow = $('puGlanceArrow');
    if (!sideEl || !pctEl) return;
    if (!isPro()) {
      // Free: delayed previous window + public record only, labeled.
      lastCall = null; shownPct = null; shownSide = null;
      spotSamples = []; clearCross();
      if (crossRead) crossRead.textContent =
        '🔒 Live chart crosshair is Prophet Pro.';
      var prev = text('delayedPrev').replace(/^Previous window:\s*/, '');
      var record = text('spRecordStrip');
      sideEl.className = 'delayed';
      sideEl.textContent = '◆ DELAYED · FREE';
      meta.textContent = prev && !/loading/i.test(prev)
        ? 'previous: ' + prev : 'previous graded window loading…';
      verdict.className = 'delayed';
      verdict.textContent = 'HISTORY, NOT LIVE';
      arrow.textContent = '◆'; arrow.className = '';
      pctEl.className = 'delayed';
      pctEl.textContent = 'Delayed call';
      sub.innerHTML = '<b>' + esc(prev || 'Previous graded window loading…') +
        '</b><br>Record: ' + esc(record || 'loading…') +
        '<br>Live call is Prophet Pro ($25/mo, 7-day free trial). ' +
        'Record is always public. Paper only.';
      return;
    }
    var d = lastCall;
    if (!d || !d.direction) {
      sideEl.className = 'delayed';
      sideEl.textContent = '◆ WAITING';
      meta.textContent = 'waiting for the live feed — no call yet';
      verdict.className = 'delayed';
      verdict.textContent = 'PAPER ONLY';
      return; // glance keeps its skeleton shimmer until a real call lands
    }
    var side = d.direction === 'UP' ? 'UP' : 'DOWN';
    var pct = side === 'UP' ? d.probUp : d.probDown;
    if (pct == null) pct = num(text('spBallPct'));
    var paper = /^PAPER/.test(d.recommendation || '');
    var cost = text('spCost'); // "Costs 62.0¢ · worth paying 58.0¢"
    var askM = cost.match(/Costs ([\d.]+¢)/);
    var maxM = cost.match(/worth paying ([\d.]+¢|—)/);
    var shape = side === 'UP' ? '▲' : '▼';
    sideEl.className = side.toLowerCase();
    sideEl.textContent = shape + ' ' + side + ' ' +
      (pct == null ? '—' : pct.toFixed(1) + '%');
    meta.textContent = 'ask ' + (askM ? askM[1] : '—') + ' · max ' +
      (maxM ? maxM[1] : '—') + ' · flip ' +
      (d.flipRiskPct == null ? '—' : Number(d.flipRiskPct).toFixed(1) + '%') +
      (d.stale ? ' · STALE' : '');
    verdict.className = paper ? 'paper' : 'notrade';
    verdict.textContent = paper ? '● PAPER TRADE' : '◆ NO TRADE';
    // Glance
    if (shownSide && shownSide !== side && !reduced) {
      arrow.classList.add('flip');
      setTimeout(function () { arrow.classList.remove('flip'); }, 480);
      var ballArrow = $('spBallArrow');
      if (ballArrow) {
        ballArrow.style.transition = 'transform .45s ease';
        ballArrow.style.transform = 'rotateX(180deg)';
        setTimeout(function () { ballArrow.style.transform = ''; }, 480);
      }
    }
    shownSide = side;
    arrow.textContent = shape;
    arrow.className = side.toLowerCase();
    pctEl.className = side.toLowerCase();
    if (pct != null) animatePct(pct);
    var target = d.target != null
      ? '$' + Number(d.target).toLocaleString(undefined, {
          minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : (text('stripTarget') || '—');
    var closeAt = Math.ceil(Date.now() / 900000) * 900000;
    sub.innerHTML = '<b>' + shape + ' ' + side + '</b> · ' +
      (paper ? '● PAPER TRADE (paper only)' : '◆ NO TRADE') +
      ' · grade ' + esc(d.grade || '—') +
      '<br>Target <b>' + esc(target) + '</b> · closes <b>' +
      local12(closeAt) + '</b> your time' +
      '<br>Ask ' + (askM ? askM[1] : '—') + ' · max worth paying ' +
      (maxM ? maxM[1] : '—') + ' · flip risk ' +
      (d.flipRiskPct == null ? '—' : Number(d.flipRiskPct).toFixed(1) + '%') +
      (d.stale ? '<br><b>STALE feed — do not act on this.</b>' : '');
  }

  /* ================= share card (canvas, per tier) ===================== */
  function shareLines() {
    var record = text('spRecordStrip') || 'record loading…';
    var book = text('topBook5') || '';
    if (!isPro() || !lastCall || !lastCall.direction) {
      var prev = text('delayedPrev').replace(/^Previous window:\s*/, '');
      return {
        kicker: 'DELAYED CALL · FREE TIER · HISTORY, NOT LIVE',
        big: 'Previous window',
        lines: [prev || 'Previous graded window unavailable right now.',
          'Record: ' + record, book ? '$5 book: ' + book : '']
      };
    }
    var d = lastCall;
    var side = d.direction === 'UP' ? 'UP' : 'DOWN';
    var pct = side === 'UP' ? d.probUp : d.probDown;
    var paper = /^PAPER/.test(d.recommendation || '');
    var closeAt = Math.ceil(Date.now() / 900000) * 900000;
    return {
      kicker: 'LIVE CALL · PROPHET PRO',
      big: (side === 'UP' ? '▲ ' : '▼ ') + side + ' ' +
        (pct == null ? '—' : pct.toFixed(1) + '%'),
      lines: [
        paper ? '● PAPER TRADE (paper only)' : '◆ NO TRADE',
        'Target $' + Number(d.target).toLocaleString(undefined, {
          minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
          ' · closes ' + local12(closeAt) + ' local',
        'Flip risk ' + Number(d.flipRiskPct).toFixed(1) + '% · grade ' +
          (d.grade || '—'),
        'Record: ' + record,
        book ? '$5 book: ' + book : ''
      ]
    };
  }
  function drawShareCard(done) {
    var S = 1080;
    var cv = document.createElement('canvas');
    cv.width = S; cv.height = S;
    var c = cv.getContext('2d');
    var grad = c.createRadialGradient(S * 0.8, 0, 80, S * 0.5, S * 0.5, S);
    grad.addColorStop(0, '#3b1470'); grad.addColorStop(0.55, '#170736');
    grad.addColorStop(1, '#050208');
    c.fillStyle = grad; c.fillRect(0, 0, S, S);
    c.strokeStyle = 'rgba(167,139,250,.65)'; c.lineWidth = 4;
    c.strokeRect(36, 36, S - 72, S - 72);
    function finish() {
      var info = shareLines();
      c.textAlign = 'center';
      c.fillStyle = '#f3e9d2';
      c.font = '600 64px Georgia, serif';
      c.fillText('THE PROPHET', S / 2, 430);
      c.font = '700 30px sans-serif'; c.fillStyle = '#d8b4fe';
      c.fillText(info.kicker, S / 2, 482);
      c.font = '800 104px sans-serif'; c.fillStyle = '#f3efff';
      c.fillText(info.big, S / 2, 612, S - 140);
      c.font = '400 38px sans-serif'; c.fillStyle = '#e9d5ff';
      var y = 692;
      info.lines.filter(Boolean).forEach(function (line) {
        c.fillText(line, S / 2, y, S - 140); y += 54;
      });
      c.font = 'italic 32px Georgia, serif'; c.fillStyle = '#e9dcc0';
      c.fillText('Earning the name — one graded call at a time.', S / 2, S - 128);
      c.font = '700 28px sans-serif'; c.fillStyle = '#fde68a';
      c.fillText('PAPER ONLY · NO GUARANTEED CALLS · v1.4.1 FROZEN', S / 2, S - 82);
      c.font = '400 26px sans-serif'; c.fillStyle = '#bdb0dc';
      c.fillText(new Date().toLocaleDateString([], {
        month: 'short', day: 'numeric', year: 'numeric' }) +
        ' · ' + local12(Date.now()) + ' local', S / 2, S - 44);
      done(cv);
    }
    var img = new Image();
    img.onload = function () {
      c.save();
      c.beginPath(); c.arc(S / 2, 228, 138, 0, 7); c.clip();
      c.drawImage(img, S / 2 - 138, 90, 276, 276);
      c.restore();
      c.strokeStyle = 'rgba(216,180,254,.8)'; c.lineWidth = 3;
      c.beginPath(); c.arc(S / 2, 228, 138, 0, 7); c.stroke();
      finish();
    };
    img.onerror = finish;
    img.src = 'ball.png';
  }
  var shareBtn = $('puShareBtn');
  if (shareBtn) shareBtn.addEventListener('click', function () {
    drawShareCard(function (cv) {
      var url = cv.toDataURL('image/png');
      openSheet('Share card',
        '<img alt="Prophet share card preview" src="' + url + '">' +
        '<p class="small mut">Matches your tier: ' +
        (isPro() ? 'live call' : 'delayed call + public record') +
        '. Paper only, no guaranteed calls.</p>' +
        '<div class="puSetRow"><button type="button" id="puShareGo">Share…</button>' +
        '<button type="button" id="puShareDl">Download PNG</button></div>');
      var dl = $('puShareDl'), go = $('puShareGo');
      if (dl) dl.addEventListener('click', function () {
        var a = document.createElement('a');
        a.href = url; a.download = 'prophet-card.png'; a.click();
      });
      if (go) go.addEventListener('click', function () {
        cv.toBlob(function (blob) {
          var file = null;
          try {
            file = new File([blob], 'prophet-card.png', { type: 'image/png' });
          } catch (e) {}
          if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
            navigator.share({
              files: [file], title: 'The Prophet',
              text: 'Paper only · no guaranteed calls · record is public.'
            }).catch(function () {});
          } else if (navigator.share) {
            navigator.share({
              title: 'The Prophet',
              text: 'Paper only · no guaranteed calls · record is public.'
            }).catch(function () {});
          } else if (dl) dl.click();
        }, 'image/png');
      });
    });
  });

  /* ================= wiring ============================================ */
  document.addEventListener('prophet:call', function (e) {
    if (!isPro()) { lastCall = null; return; }
    lastCall = e.detail || null;
  });
  document.addEventListener('prophet:tier', function () {
    if (!isPro()) lastCall = null;
    renderDecision(); renderTicker(); paintThumb();
  });
  function tickRingCaption() {
    if (!ringCap) return;
    var now = new Date();
    var intoQ = (now.getUTCMinutes() % 15) * 60 + now.getUTCSeconds();
    var pct = Math.round(intoQ / 900 * 100);
    var closeAt = Math.ceil(Date.now() / 900000) * 900000;
    ringCap.textContent = pct + '% of window elapsed · closes ' +
      local12(closeAt) + ' your time';
  }
  function sampleSpot() {
    if (!isPro()) return;
    var spot = num(text('stripSpot'));
    if (spot == null || spot <= 0) return;
    var now = Date.now();
    var last = spotSamples[spotSamples.length - 1];
    if (last && now - last.t < 900 && spot === last.spot) return;
    spotSamples.push({ t: now, spot: spot });
    var cutoff = now - 15 * 60 * 1000;
    while (spotSamples.length && spotSamples[0].t < cutoff) spotSamples.shift();
    if (spotSamples.length > 900) spotSamples.shift();
  }
  function tick() {
    renderDecision();
    renderTicker();
    tickRingCaption();
    sampleSpot();
  }
  renderDecision();
  renderTicker();
  tickRingCaption();
  loadEquity();
  setInterval(function () { if (!document.hidden) tick(); }, 1000);
  setInterval(function () { if (!document.hidden) loadEquity(); }, 60000);

  window.ProphetUiUpgrades = {
    _test: { equityPoints: equityPoints, shareLines: shareLines }
  };
})();
