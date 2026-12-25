/* The Prophet — Live Tape (owner-approved 2026-12-25, Space-video features).
   Display-only, zero model weight. Public trade prints only, never invented:
   Coinbase/Kraken/Bitstamp/Gemini/Binance US spot + OKX/Deribit perps.
   Polls only while Pro + visible; free tier clears every live value. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function isPro() { return !!(window.ProphetTiers && window.ProphetTiers.isPro()); }
  var MIN_KEY = 'prophet.tapeMinPrint';
  var minPrint = parseInt(localStorage.getItem(MIN_KEY) || '5000', 10);
  if ([2000,5000,10000,25000,50000,100000].indexOf(minPrint) < 0) minPrint = 5000;
  var prints = [];           // {ts,venue,side,btc,price,usd,key}
  var seen = {};
  var venueState = {};       // venue -> {okAt, err, lastPrintTs}
  var VENUES = ['coinbase','kraken','bitstamp','gemini','binance_us','okx','deribit'];
  var LABEL = {coinbase:'Coinbase',kraken:'Kraken',bitstamp:'Bitstamp',gemini:'Gemini',
    binance_us:'Binance US',okx:'OKX perp',deribit:'Deribit perp'};
  VENUES.forEach(function (v) { venueState[v] = {okAt:0, err:'waiting', lastPrintTs:0}; });

  function jget(url) {
    var N = window.ProphetNative;
    if (N && N.isNative && N.fetchJson) {
      return N.fetchJson(url).catch(function (e) {
        if (e && e.nativeUnavailable) return fetch(url).then(rj);
        throw e;
      });
    }
    return fetch(url).then(rj);
  }
  function rj(r) { if (!r.ok) throw new Error(r.status); return r.json(); }
  function add(venue, ts, btc, price, isBuy) {
    if (!isFinite(ts) || !isFinite(btc) || !isFinite(price) || btc <= 0 || price <= 0) return;
    var usd = btc * price;
    var key = venue + '|' + ts.toFixed(3) + '|' + price + '|' + btc + '|' + (isBuy ? 'b' : 's');
    if (seen[key]) return;
    seen[key] = 1;
    prints.push({ts:ts, venue:venue, side:isBuy ? 'buy' : 'sell', btc:btc, price:price, usd:usd, key:key});
    if (ts > venueState[venue].lastPrintTs) venueState[venue].lastPrintTs = ts;
  }
  var JOBS = {
    coinbase: function () { return jget('https://api.exchange.coinbase.com/products/BTC-USD/trades?limit=200')
      .then(function (d) { d.forEach(function (t) { add('coinbase', new Date(t.time).getTime()/1000, +t.size, +t.price, t.side === 'sell'); }); }); },
    kraken: function () { return jget('https://api.kraken.com/0/public/Trades?pair=XBTUSD')
      .then(function (d) { var rows = Object.values(d.result || {})[0] || [];
        rows.forEach(function (r) { add('kraken', +r[2], +r[1], +r[0], r[3] === 'b'); }); }); },
    bitstamp: function () { return jget('https://www.bitstamp.net/api/v2/transactions/btcusd/?time=hour')
      .then(function (d) { d.forEach(function (t) { add('bitstamp', +t.date, +t.amount, +t.price, t.type === '0'); }); }); },
    gemini: function () { return jget('https://api.gemini.com/v1/trades/btcusd?limit_trades=200')
      .then(function (d) { d.forEach(function (t) { add('gemini', t.timestampms/1000, +t.amount, +t.price, t.type === 'buy'); }); }); },
    binance_us: function () { return jget('https://api.binance.us/api/v3/aggTrades?symbol=BTCUSD&limit=500')
      .then(function (d) { d.forEach(function (t) { add('binance_us', t.T/1000, +t.q, +t.p, !t.m); }); }); },
    okx: function () { return jget('https://www.okx.com/api/v5/market/trades?instId=BTC-USDT-SWAP&limit=200')
      .then(function (d) { (d.data || []).forEach(function (t) {
        // OKX swap size is contracts; 1 contract = 0.01 BTC.
        add('okx', +t.ts/1000, (+t.sz) * 0.01, +t.px, t.side === 'buy'); }); }); },
    deribit: function () { return jget('https://www.deribit.com/api/v2/public/get_last_trades_by_instrument?instrument_name=BTC-PERPETUAL&count=200')
      .then(function (d) { ((d.result || {}).trades || []).forEach(function (t) {
        // Deribit BTC perp amount is USD notional; convert to BTC.
        add('deribit', t.timestamp/1000, (+t.amount) / (+t.price), +t.price, t.direction === 'buy'); }); }); }
  };
  var polling = false;
  function poll() {
    if (polling || !isPro() || document.hidden) return;
    polling = true;
    Promise.all(VENUES.map(function (v) {
      return JOBS[v]().then(function () {
        venueState[v].okAt = Date.now(); venueState[v].err = '';
      }).catch(function () { venueState[v].err = 'unavailable'; });
    })).then(function () {
      polling = false;
      var cutoff = Date.now()/1000 - 600;
      prints = prints.filter(function (p) { return p.ts >= cutoff; });
      if (prints.length > 4000) prints = prints.slice(-4000);
      render();
    });
  }
  function fmtUsd(v) {
    if (v >= 1e6) return '$' + (v/1e6).toFixed(2) + 'M';
    if (v >= 1e3) return '$' + (v/1e3).toFixed(1) + 'K';
    return '$' + v.toFixed(0);
  }
  function fmtPrice(v) { return v.toLocaleString('en-US', {minimumFractionDigits:1, maximumFractionDigits:1}); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  function rowHtml(p, now) {
    var age = Math.max(0, Math.round(now - p.ts));
    var bright = Math.min(1, Math.log10(Math.max(1, p.usd / 2000)) / 2); // $2K dim -> $200K full
    var cls = p.side === 'buy' ? 'ltBuy' : 'ltSell';
    return '<div class="ltRow ' + cls + '" style="opacity:' + (0.55 + 0.45*bright).toFixed(2) + '">' +
      '<span class="ltBadge">' + esc(LABEL[p.venue]) + '</span>' +
      '<span class="ltSide">' + (p.side === 'buy' ? '▲ BUY' : '▼ SELL') + '</span>' +
      '<b>' + fmtUsd(p.usd) + '</b><span class="mut">' + p.btc.toFixed(3) + ' BTC</span>' +
      '<span>@ ' + fmtPrice(p.price) + '</span><span class="mut">' + age + 's ago</span></div>';
  }
  function summary(now) {
    var s60 = prints.filter(function (p) { return p.ts >= now - 60; });
    var buy = 0, sell = 0;
    s60.forEach(function (p) { if (p.side === 'buy') buy += p.usd; else sell += p.usd; });
    var delta = buy - sell;
    var lean = !s60.length ? 'Waiting on trades…' :
      (Math.abs(delta) < 0.05 * (buy + sell) ? 'Balanced — neither side leaning' :
       (delta > 0 ? 'Buyers leaning' : 'Sellers leaning'));
    var big = prints.filter(function (p) { return p.ts >= now - 300; })
      .reduce(function (a, p) { return (!a || p.usd > a.usd) ? p : a; }, null);
    var live = VENUES.filter(function (v) { return Date.now() - venueState[v].okAt < 25000; });
    var newest = prints.reduce(function (a, p) { return Math.max(a, p.ts); }, 0);
    var oldest = prints.reduce(function (a, p) { return a ? Math.min(a, p.ts) : p.ts; }, 0);
    var age = newest ? Math.max(0, Math.round(now - newest)) : null;
    var freshState = age == null ? 'waiting' : (age <= 15 ? 'live' : 'delayed');
    var fresh = age == null ? 'WAITING · updated —' : (age <= 15 ? 'LIVE · updated ' + age + 's ago'
      : 'DELAYED · updated ' + age + 's ago — retrying');
    return {buy:buy, sell:sell, delta:delta, lean:lean, big:big, live:live,
      fresh:fresh, freshState:freshState, buffer: oldest ? Math.round(now - oldest) : 0, n60:s60.length};
  }
  function render() {
    if (!isPro()) return clearLive();
    var now = Date.now()/1000, s = summary(now);
    var verdict = s.lean + ' · Buys ' + fmtUsd(s.buy) + ' vs Sells ' + fmtUsd(s.sell) +
      ' · 60s delta ' + (s.delta >= 0 ? '+' : '−') + fmtUsd(Math.abs(s.delta)) +
      ' (' + s.n60 + ' trades)';
    var freshLine = s.fresh + ' · ' + s.live.length + ' of ' + VENUES.length +
      ' venues live · buffer ' + s.buffer + 's · REST polling while open, not streaming';
    var freshHtml = '<span class="liveDot' +
      (s.freshState === 'delayed' ? ' delayed' : s.freshState === 'waiting' ? ' wait' : '') +
      '" aria-hidden="true"></span>' + esc(freshLine);
    var bigLine = s.big ? 'Biggest trade (5m): ' + LABEL[s.big.venue] + ' ' +
      s.big.side.toUpperCase() + ' ' + fmtUsd(s.big.usd) + ' @ ' + fmtPrice(s.big.price) +
      ' · ' + Math.max(0, Math.round(now - s.big.ts)) + 's ago' : 'Biggest trade: collecting…';
    ['ltSummary','mlTapeSummary'].forEach(function (id) { var e = $(id); if (e) e.textContent = verdict; });
    var f = $('ltFresh'); if (f) f.innerHTML = freshHtml;
    var mf = $('mlTapeFresh'); if (mf) mf.innerHTML = freshHtml;
    ['ltBig','mlTapeBig'].forEach(function (id) { var e = $(id); if (e) e.textContent = bigLine; });
    var pct = (s.buy + s.sell) ? Math.round(100 * s.buy / (s.buy + s.sell)) : 50;
    ['ltBuyBar','mlTapeBuy'].forEach(function (id) { var e = $(id); if (e) e.style.width = pct + '%'; });
    // Full: grouped by venue, recent first within group, min-trade-size filtered.
    var host = $('ltGroups');
    if (host) {
      var html = '';
      VENUES.forEach(function (v) {
        var rows = prints.filter(function (p) { return p.venue === v && p.usd >= minPrint; })
          .sort(function (a, b) { return b.ts - a.ts; }).slice(0, 8);
        var st = venueState[v];
        var state = (Date.now() - st.okAt < 25000) ? 'live' :
          (st.err === 'waiting' ? 'waiting' : 'unavailable — retrying');
        html += '<div class="ltGroup"><div class="ltGroupHead"><span class="ltBadge">' +
          esc(LABEL[v]) + '</span><span class="mut">' + state + ' · ' + rows.length +
          ' trades ≥ ' + fmtUsd(minPrint) + '</span></div>' +
          (rows.length ? rows.map(function (p) { return rowHtml(p, now); }).join('')
            : '<div class="small mut">No trades at this size yet — nothing invented.</div>') + '</div>';
      });
      host.innerHTML = html;
    }
    // More compact: top 5 recent filtered trades.
    var mh = $('mlTapeRows');
    if (mh) {
      var top = prints.filter(function (p) { return p.usd >= minPrint; })
        .sort(function (a, b) { return b.ts - a.ts; }).slice(0, 5);
      mh.innerHTML = top.length ? top.map(function (p) { return rowHtml(p, now); }).join('')
        : '<div class="small mut">Collecting trades ≥ ' + fmtUsd(minPrint) + '…</div>';
    }
    document.querySelectorAll('.ltPill').forEach(function (b) {
      b.classList.toggle('on', +b.dataset.min === minPrint);
    });
  }
  function clearLive() {
    prints = []; seen = {};
    ['ltSummary','ltFresh','ltBig','mlTapeSummary','mlTapeFresh','mlTapeBig'].forEach(function (id) {
      var e = $(id); if (e) e.textContent = '🔒 Pro';
    });
    ['ltGroups','mlTapeRows'].forEach(function (id) {
      var e = $(id); if (e) e.innerHTML = '<div class="small mut">🔒 Live tape for Pro</div>';
    });
    ['ltBuyBar','mlTapeBuy'].forEach(function (id) { var e = $(id); if (e) e.style.width = '50%'; });
  }
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('.ltPill') : null;
    if (!b) return;
    minPrint = +b.dataset.min;
    try { localStorage.setItem(MIN_KEY, String(minPrint)); } catch (err) {}
    render();
  });
  document.addEventListener('prophet:tier', function () { if (isPro()) poll(); else clearLive(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
  setInterval(function () { if (!document.hidden) poll(); }, 8000);
  setInterval(function () { if (isPro() && !document.hidden && prints.length) render(); }, 1000);
  if (isPro()) poll(); else clearLive();
  window.ProphetLiveTape = {poll:poll, render:render,
    _test:{add:add, summary:summary, setMin:function (v) { minPrint = v; },
      prints:function () { return prints; }, clear:clearLive}};
})();
