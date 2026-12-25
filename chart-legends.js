/* The Prophet — chart color legends (owner request 2026-12-25).
   Plain-English key under every chart/bar: what each color means.
   Condensed (Quick/More) shows the short key; Full shows the full
   explanation. Static text only — no live values, zero model weight,
   safe on free tier (explains colors, reveals no live call). */
(function () {
  'use strict';
  var style = document.createElement('style');
  style.textContent =
    '.chartLegend{display:flex;flex-wrap:wrap;gap:4px 14px;margin:4px 0 8px;' +
    'font-size:12px;line-height:1.45;color:var(--mut,#bdb0dc)}' +
    '.chartLegend .lgItem{display:inline-flex;align-items:center;gap:6px}' +
    '.chartLegend .lgSw{flex:none;width:18px;height:0;border-top:3px solid}' +
    '.chartLegend .lgSw.dash{border-top-style:dashed}' +
    '.chartLegend .lgSw.box{height:10px;border:0;border-radius:2px}' +
    '.chartLegend .lgSw.dot{width:10px;height:10px;border:0;border-radius:50%}' +
    'body[data-mode="full"] .chartLegend .lgShort{display:none}' +
    'body:not([data-mode="full"]) .chartLegend .lgFull{display:none}';
  document.head.appendChild(style);

  /* item: [color, kind, short label, full plain-English meaning] */
  var LEGENDS = {
    gcPrice: [
      ['#22d3ee', 'line', 'Cyan = BTC price', 'Cyan line = live BTC price, moving every second'],
      ['#f6c453', 'dash', 'Gold dashed = target', 'Gold dashed line = the target price to beat — finish above it and UP wins, below it DOWN wins']
    ],
    gcRsi: [
      ['#c084fc', 'line', 'Purple = RSI', 'Purple line = RSI, a 0–100 speedometer for how fast price has been moving'],
      ['rgba(255,125,143,.55)', 'box', 'Pink zone = overbought', 'Pink zone (above 70) = stretched hot — buyers may be running out of steam'],
      ['rgba(46,230,168,.55)', 'box', 'Green zone = oversold', 'Green zone (below 30) = stretched cold — sellers may be running out of steam'],
      ['rgba(216,180,254,.7)', 'dash', 'Dashed = 70 / 50 / 30', 'Dashed lines = the 70, 50 and 30 marks; 50 is the middle']
    ],
    gcMacd: [
      ['#22d3ee', 'line', 'Cyan = MACD', 'Cyan line = MACD, the momentum line — above zero means momentum leans up'],
      ['#f6c453', 'line', 'Gold = signal', 'Gold line = the signal line, a smoothed average of MACD — cyan crossing over gold means momentum is turning up'],
      ['rgba(46,230,168,.8)', 'box', 'Green bars = momentum up', 'Green bars = MACD above its signal line (momentum pushing up); taller = stronger push'],
      ['rgba(255,125,143,.8)', 'box', 'Pink bars = momentum down', 'Pink bars = MACD below its signal line (momentum pushing down); taller = stronger push']
    ],
    gfContractChart: [
      ['#2ee6a8', 'line', 'Green = Yes (UP) price', 'Green line = Yes contract price in cents — what the market charges for UP'],
      ['#ff7d8f', 'line', 'Pink = No (DOWN) price', 'Pink line = No contract price in cents — what the market charges for DOWN'],
      ['rgba(216,180,254,.7)', 'dash', 'Dashed = 50¢', 'Dashed line = 50¢, the coin-flip price']
    ],
    contractChart: [
      ['#f6f1ff', 'line', 'White = ask price', 'White line = the ask price in cents for the called side — what you would pay right now'],
      ['rgba(216,180,254,.7)', 'dash', 'Dashed = max price', 'Dashed line = max price worth paying — white above this line means the price is too expensive, NO TRADE']
    ],
    spark: [
      ['#c084fc', 'line', 'Purple = UP chance', 'Purple line = chance of UP (%) as the window goes on — higher means UP more likely'],
      ['#f3efff', 'dot', 'White dots = checkpoints', 'White dots = the minute 1/3/5/7 checkpoint readings'],
      ['#33205c', 'line', 'Dark line = 50%', 'Dark line = 50%, a pure coin flip']
    ],
    suCpCanvas: [
      ['#c084fc', 'line', 'Purple = UP chance', 'Purple line = chance of UP (%) sampled while the app is open'],
      ['#2ee6a8', 'dot', 'Green dot = same side', 'Green dot = checkpoint still on the original side'],
      ['#ff7d8f', 'dot', 'Pink dot = flipped', 'Pink dot = checkpoint flipped to the other side'],
      ['#f6c453', 'dot', 'Gold dot = missed', 'Gold dot = checkpoint missed because the app was closed — never backfilled']
    ],
    suCalCanvas: [
      ['#a78bfa', 'dash', 'Dashed = perfect honesty', 'Dashed line = perfect calibration — when it says 60%, it happens 60% of the time'],
      ['#2ee6a8', 'dot', 'Green dot = actual record', 'Green dot = the actual record: average confidence vs how often it was right — closer to the dashed line is more honest']
    ],
    recordSpark: [
      ['#2ee6a8', 'dot', 'Green = right', 'Green dot = a graded window called right'],
      ['#ff7d8f', 'dot', 'Pink = wrong', 'Pink dot = a graded window called wrong — losses stay on the record']
    ]
  };
  var BAR_LEGENDS = [
    ['.probbar', [
      ['#2ee6a8', 'box', 'Green = UP chance', 'Green part = chance of UP — wider means UP more likely'],
      ['#ff7d8f', 'box', 'Pink = DOWN chance', 'Pink part = chance of DOWN — wider means DOWN more likely']
    ]],
    ['.bsbar', [
      ['#2ee6a8', 'box', 'Green = buyers', 'Green part = buyers — wider means buyers are pushing harder right now'],
      ['#ff7d8f', 'box', 'Pink = sellers', 'Pink part = sellers — wider means sellers are pushing harder right now']
    ]],
    ['.gcTapeBar', [
      ['#2ee6a8', 'box', 'Green = buy volume', 'Green part = recent buy volume on the tape'],
      ['#ff7d8f', 'box', 'Pink = sell volume', 'Pink part = recent sell volume on the tape']
    ]],
    ['.mlTapeBar', [
      ['#2ee6a8', 'box', 'Green = buyers', 'Green part = buyers on the live tape — wider means more buying than selling'],
      ['#ff7d8f', 'box', 'Pink = sellers', 'Pink part = sellers on the live tape — wider means more selling than buying']
    ]]
  ];

  function build(items) {
    var d = document.createElement('div');
    d.className = 'chartLegend';
    d.setAttribute('role', 'note');
    d.setAttribute('aria-label', 'Chart color key: ' +
      items.map(function (i) { return i[3]; }).join('. '));
    items.forEach(function (i) {
      var s = document.createElement('span');
      s.className = 'lgItem';
      var sw = document.createElement('span');
      sw.className = 'lgSw ' + i[1];
      if (i[1] === 'box' || i[1] === 'dot') sw.style.background = i[0];
      else sw.style.borderTopColor = i[0];
      sw.setAttribute('aria-hidden', 'true');
      var short = document.createElement('span');
      short.className = 'lgShort'; short.textContent = i[2];
      var full = document.createElement('span');
      full.className = 'lgFull'; full.textContent = i[3];
      s.appendChild(sw); s.appendChild(short); s.appendChild(full);
      d.appendChild(s);
    });
    return d;
  }
  function addAfter(el, items) {
    if (!el || !el.parentNode) return;
    if (el.nextSibling && el.nextSibling.className === 'chartLegend') return;
    el.parentNode.insertBefore(build(items), el.nextSibling);
  }
  Object.keys(LEGENDS).forEach(function (id) {
    addAfter(document.getElementById(id), LEGENDS[id]);
  });
  BAR_LEGENDS.forEach(function (b) {
    Array.prototype.forEach.call(document.querySelectorAll(b[0]),
      function (el) { addAfter(el, b[1]); });
  });
})();
