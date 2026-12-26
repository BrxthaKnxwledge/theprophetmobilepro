/* The Prophet — Data Intelligence (shadow / display-only, 2026-12-25).
   Extra public, no-key Bitcoin feeds scored as shadow factors beside the
   frozen v1.4.1 call. This module NEVER writes probabilities, the triple
   gate, tiers, auth, or the canonical server record; it only reads the
   prophet:call event (frozen P(UP), ticker, target) and renders its own
   panel. Unavailable feeds are labeled and scored exactly 0 — never
   invented, never backfilled. No API keys anywhere in this file.
   Speed: tiered polling (fast/medium/slow/glacial), in-flight dedupe,
   per-host backoff on 429/5xx, concurrency cap, memory + localStorage
   factor cache (stale-while-revalidate), incremental tape/footprint
   aggregates, a Blob worker for options/footprint/correlation math with
   a chunked main-thread fallback, and diff-only DOM updates.
   Polls only while Pro + visible; free tier clears every live value. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function isPro() { return !!(window.ProphetTiers && window.ProphetTiers.isPro()); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : null; }
  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
  function tanh(x) { return Math.tanh(clamp(x, -4, 4)); }
  function fmtUsd(v) {
    if (v == null || !isFinite(v)) return '—';
    var a = Math.abs(v), s = v < 0 ? '−' : '';
    if (a >= 1e12) return s + '$' + (a / 1e12).toFixed(2) + 'T';
    if (a >= 1e9) return s + '$' + (a / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(2) + 'M';
    if (a >= 1e3) return s + '$' + (a / 1e3).toFixed(1) + 'K';
    return s + '$' + a.toFixed(0);
  }
  function fmtPx(v) { return v == null || !isFinite(v) ? '—' :
    '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtPct(v, d) { return v == null || !isFinite(v) ? '—' :
    (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d == null ? 2 : d) + '%'; }
  function ageLabel(ts) {
    if (!ts) return 'never';
    var s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 90) return s + 's old';
    if (s < 5400) return Math.round(s / 60) + 'm old';
    if (s < 172800) return (s / 3600).toFixed(1) + 'h old';
    return (s / 86400).toFixed(1) + 'd old';
  }
  function localClock(ts) {
    try { return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true }); }
    catch (e) { return ''; }
  }

  /* ---------- styles (theme vars only; Menu/gear/themes untouched) --- */
  var style = document.createElement('style');
  style.textContent =
    '.diTiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:10px 0}' +
    '@media(max-width:380px){.diTiles{grid-template-columns:repeat(2,minmax(0,1fr))}}' +
    '.diTiles .tile{text-align:left;padding:10px 7px}.diTiles .tile .val{font-size:clamp(14px,4.2vw,19px);overflow-wrap:anywhere;line-height:1.2}' +
    '.diTiles .tile .note{font-size:11px;color:var(--mut);line-height:1.45;margin-top:3px;overflow-wrap:anywhere}' +
    '.diCluster{border:1px solid var(--line);border-radius:14px;margin:8px 0;padding:4px 10px;background:rgba(0,0,0,.22)}' +
    '.diCluster>summary{cursor:pointer;font-weight:800;padding:8px 0;color:#d8b4fe;overflow-wrap:anywhere}' +
    '.diRow{display:flex;gap:8px;align-items:flex-start;padding:7px 0;border-top:1px solid var(--line);min-width:0}' +
    '.diRow .diMain{flex:1;min-width:0}.diRow .diName{font-weight:800;font-size:13px;overflow-wrap:anywhere}' +
    '.diRow .diDetail{font-size:12px;color:var(--mut);line-height:1.5;overflow-wrap:anywhere}' +
    '.diScore{flex:none;text-align:right;font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:13px;font-weight:700;min-width:74px}' +
    '.diScore small{display:block;font-weight:400;font-size:10.5px;color:var(--mut)}' +
    '.diUp{color:var(--up)}.diDn{color:var(--down)}.diFlat{color:var(--mut)}.diStale{opacity:.62}' +
    '.diBar{height:12px;border:1px solid var(--line);border-radius:999px;overflow:hidden;background:rgba(0,0,0,.4);margin:6px 0}' +
    '.diBar i{display:block;height:100%;background:linear-gradient(90deg,var(--acc),#d8b4fe);transition:width .5s ease}' +
    '.diHead{font-size:12.5px;line-height:1.6;overflow-wrap:anywhere}';
  document.head.appendChild(style);

  /* ---------- factor registry ---------------------------------------- */
  var CLUSTERS = [
    ['prediction', 'Prediction markets', 1.2],
    ['micro', 'Microstructure · books, tape, footprint', 1.2],
    ['derivs', 'Derivatives · perps, basis, liquidations', 1.0],
    ['options', 'Options · gamma, max pain, vol, skew', 0.6],
    ['structure', 'Price structure · VWAP, sessions, lead/lag', 0.9],
    ['cross', 'Cross-asset · ETH, dominance, gold, oil, macro', 0.6],
    ['sentiment', 'Positioning & sentiment · COT, social, news', 0.4],
    ['onchain', 'On-chain, mining, stablecoins, flows', 0.4]
  ];
  var FACTORS = [
    ['polymarket', 'prediction', 'Polymarket BTC 15m', 3, 30],
    ['polymarketBook', 'prediction', 'Polymarket book depth', 1, 30],
    ['kalshiDepth', 'prediction', 'Market (Kalshi) book depth', 2, 30],
    ['brtiBooks', 'micro', 'BRTI constituent books', 2, 30],
    ['tapeCvd', 'micro', 'Tape CVD (15m)', 2, 45],
    ['whaleSweep', 'micro', 'Whale prints & sweeps', 1, 45],
    ['footprint', 'micro', 'Footprint (price-bucket delta)', 1.5, 45],
    ['funding', 'derivs', 'Perp funding (contrarian)', 1.5, 180],
    ['openInterest', 'derivs', 'Open interest change', 1, 180],
    ['liquidations', 'derivs', 'Liquidations + est. heatmap', 1, 180],
    ['longShort', 'derivs', 'Long/short accounts (contrarian)', 1, 300],
    ['basis', 'derivs', 'Dated-futures basis', 1, 300],
    ['cmeBasis', 'derivs', 'CME futures basis', 0.5, 3600],
    ['gamma', 'options', 'Gamma concentration / flip', 1, 900],
    ['maxPain', 'options', 'Max pain (nearest expiry)', 1, 900],
    ['volSkew', 'options', 'Implied vol & skew', 1, 900],
    ['anchoredVwap', 'structure', 'Anchored VWAP', 1.5, 180],
    ['sessionRanges', 'structure', 'Session ranges (Asia/EU/US)', 1, 300],
    ['leadLag', 'structure', 'Lead/lag (ETH · Polymarket · spot)', 1, 120],
    ['eth', 'cross', 'ETH relative strength', 1.5, 180],
    ['dominance', 'cross', 'BTC dominance', 0.5, 1800],
    ['goldOil', 'cross', 'Gold / oil', 0.5, 1800],
    ['macro', 'cross', 'Macro (dollar · 10y · VIX)', 1, 21600],
    ['cot', 'sentiment', 'CME COT positioning (weekly)', 1, 21600],
    ['fearGreed', 'sentiment', 'Fear & Greed (daily)', 0.5, 21600],
    ['socialTrends', 'sentiment', 'Social / trends attention', 0.5, 1800],
    ['news', 'sentiment', 'News tone (GDELT)', 0.5, 1800],
    ['soprMvrv', 'onchain', 'SOPR / MVRV', 0.5, 21600],
    ['activeAddr', 'onchain', 'Active addresses', 0.5, 21600],
    ['mining', 'onchain', 'Mining · hashrate / hashprice', 0.5, 3600],
    ['stablecoin', 'onchain', 'Stablecoin supply', 1, 21600],
    ['borrow', 'onchain', 'Margin borrow ratio', 0.5, 900],
    ['etfFlows', 'onchain', 'Spot-ETF net flows', 0.5, 21600],
    ['exchangeFlows', 'onchain', 'Exchange net flows', 0.5, 21600]
  ];
  var F = {}; // id -> {cluster,label,weight,ttl,score,detail,ts,state}
  FACTORS.forEach(function (r) {
    F[r[0]] = { id: r[0], cluster: r[1], label: r[2], weight: r[3], ttl: r[4],
      score: 0, detail: 'waiting for first fetch…', ts: 0, state: 'waiting' };
  });
  var dirty = true;
  function setFactor(id, score, detail, ts) {
    var f = F[id]; if (!f) return;
    f.score = clamp(isFinite(score) ? score : 0, -1, 1);
    f.detail = String(detail || ''); f.ts = ts || Date.now(); f.state = 'ok'; dirty = true;
  }
  function unavailable(id, reason) {
    var f = F[id]; if (!f) return;
    f.score = 0; f.detail = 'Unavailable — scored 0. ' + reason;
    f.ts = Date.now(); f.state = 'unavailable'; dirty = true;
  }
  function contextOnly(id, detail, ts) { setFactor(id, 0, detail + ' Context only — no directional claim, scored 0.', ts); }

  /* Persist factor states so slow/glacial factors paint instantly on
     reopen (labeled by age, then revalidated). Live values only ever
     render for Pro; free tier clears the DOM. */
  var FACTOR_KEY = 'prophetDiFactorsV1';
  function persistFactors() {
    try {
      var out = {};
      Object.keys(F).forEach(function (id) {
        var f = F[id];
        if (f.ts) out[id] = { s: f.score, d: f.detail.slice(0, 300), t: f.ts, st: f.state };
      });
      localStorage.setItem(FACTOR_KEY, JSON.stringify(out));
    } catch (e) {}
  }
  function restoreFactors() {
    try {
      var raw = JSON.parse(localStorage.getItem(FACTOR_KEY) || '{}');
      Object.keys(raw).forEach(function (id) {
        if (!F[id] || !raw[id]) return;
        F[id].score = clamp(+raw[id].s || 0, -1, 1);
        F[id].detail = String(raw[id].d || '');
        F[id].ts = +raw[id].t || 0;
        F[id].state = raw[id].st === 'ok' ? 'ok' : 'unavailable';
      });
    } catch (e) {}
  }
  restoreFactors();

  /* ---------- fetch layer: dedupe, cache, backoff, concurrency ------- */
  var inflight = {}, memCache = {}, hostBackoff = {}, queue = [], running = 0;
  var MAX_CONCURRENT = 4;
  function hostOf(url) { try { return new URL(url).host; } catch (e) { return ''; } }
  function pump() {
    while (running < MAX_CONCURRENT && queue.length) {
      var job = queue.shift(); running++;
      job().then(done, done);
    }
    function done() { running--; pump(); }
  }
  function fetchText(url, opts) {
    opts = opts || {};
    var key = (opts.method || 'GET') + ' ' + url + ' ' + (opts.body || '');
    var ttlMs = (opts.ttl || 0) * 1000;
    var hit = memCache[key];
    if (hit && ttlMs && Date.now() - hit.t < ttlMs) return Promise.resolve(hit);
    if (inflight[key]) return inflight[key];
    var host = hostOf(url);
    if (hostBackoff[host] && Date.now() < hostBackoff[host]) {
      if (hit) return Promise.resolve(hit); // stale beats hammering
      return Promise.reject(new Error('backoff'));
    }
    var p = new Promise(function (resolve, reject) {
      queue.push(function () {
        var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, opts.timeout || 7000) : null;
        var init = { method: opts.method || 'GET', cache: 'default' };
        if (ctrl) init.signal = ctrl.signal;
        if (opts.body) { init.body = opts.body; init.headers = { 'Content-Type': 'application/json' }; }
        var N = window.ProphetNative;
        var raw = (N && N.isNative && N.fetchJson && !opts.text)
          ? N.fetchJson(url, init).then(function (j) { return { ok: true, status: 200, json: j }; })
              .catch(function (e) {
                if (e && e.nativeUnavailable) return fetch(url, init);
                throw e;
              })
          : fetch(url, init);
        return raw.then(function (r) {
          if (timer) clearTimeout(timer);
          if (r.status === 429 || r.status >= 500) {
            var ra = r.headers && r.headers.get ? parseInt(r.headers.get('Retry-After') || '', 10) : NaN;
            hostBackoff[host] = Date.now() + (isFinite(ra) ? ra * 1000 : 60000);
          }
          if (!r.ok) throw new Error('HTTP ' + r.status);
          if (r.json && typeof r.json !== 'function') return { data: r.json, t: Date.now() };
          return (opts.text ? r.text() : r.json()).then(function (d) { return { data: d, t: Date.now() }; });
        }).then(function (res) {
          memCache[key] = res; delete inflight[key]; resolve(res);
        }).catch(function (e) {
          if (timer) clearTimeout(timer);
          delete inflight[key];
          if (hit) resolve(hit); else reject(e);
        });
      });
      pump();
    });
    inflight[key] = p;
    return p;
  }
  function jget(url, ttl) { return fetchText(url, { ttl: ttl }).then(function (r) { return r.data; }); }
  function jpost(url, body, ttl) {
    return fetchText(url, { ttl: ttl, method: 'POST', body: JSON.stringify(body) })
      .then(function (r) { return r.data; });
  }
  function tget(url, ttl) { return fetchText(url, { ttl: ttl, text: true }).then(function (r) { return r.data; }); }

  /* ---------- worker (options / footprint / correlation) ------------- */
  var worker = null, workerSeq = 0, workerWait = {};
  try {
    var wsrc = 'self.onmessage=function(e){var d=e.data;try{' +
      'if(d.kind==="options"){var rows=d.rows,spot=d.spot,now=d.now;' +
      'var exps={};rows.forEach(function(r){(exps[r.exp]=exps[r.exp]||[]).push(r);});' +
      'var keys=Object.keys(exps).map(Number).filter(function(t){return t>now;}).sort(function(a,b){return a-b;});' +
      'if(!keys.length)throw new Error("no expiry");var exp=keys[0],chain=exps[exp];' +
      'var strikes={};chain.forEach(function(r){var s=strikes[r.k]||(strikes[r.k]={k:r.k,c:0,p:0});' +
      'if(r.type==="C")s.c+=r.oi;else s.p+=r.oi;});var ks=Object.keys(strikes).map(Number).sort(function(a,b){return a-b;});' +
      'var pain=null,best=Infinity;ks.forEach(function(S){var tot=0;ks.forEach(function(k){var s=strikes[k];' +
      'tot+=s.c*Math.max(0,S-k)+s.p*Math.max(0,k-S);});if(tot<best){best=tot;pain=S;}});' +
      'var T=Math.max((exp-now)/1000/31536000,1/8760),gross=0,net=0,flip=null,prevNet=null;' +
      'function npdf(x){return Math.exp(-x*x/2)/Math.sqrt(2*Math.PI);}' +
      'ks.forEach(function(k){var s=strikes[k];var iv=0.6;' +
      'chain.forEach(function(r){if(r.k===k&&r.iv)iv=r.iv;});' +
      'var d1=(Math.log(spot/k)+0.5*iv*iv*T)/(iv*Math.sqrt(T));' +
      'var g=npdf(d1)/(spot*iv*Math.sqrt(T));var dg=g*spot*spot*0.01;' +
      'gross+=dg*(s.c+s.p);var signed=dg*(s.p-s.c);net+=signed;' +
      'if(prevNet!==null&&((prevNet<0&&signed>=0)||(prevNet>0&&signed<=0)))flip=k;prevNet=signed;});' +
      'var atm=null,putIv=null,callIv=null,bd=1e18;' +
      'chain.forEach(function(r){if(!r.iv)return;var dist=Math.abs(r.k-spot);' +
      'if(dist<bd){bd=dist;atm=r.iv;}' +
      'if(r.type==="P"&&Math.abs(r.k-spot*0.9)<spot*0.03)putIv=r.iv;' +
      'if(r.type==="C"&&Math.abs(r.k-spot*1.1)<spot*0.03)callIv=r.iv;});' +
      'var totOi=0,callOi=0,putOi=0;chain.forEach(function(r){totOi+=r.oi;' +
      'if(r.type==="C")callOi+=r.oi;else putOi+=r.oi;});' +
      'self.postMessage({id:d.id,ok:true,result:{expiry:exp,maxPain:pain,grossGamma:gross,' +
      'netGamma:net,gammaFlip:flip,atmIv:atm,putIv:putIv,callIv:callIv,totOi:totOi,' +
      'callOi:callOi,putOi:putOi,strikes:ks.length}});}' +
      'else if(d.kind==="corr"){var a=d.a,b=d.b,out=[];' +
      'for(var lag=-2;lag<=2;lag++){var xs=[],ys=[];' +
      'for(var i=0;i<a.length;i++){var j=i+lag;if(j>=0&&j<b.length){xs.push(a[i]);ys.push(b[j]);}}' +
      'var n=xs.length;if(n<12){out.push({lag:lag,r:null,n:n});continue;}' +
      'var mx=xs.reduce(function(s,v){return s+v;},0)/n,my=ys.reduce(function(s,v){return s+v;},0)/n;' +
      'var cov=0,vx=0,vy=0;for(var i2=0;i2<n;i2++){cov+=(xs[i2]-mx)*(ys[i2]-my);' +
      'vx+=(xs[i2]-mx)*(xs[i2]-mx);vy+=(ys[i2]-my)*(ys[i2]-my);}' +
      'out.push({lag:lag,r:(vx&&vy)?cov/Math.sqrt(vx*vy):null,n:n});}' +
      'self.postMessage({id:d.id,ok:true,result:out});}' +
      '}catch(err){self.postMessage({id:d.id,ok:false,error:String(err&&err.message||err)});}};';
    worker = new Worker(URL.createObjectURL(new Blob([wsrc], { type: 'text/javascript' })));
    worker.onmessage = function (e) {
      var w = workerWait[e.data.id]; if (!w) return; delete workerWait[e.data.id];
      if (e.data.ok) w.resolve(e.data.result); else w.reject(new Error(e.data.error));
    };
    worker.onerror = function () { worker = null; };
  } catch (e) { worker = null; }
  function runWorker(kind, payload) {
    if (!worker) return Promise.reject(new Error('worker unavailable'));
    return new Promise(function (resolve, reject) {
      var id = ++workerSeq;
      workerWait[id] = { resolve: resolve, reject: reject };
      payload.kind = kind; payload.id = id;
      worker.postMessage(payload);
      setTimeout(function () {
        if (workerWait[id]) { delete workerWait[id]; reject(new Error('worker timeout')); }
      }, 8000);
    });
  }
  /* Chunked fallback: yield to the frame between slices so a big chain
     never janks the call screen. */
  function chunked(items, size, fn) {
    var i = 0;
    return new Promise(function (resolve) {
      (function step() {
        var end = Math.min(items.length, i + size);
        for (; i < end; i++) fn(items[i], i);
        if (i < items.length) {
          if (window.requestIdleCallback) requestIdleCallback(step, { timeout: 120 });
          else setTimeout(step, 0);
        } else resolve();
      })();
    });
  }

  /* ---------- panel DOM (More summary + Full detail) ----------------- */
  function mk(tag, id, cls, html) {
    var e = document.createElement(tag); if (id) e.id = id;
    if (cls) e.className = cls; if (html) e.innerHTML = html; return e;
  }
  var summaryCard = mk('div', 'diSummaryCard', 'card liveOnly',
    '<div class="mlHead"><h2>✦ Data Intelligence · shadow</h2>' +
    '<span class="tag">display-only · zero weight</span></div>' +
    '<div class="diHead" id="diSummary">Extra public feeds loading…</div>' +
    '<div class="small mut">Shadow only: this never moves the frozen v1.4.1 ' +
    'probabilities, the triple gate, or the server record. Full factor ' +
    'table in Full → Market.</div>');
  var whyEl = $('why');
  if (whyEl && whyEl.parentNode && whyEl.parentNode.parentNode) {
    whyEl.parentNode.parentNode.insertBefore(summaryCard, whyEl.parentNode.nextSibling);
  }
  var clusterHtml = CLUSTERS.map(function (c) {
    var rows = FACTORS.filter(function (r) { return r[1] === c[0]; }).map(function (r) {
      return '<div class="diRow" id="diRow-' + r[0] + '"><div class="diMain">' +
        '<div class="diName">' + esc(r[2]) + '</div>' +
        '<div class="diDetail" id="diDetail-' + r[0] + '">waiting…</div></div>' +
        '<div class="diScore diFlat" id="diScore-' + r[0] + '">0.00<small>waiting</small></div></div>';
    }).join('');
    return '<details class="diCluster" id="diCluster-' + c[0] + '"' +
      (c[0] === 'prediction' || c[0] === 'micro' ? ' open' : '') + '>' +
      '<summary>' + esc(c[1]) + ' · <span id="diClusterScore-' + c[0] + '">—</span></summary>' +
      rows + '</details>';
  }).join('');
  var card = mk('div', 'diCard', 'card liveOnly',
    '<div class="mlHead"><h2>✦ Data Intelligence · shadow factors</h2>' +
    '<span class="tag">shadow/display-only · zero weight</span></div>' +
    '<div class="small mut">Public no-key feeds only. Every factor scores ' +
    '−1 (DOWN) to +1 (UP); unavailable or context-only feeds score exactly ' +
    '0 and say why. Correlated factors are clustered so the same witness ' +
    'is not counted five times. The shadow lean is capped, shrunk by ' +
    'coverage/freshness/evidence, and never replaces the frozen call.</div>' +
    '<div class="diTiles">' +
    '<div class="tile"><div class="lab">SHADOW LEAN</div><div class="val" id="diLean">—</div>' +
    '<div class="note" id="diLeanNote">collecting factors…</div></div>' +
    '<div class="tile"><div class="lab">SHADOW P(UP)</div><div class="val" id="diShadowP">—</div>' +
    '<div class="note" id="diShadowPNote">frozen P(UP) + capped shadow nudge</div></div>' +
    '<div class="tile"><div class="lab">COVERAGE</div><div class="val" id="diCoverage">—</div>' +
    '<div class="note" id="diCoverageNote">factors live / total · stale labeled</div></div>' +
    '<div class="tile"><div class="lab">CLUSTER AGREEMENT</div><div class="val" id="diAgree">—</div>' +
    '<div class="note" id="diAgreeNote">conflict shrinks the nudge</div></div>' +
    '<div class="tile"><div class="lab">SHADOW EVIDENCE</div><div class="val" id="diEvidence">—</div>' +
    '<div class="note" id="diEvidenceNote">device-graded windows only</div></div>' +
    '<div class="tile"><div class="lab">FRESHNESS</div><div class="val" id="diFresh">—</div>' +
    '<div class="note" id="diFreshNote">oldest live factor</div></div></div>' +
    '<div class="diBar" aria-hidden="true"><i id="diLeanBar" style="width:50%"></i></div>' +
    '<div class="diHead" id="diHeadline">Loading extra feeds…</div>' +
    clusterHtml +
    '<div class="small mut" id="diFoot">Sources: Polymarket Gamma/CLOB · ' +
    'Coinbase/Kraken/Bitstamp/Gemini/Binance US books &amp; tape · OKX/Bybit/' +
    'Deribit/Hyperliquid perps · Deribit options · CFTC COT · alternative.me · ' +
    'GDELT · DefiLlama · mempool.space · Blockchain.com charts · FRED · ' +
    'CoinGecko (powered by CoinGecko). Feeds with no public no-key route ' +
    'are labeled unavailable, scored 0 — nothing is invented.</div>');
  var gc = $('gcCard');
  if (gc && gc.parentNode) gc.parentNode.insertBefore(card, gc);
  else if (document.querySelector('.d-full')) document.querySelector('.d-full').appendChild(card);

  /* ---------- shadow composite + evidence ---------------------------- */
  var frozen = null; // {ticker, probUp, target, minsLeft, direction, at}
  var SHADOW_KEY = 'prophetDiShadowV1';
  var shadowStore = { pending: {}, graded: [], agg: null };
  try {
    var parsed = JSON.parse(localStorage.getItem(SHADOW_KEY) || 'null');
    if (parsed && parsed.pending && parsed.graded) shadowStore = parsed;
  } catch (e) {}
  function saveShadow() {
    try {
      shadowStore.graded = shadowStore.graded.slice(-400);
      localStorage.setItem(SHADOW_KEY, JSON.stringify(shadowStore));
    } catch (e) {}
  }
  function evidenceAgg() {
    var g = shadowStore.graded, n = g.length;
    if (!n) return { n: 0 };
    var sb = 0, fb = 0, sl = 0, fl = 0, sw = 0, fw = 0;
    g.forEach(function (r) {
      var y = r.result === 'UP' ? 1 : 0;
      var sp = clamp(r.shadowP / 100, 0.01, 0.99), fp = clamp(r.frozenP / 100, 0.01, 0.99);
      sb += (sp - y) * (sp - y); fb += (fp - y) * (fp - y);
      sl += -(y * Math.log(sp) + (1 - y) * Math.log(1 - sp));
      fl += -(y * Math.log(fp) + (1 - y) * Math.log(1 - fp));
      if ((sp >= 0.5) === !!y) sw++;
      if ((fp >= 0.5) === !!y) fw++;
    });
    return { n: n, shadowBrier: sb / n, frozenBrier: fb / n,
      shadowLogLoss: sl / n, frozenLogLoss: fl / n,
      shadowAcc: sw / n * 100, frozenAcc: fw / n * 100 };
  }
  function composite() {
    var totalW = 0, liveW = 0, live = 0, stale = 0, oldest = 0;
    var clusterScores = {}, clusterWeight = {};
    CLUSTERS.forEach(function (c) { clusterWeight[c[0]] = c[2]; });
    var byCluster = {};
    FACTORS.forEach(function (r) {
      var f = F[r[0]], cw = clusterWeight[f.cluster] || 1;
      totalW += f.weight * cw;
      var ageS = f.ts ? (Date.now() - f.ts) / 1000 : Infinity;
      var fresh = f.state === 'ok' && ageS <= f.ttl * 3;
      if (f.state === 'ok' && ageS > f.ttl * 3) stale++;
      if (!fresh) return;
      live++; liveW += f.weight * cw;
      if (!oldest || f.ts < oldest) oldest = f.ts;
      var decay = Math.exp(-ageS / (f.ttl * 2));
      var b = byCluster[f.cluster] || (byCluster[f.cluster] = { num: 0, den: 0 });
      b.num += f.score * f.weight * decay; b.den += f.weight * decay;
    });
    var numC = 0, denC = 0, scores = [];
    CLUSTERS.forEach(function (c) {
      var b = byCluster[c[0]];
      if (!b || !b.den) { clusterScores[c[0]] = null; return; }
      var s = b.num / b.den; clusterScores[c[0]] = s; scores.push(s);
      numC += s * c[2]; denC += c[2];
    });
    var raw = denC ? numC / denC : 0;
    var coverage = totalW ? liveW / totalW : 0;
    var mean = scores.length ? scores.reduce(function (a, b) { return a + b; }, 0) / scores.length : 0;
    var sd = scores.length > 1 ? Math.sqrt(scores.reduce(function (a, s) {
      return a + (s - mean) * (s - mean); }, 0) / scores.length) : 0;
    var ev = evidenceAgg();
    /* Evidence shrink: unproven shadow earns only part of its nudge;
       once graded, Brier skill vs the frozen model on the SAME windows
       scales it. It can never exceed the cap or touch the frozen call. */
    var shrink = 0.6, shrinkWhy = 'unproven (n<30) ×0.60';
    if (ev.n >= 30) {
      var skill = ev.frozenBrier > 0 ? (ev.frozenBrier - ev.shadowBrier) / ev.frozenBrier : 0;
      shrink = clamp(0.6 + skill * 2, 0.3, 1.15);
      shrinkWhy = 'Brier skill ' + fmtPct(skill * 100, 1) + ' ×' + shrink.toFixed(2);
    }
    var conflict = sd > 0.55 ? 0.7 : 1;
    var adjPp = clamp(raw * 6 * Math.sqrt(coverage) * shrink * conflict, -6, 6);
    return { raw: raw, adjPp: adjPp, coverage: coverage, live: live,
      total: FACTORS.length, stale: stale, oldest: oldest, sd: sd,
      clusterScores: clusterScores, ev: ev, shrinkWhy: shrinkWhy,
      conflict: conflict, clustersLive: scores.length };
  }
  function shadowP(comp) {
    if (!frozen || frozen.probUp == null) return null;
    return clamp(frozen.probUp + comp.adjPp, 1, 99);
  }
  /* Record one shadow reading per window, early (first 3 minutes) so it
     is comparable to the minute-1 frozen call; late captures are kept
     out of the evidence set rather than quietly included. */
  function maybeRecordShadow(comp) {
    if (!frozen || !frozen.ticker || frozen.minsLeft == null) return;
    if (frozen.minsLeft < 12 || frozen.minsLeft > 14.9) return;
    if (comp.coverage < 0.25 || comp.live < 6) return; // no evidence from an empty panel
    if (shadowStore.pending[frozen.ticker]) return;
    if (shadowStore.graded.some(function (r) { return r.ticker === frozen.ticker; })) return;
    var sp = shadowP(comp); if (sp == null) return;
    shadowStore.pending[frozen.ticker] = {
      ticker: frozen.ticker, at: Date.now(), target: frozen.target,
      frozenP: frozen.probUp, shadowP: Math.round(sp * 10) / 10,
      adjPp: Math.round(comp.adjPp * 100) / 100, coverage: Math.round(comp.coverage * 100),
      closeAt: Date.now() + frozen.minsLeft * 60000
    };
    saveShadow();
  }
  var lastSpot = null, lastSpotAt = 0, spotBeforeClose = {};
  function gradePending() {
    var changed = false, now = Date.now();
    Object.keys(shadowStore.pending).forEach(function (ticker) {
      var r = shadowStore.pending[ticker];
      if (lastSpot && now < r.closeAt) spotBeforeClose[ticker] = { p: lastSpot, t: now };
      if (now < r.closeAt + 20000) return;
      var result = null, source = '';
      try {
        var sess = JSON.parse(localStorage.getItem('prophetSession') || '[]');
        var hit = sess.filter(function (s) { return s.ticker === ticker && s.result; })[0];
        if (hit) { result = hit.result; source = 'device journal grade'; }
      } catch (e) {}
      if (!result && spotBeforeClose[ticker] && r.target) {
        result = spotBeforeClose[ticker].p >= r.target ? 'UP' : 'DOWN';
        source = 'device-observed spot vs target (not official settlement)';
      }
      delete shadowStore.pending[ticker]; changed = true;
      if (!result) return; // ungraded stays ungraded — never guessed
      r.result = result; r.source = source; r.gradedAt = now;
      shadowStore.graded.push(r);
    });
    if (changed) saveShadow();
  }

  /* ---------- render (diff-only) ------------------------------------- */
  var lastText = {};
  function setText(id, text) {
    if (lastText[id] === text) return; lastText[id] = text;
    var e = $(id); if (e) e.textContent = text;
  }
  function render() {
    if (!isPro()) return;
    if (card.style.display === 'none') card.style.display = '';
    if (summaryCard.style.display === 'none') summaryCard.style.display = '';
    var comp = composite(), sp = shadowP(comp);
    var lean = comp.adjPp > 0.4 ? 'UP' : comp.adjPp < -0.4 ? 'DOWN' : 'NEUTRAL';
    setText('diLean', lean + ' ' + (comp.adjPp >= 0 ? '+' : '−') + Math.abs(comp.adjPp).toFixed(1) + 'pp');
    setText('diLeanNote', 'cluster score ' + comp.raw.toFixed(2) + ' · cap ±6pp · ' + comp.shrinkWhy +
      (comp.conflict < 1 ? ' · conflict ×0.70' : ''));
    setText('diShadowP', sp == null ? '—' : sp.toFixed(1) + '%');
    setText('diShadowPNote', frozen && frozen.probUp != null
      ? 'frozen ' + frozen.probUp.toFixed(1) + '% ' + (comp.adjPp >= 0 ? '+' : '−') +
        Math.abs(comp.adjPp).toFixed(1) + 'pp shadow · frozen unchanged'
      : 'waiting for the frozen call…');
    setText('diCoverage', comp.live + '/' + comp.total);
    setText('diCoverageNote', Math.round(comp.coverage * 100) + '% weighted coverage · ' +
      comp.clustersLive + '/8 clusters · ' + comp.stale + ' stale');
    setText('diAgree', comp.clustersLive < 2 ? '—' :
      Math.round(clamp(1 - comp.sd, 0, 1) * 100) + '%');
    setText('diAgreeNote', 'cluster spread σ ' + comp.sd.toFixed(2) +
      (comp.sd > 0.55 ? ' — conflict, nudge shrunk' : ''));
    var ev = comp.ev;
    setText('diEvidence', ev.n ? 'n=' + ev.n : 'collecting');
    setText('diEvidenceNote', ev.n
      ? 'shadow Brier ' + ev.shadowBrier.toFixed(3) + ' vs frozen ' + ev.frozenBrier.toFixed(3) +
        ' same windows · acc ' + ev.shadowAcc.toFixed(0) + '% vs ' + ev.frozenAcc.toFixed(0) + '%' +
        (ev.n < 30 ? ' · small sample, proves little' : '')
      : 'one early shadow reading per window, graded honestly; nothing backfilled');
    setText('diFresh', comp.oldest ? ageLabel(comp.oldest) : '—');
    setText('diFreshNote', 'oldest live factor · updated ' + localClock(Date.now()));
    var bar = $('diLeanBar');
    if (bar) bar.style.width = clamp(50 + comp.adjPp * 6, 4, 96) + '%';
    var top = FACTORS.map(function (r) { return F[r[0]]; })
      .filter(function (f) { return f.state === 'ok' && Math.abs(f.score) > 0.05; })
      .sort(function (a, b) { return Math.abs(b.score * b.weight) - Math.abs(a.score * a.weight); })
      .slice(0, 3)
      .map(function (f) { return f.label + ' ' + (f.score >= 0 ? '+' : '−') + Math.abs(f.score).toFixed(2); })
      .join(' · ');
    setText('diHeadline', 'Shadow lean ' + lean + ' (' +
      (comp.adjPp >= 0 ? '+' : '−') + Math.abs(comp.adjPp).toFixed(1) + 'pp vs frozen)' +
      (top ? ' — strongest: ' + top : ' — no strong factor yet') +
      '. Shadow/display only; the frozen call, gate and record are untouched.');
    setText('diSummary', 'Shadow lean ' + lean + ' · ' +
      (sp == null ? 'shadow P(UP) —' : 'shadow P(UP) ' + sp.toFixed(1) + '%') +
      ' · ' + comp.live + '/' + comp.total + ' factors live' +
      (top ? ' · ' + top : '') + '.');
    CLUSTERS.forEach(function (c) {
      var s = comp.clusterScores[c[0]];
      setText('diClusterScore-' + c[0], s == null ? 'no live factor' :
        (s >= 0 ? '+' : '−') + Math.abs(s).toFixed(2));
    });
    FACTORS.forEach(function (r) {
      var f = F[r[0]];
      setText('diDetail-' + r[0], f.detail);
      var ageS = f.ts ? (Date.now() - f.ts) / 1000 : Infinity;
      var staleF = f.state === 'ok' && ageS > f.ttl * 3;
      var label = (f.score >= 0 ? '+' : '−') + Math.abs(f.score).toFixed(2);
      var sub = f.state === 'unavailable' ? 'unavailable · 0' :
        f.state === 'waiting' ? 'waiting' : (staleF ? 'STALE · ' : '') + ageLabel(f.ts);
      var key = 'score:' + r[0], val = label + '|' + sub;
      if (lastText[key] !== val) {
        lastText[key] = val;
        var e = $('diScore-' + r[0]);
        if (e) {
          e.className = 'diScore ' + (f.score > 0.05 ? 'diUp' : f.score < -0.05 ? 'diDn' : 'diFlat') +
            (staleF ? ' diStale' : '');
          e.innerHTML = esc(label) + '<small>' + esc(sub) + '</small>';
        }
      }
    });
    dirty = false;
  }
  function clearLive() {
    card.style.display = 'none'; summaryCard.style.display = 'none';
    ['diSummary', 'diHeadline'].forEach(function (id) {
      var e = $(id); if (e) e.textContent = 'Live Data Intelligence is part of Prophet Pro.';
      delete lastText[id];
    });
    ['diLean', 'diShadowP', 'diCoverage', 'diAgree', 'diEvidence', 'diFresh'].forEach(function (id) {
      var e = $(id); if (e) e.textContent = '—'; delete lastText[id];
    });
    FACTORS.forEach(function (r) {
      var d = $('diDetail-' + r[0]); if (d) d.textContent = '—';
      var s = $('diScore-' + r[0]); if (s) s.innerHTML = '0.00<small>Pro</small>';
      delete lastText['diDetail-' + r[0]]; delete lastText['score:' + r[0]];
    });
  }

  /* ---------- shared samples (lead/lag, dominance trend) ------------- */
  var samples = { btc: [], eth: [], poly: [], kalshi: [] }; // {t, v} device-sampled
  function pushSample(name, v) {
    if (v == null || !isFinite(v)) return;
    var a = samples[name], now = Date.now();
    if (a.length && now - a[a.length - 1].t < 4000) return;
    a.push({ t: now, v: v });
    var cut = now - 2 * 3600e3;
    while (a.length && a[0].t < cut) a.shift();
    if (a.length > 720) a.splice(0, a.length - 720);
  }
  function returnsOf(a) {
    var out = [];
    for (var i = 1; i < a.length; i++) {
      if (a[i - 1].v > 0) out.push(Math.log(a[i].v / a[i - 1].v));
    }
    return out;
  }

  /* ---------- fast: Polymarket --------------------------------------- */
  var polyState = { up: null, slug: null };
  function windowStartS() { return Math.floor(Date.now() / 900000) * 900; }
  function parseJsonish(v) {
    if (Array.isArray(v)) return v;
    try { return JSON.parse(v); } catch (e) { return null; }
  }
  function jobPolymarket() {
    var slug = 'btc-updown-15m-' + windowStartS();
    return jget('https://gamma-api.polymarket.com/markets?slug=' + encodeURIComponent(slug), 4)
      .then(function (d) {
        var m = Array.isArray(d) ? d[0] : (d && d.markets && d.markets[0]);
        if (!m) throw new Error('market not listed yet');
        var prices = parseJsonish(m.outcomePrices), outcomes = parseJsonish(m.outcomes) || ['Up', 'Down'];
        if (!prices || prices.length < 2) throw new Error('no outcome prices');
        var upIdx = outcomes.findIndex(function (o) { return /^up$/i.test(String(o)); });
        if (upIdx < 0) upIdx = 0;
        var up = num(prices[upIdx]);
        if (up == null || up < 0 || up > 1) throw new Error('bad price');
        polyState.up = up; polyState.slug = slug;
        pushSample('poly', clamp(up, 0.01, 0.99));
        var liq = num(m.liquidityNum != null ? m.liquidityNum : m.liquidity);
        var vol = num(m.volumeNum != null ? m.volumeNum : m.volume);
        var quality = liq == null ? 0.6 : clamp(Math.log10(Math.max(liq, 1)) / 5, 0.3, 1);
        setFactor('polymarket', tanh((up - 0.5) * 4) * quality,
          'Up ' + (up * 100).toFixed(1) + '¢ / Down ' + ((1 - up) * 100).toFixed(1) +
          '¢ this 15m window' + (liq != null ? ' · liquidity ' + fmtUsd(liq) : '') +
          (vol != null ? ' · volume ' + fmtUsd(vol) : '') +
          ' · separate venue, same window clock');
        var tokens = parseJsonish(m.clobTokenIds);
        if (tokens && tokens[upIdx]) {
          return jget('https://clob.polymarket.com/book?token_id=' +
            encodeURIComponent(tokens[upIdx]), 4).then(function (book) {
            var sum = function (side) {
              return (book[side] || []).reduce(function (s, l) {
                return s + (num(l.size) || 0) * (num(l.price) || 0); }, 0);
            };
            var bidUsd = sum('bids'), askUsd = sum('asks'), tot = bidUsd + askUsd;
            if (!tot) throw new Error('empty book');
            var imb = (bidUsd - askUsd) / tot;
            setFactor('polymarketBook', tanh(imb * 2.2),
              'Up-token book: bids ' + fmtUsd(bidUsd) + ' vs asks ' + fmtUsd(askUsd) +
              ' · imbalance ' + imb.toFixed(2));
          }).catch(function () {
            unavailable('polymarketBook', 'Polymarket CLOB book did not answer.');
          });
        }
        unavailable('polymarketBook', 'No CLOB token id in the Gamma listing.');
      }).catch(function () {
        unavailable('polymarket', 'Gamma listing for ' + slug + ' did not answer.');
        unavailable('polymarketBook', 'Needs the Gamma listing first.');
      });
  }

  /* ---------- fast: Kalshi depth via the existing public proxy ------- */
  function jobKalshiDepth() {
    if (!frozen || !frozen.ticker) {
      unavailable('kalshiDepth', 'Waiting for the current window ticker.');
      return Promise.resolve();
    }
    var proxy = 'https://prophet-kalshi-proxy.marquezmcd1.workers.dev';
    try { if (typeof PROXY !== 'undefined' && PROXY) proxy = PROXY; } catch (e) {}
    return jget(proxy + '/orderbook?ticker=' + encodeURIComponent(frozen.ticker), 4)
      .then(function (d) {
        var ob = d.orderbook_fp || d.orderbook || {};
        var yes = (ob.yes_dollars || ob.yes || []).map(function (l) { return [num(l[0]), num(l[1])]; })
          .filter(function (l) { return l[0] != null && l[1] != null; });
        var no = (ob.no_dollars || ob.no || []).map(function (l) { return [num(l[0]), num(l[1])]; })
          .filter(function (l) { return l[0] != null && l[1] != null; });
        if (!yes.length || !no.length) throw new Error('empty book');
        var bestYes = Math.max.apply(null, yes.map(function (l) { return l[0]; }));
        var bestNo = Math.max.apply(null, no.map(function (l) { return l[0]; }));
        var near = function (levels, best) {
          return levels.filter(function (l) { return best - l[0] <= 0.05; })
            .reduce(function (s, l) { return s + l[1]; }, 0);
        };
        var yd = near(yes, bestYes), nd = near(no, bestNo), tot = yd + nd;
        var imb = tot ? (yd - nd) / tot : 0;
        var implied = bestYes / Math.max(bestYes + bestNo, 0.0001);
        pushSample('kalshi', clamp(implied, 0.01, 0.99));
        setFactor('kalshiDepth', tanh(imb * 1.8),
          'Yes bid ' + (bestYes * 100).toFixed(1) + '¢ depth(5¢) ' + Math.round(yd) +
          ' vs No bid ' + (bestNo * 100).toFixed(1) + '¢ depth ' + Math.round(nd) +
          ' · imbalance ' + imb.toFixed(2) + ' · full depth, display only');
      }).catch(function () {
        unavailable('kalshiDepth', 'Order-book proxy did not answer for this window.');
      });
  }

  /* ---------- fast: BRTI constituent books --------------------------- */
  function bookStats(bids, asks) {
    var clean = function (rows) {
      return (rows || []).map(function (l) {
        return Array.isArray(l) ? [num(l[0]), num(l[1])] : [num(l.price), num(l.amount != null ? l.amount : l.size)];
      }).filter(function (l) { return l[0] > 0 && l[1] > 0; });
    };
    var b = clean(bids), a = clean(asks);
    if (!b.length || !a.length) return null;
    var bestBid = Math.max.apply(null, b.map(function (l) { return l[0]; }));
    var bestAsk = Math.min.apply(null, a.map(function (l) { return l[0]; }));
    if (!(bestAsk >= bestBid)) return null;
    var mid = (bestBid + bestAsk) / 2;
    var depth = function (rows, isBid) {
      return rows.filter(function (l) {
        return isBid ? l[0] >= mid * 0.999 : l[0] <= mid * 1.001;
      }).reduce(function (s, l) { return s + l[0] * l[1]; }, 0);
    };
    return { mid: mid, spreadBps: (bestAsk - bestBid) / mid * 10000,
      bidUsd: depth(b, true), askUsd: depth(a, false) };
  }
  function jobBooks() {
    var jobs = [
      ['Coinbase', jget('https://api.exchange.coinbase.com/products/BTC-USD/book?level=2', 4)
        .then(function (d) { return bookStats(d.bids, d.asks); })],
      ['Kraken', jget('https://api.kraken.com/0/public/Depth?pair=XBTUSD&count=50', 4)
        .then(function (d) {
          var pair = Object.values(d.result || {})[0] || {};
          return bookStats(pair.bids, pair.asks);
        })],
      ['Bitstamp', jget('https://www.bitstamp.net/api/v2/order_book/btcusd/', 4)
        .then(function (d) { return bookStats(d.bids, d.asks); })],
      ['Gemini', jget('https://api.gemini.com/v1/book/btcusd?limit_bids=50&limit_asks=50', 4)
        .then(function (d) { return bookStats(d.bids, d.asks); })],
      ['Binance US', jget('https://api.binance.us/api/v3/depth?symbol=BTCUSD&limit=50', 4)
        .then(function (d) { return bookStats(d.bids, d.asks); })]
    ];
    return Promise.all(jobs.map(function (j) {
      return j[1].then(function (s) { return s ? { name: j[0], s: s } : null; })
        .catch(function () { return null; });
    })).then(function (rows) {
      rows = rows.filter(Boolean);
      if (!rows.length) throw new Error('no books');
      var mids = rows.map(function (r) { return r.s.mid; }).sort(function (a, b) { return a - b; });
      var median = mids[Math.floor(mids.length / 2)];
      lastSpot = median; lastSpotAt = Date.now(); pushSample('btc', median);
      var bid = rows.reduce(function (s, r) { return s + r.s.bidUsd; }, 0);
      var ask = rows.reduce(function (s, r) { return s + r.s.askUsd; }, 0);
      var imb = (bid + ask) ? (bid - ask) / (bid + ask) : 0;
      var dispBps = median ? (mids[mids.length - 1] - mids[0]) / median * 10000 : 0;
      var names = rows.map(function (r) { return r.name; }).join('/');
      var missing = ['Coinbase', 'Kraken', 'Bitstamp', 'Gemini', 'Binance US']
        .filter(function (n) { return names.indexOf(n) < 0; });
      setFactor('brtiBooks', tanh(imb * 2.4),
        rows.length + '/5 constituent books (' + names + ') · median mid ' + fmtPx(median) +
        ' · ±10bp depth bids ' + fmtUsd(bid) + ' vs asks ' + fmtUsd(ask) +
        ' · imbalance ' + imb.toFixed(2) + ' · venue dispersion ' + dispBps.toFixed(1) + 'bp' +
        (missing.length ? ' · unavailable: ' + missing.join(', ') : '') +
        ' · BRTI approximation context, never settlement');
    }).catch(function () {
      unavailable('brtiBooks', 'No constituent order book answered.');
    });
  }

  /* ---------- fast: tape, CVD, whale/sweep, footprint ---------------- */
  var tape = { queue: [], seen: {}, seenOrder: [], buyUsd: 0, sellUsd: 0, buyBtc: 0, sellBtc: 0 };
  function addTrade(venue, id, ts, btc, price, isBuy) {
    if (!isFinite(ts) || !(btc > 0) || !(price > 0)) return;
    var key = venue + '|' + id;
    if (tape.seen[key]) return;
    tape.seen[key] = 1; tape.seenOrder.push(key);
    if (tape.seenOrder.length > 6000) {
      tape.seenOrder.splice(0, 2000).forEach(function (k) { delete tape.seen[k]; });
    }
    var usd = btc * price;
    tape.queue.push({ ts: ts, btc: btc, price: price, usd: usd, buy: !!isBuy, venue: venue });
    if (isBuy) { tape.buyUsd += usd; tape.buyBtc += btc; }
    else { tape.sellUsd += usd; tape.sellBtc += btc; }
  }
  function pruneTape() {
    var cut = Date.now() / 1000 - 900;
    tape.queue.sort(function (a, b) { return a.ts - b.ts; });
    while (tape.queue.length && tape.queue[0].ts < cut) {
      var t = tape.queue.shift();
      if (t.buy) { tape.buyUsd -= t.usd; tape.buyBtc -= t.btc; }
      else { tape.sellUsd -= t.usd; tape.sellBtc -= t.btc; }
    }
    if (tape.queue.length > 5000) tape.queue.splice(0, tape.queue.length - 5000);
  }
  function jobTape() {
    var jobs = [
      jget('https://api.exchange.coinbase.com/products/BTC-USD/trades?limit=500', 4)
        .then(function (d) {
          (d || []).forEach(function (t) {
            addTrade('coinbase', t.trade_id, new Date(t.time).getTime() / 1000,
              num(t.size), num(t.price), t.side === 'sell');
          });
        }),
      jget('https://www.okx.com/api/v5/market/trades?instId=BTC-USDT-SWAP&limit=200', 4)
        .then(function (d) {
          (d.data || []).forEach(function (t) {
            addTrade('okx', t.tradeId, num(t.ts) / 1000, num(t.sz) * 0.01, num(t.px), t.side === 'buy');
          });
        }),
      jget('https://api.binance.us/api/v3/aggTrades?symbol=BTCUSD&limit=500', 4)
        .then(function (d) {
          (d || []).forEach(function (t) {
            addTrade('binance_us', t.a, t.T / 1000, num(t.q), num(t.p), !t.m);
          });
        })
    ];
    return Promise.all(jobs.map(function (p) { return p.catch(function () { return null; }); }))
      .then(function () {
        pruneTape();
        if (!tape.queue.length) throw new Error('no prints');
        var tot = tape.buyUsd + tape.sellUsd;
        var cvd = tape.buyBtc - tape.sellBtc;
        var imb = tot ? (tape.buyUsd - tape.sellUsd) / tot : 0;
        var nowS = Date.now() / 1000;
        var recent = tape.queue.filter(function (t) { return t.ts >= nowS - 180; });
        var rBuy = recent.filter(function (t) { return t.buy; })
          .reduce(function (s, t) { return s + t.usd; }, 0);
        var rSell = recent.filter(function (t) { return !t.buy; })
          .reduce(function (s, t) { return s + t.usd; }, 0);
        var rImb = (rBuy + rSell) ? (rBuy - rSell) / (rBuy + rSell) : 0;
        setFactor('tapeCvd', tanh((imb * 0.6 + rImb * 0.4) * 2.6),
          '15m CVD ' + (cvd >= 0 ? '+' : '−') + Math.abs(cvd).toFixed(2) + ' BTC · buys ' +
          fmtUsd(tape.buyUsd) + ' vs sells ' + fmtUsd(tape.sellUsd) +
          ' · last-3m imbalance ' + rImb.toFixed(2) + ' · ' + tape.queue.length +
          ' deduped prints (Coinbase/OKX perp/Binance US)');
        var whales = tape.queue.filter(function (t) { return t.usd >= 100000; });
        var wBuy = whales.filter(function (t) { return t.buy; })
          .reduce(function (s, t) { return s + t.usd; }, 0);
        var wSell = whales.filter(function (t) { return !t.buy; })
          .reduce(function (s, t) { return s + t.usd; }, 0);
        var sweep = null;
        for (var i = 0; i < tape.queue.length; i++) {
          var t0 = tape.queue[i], vol = 0, n = 0;
          for (var j = i; j < tape.queue.length && tape.queue[j].ts - t0.ts <= 2; j++) {
            if (tape.queue[j].buy === t0.buy) { vol += tape.queue[j].usd; n++; }
          }
          if (n >= 3 && vol >= 250000 && (!sweep || vol > sweep.vol)) {
            sweep = { buy: t0.buy, vol: vol, n: n, ts: t0.ts };
          }
        }
        var wImb = (wBuy + wSell) ? (wBuy - wSell) / (wBuy + wSell) : 0;
        setFactor('whaleSweep', tanh(wImb * 1.8 + (sweep ? (sweep.buy ? 0.25 : -0.25) : 0)),
          whales.length + ' whale prints ≥$100K (buy ' + fmtUsd(wBuy) + ' / sell ' +
          fmtUsd(wSell) + ')' + (sweep
            ? ' · latest sweep: ' + sweep.n + ' ' + (sweep.buy ? 'buy' : 'sell') +
              ' prints ' + fmtUsd(sweep.vol) + ' in ≤2s, ' + ageLabel(sweep.ts * 1000)
            : ' · no ≥$250K/2s sweep in window') + ' · watching is not acting');
        return footprint();
      }).catch(function () {
        unavailable('tapeCvd', 'No public tape answered.');
        unavailable('whaleSweep', 'Needs the tape.');
        unavailable('footprint', 'Needs the tape.');
      });
  }
  function footprint() {
    var buckets = {};
    return chunked(tape.queue.slice(), 400, function (t) {
      var k = Math.round(t.price / 25) * 25;
      var b = buckets[k] || (buckets[k] = { k: k, buy: 0, sell: 0 });
      if (t.buy) b.buy += t.usd; else b.sell += t.usd;
    }).then(function () {
      var rows = Object.values(buckets).sort(function (a, b) { return a.k - b.k; });
      if (!rows.length) throw new Error('empty');
      var poc = rows.reduce(function (best, r) {
        return (r.buy + r.sell) > (best.buy + best.sell) ? r : best; }, rows[0]);
      var spot = lastSpot || poc.k;
      var above = rows.filter(function (r) { return r.k > spot; });
      var below = rows.filter(function (r) { return r.k < spot; });
      var imbAt = function (list) {
        var b = list.reduce(function (s, r) { return s + r.buy; }, 0);
        var s2 = list.reduce(function (s, r) { return s + r.sell; }, 0);
        return (b + s2) ? (b - s2) / (b + s2) : 0;
      };
      var pocDist = spot ? (poc.k - spot) / spot * 100 : 0;
      var score = tanh(imbAt(rows) * 1.6 - tanh(pocDist / 0.2) * 0.35);
      var top = rows.slice().sort(function (a, b) {
        return (b.buy + b.sell) - (a.buy + a.sell); }).slice(0, 3)
        .map(function (r) {
          return fmtPx(r.k) + ' Δ' + fmtUsd(r.buy - r.sell);
        }).join(' · ');
      setFactor('footprint', score,
        '$25 buckets, 15m: POC ' + fmtPx(poc.k) + ' (' + fmtPct(pocDist) + ' vs spot) · ' +
        'delta above spot ' + imbAt(above).toFixed(2) + ', below ' + imbAt(below).toFixed(2) +
        ' · heaviest: ' + top);
    });
  }

  /* ---------- medium: perps funding / OI / liquidations / L-S -------- */
  var oiSamples = [];
  function jobPerps() {
    var venues = [];
    var jobs = [
      Promise.all([
        jget('https://www.okx.com/api/v5/public/funding-rate?instId=BTC-USDT-SWAP', 20),
        jget('https://www.okx.com/api/v5/public/open-interest?instId=BTC-USDT-SWAP', 20),
        jget('https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history?instId=BTC-USDT-SWAP&period=5m', 60)
      ]).then(function (r) {
        var f = (r[0].data || [{}])[0], o = (r[1].data || [{}])[0], h = r[2].data || [];
        var hist = function (i) { return h.length > i ? num(h[i][2]) : null; }; // [ts,oi,oiCcy,oiUsd]
        var nowOi = hist(0) || num(o.oiCcy);
        venues.push({ name: 'OKX', w: 0.35, funding8h: num(f.fundingRate) != null ? num(f.fundingRate) * 100 : null,
          premium: num(f.premium) != null ? num(f.premium) * 100 : null,
          oiUsd: num(o.oiUsd), oiBtc: nowOi,
          oi15: nowOi && hist(3) ? (nowOi - hist(3)) / hist(3) * 100 : null,
          oi1h: nowOi && hist(12) ? (nowOi - hist(12)) / hist(12) * 100 : null });
      }),
      jpost('https://api.hyperliquid.xyz/info', { type: 'metaAndAssetCtxs' }, 20)
        .then(function (d) {
          var idx = d[0].universe.findIndex(function (u) { return u.name === 'BTC'; });
          var c = d[1][idx]; if (!c) throw new Error('no BTC');
          var ethIdx = d[0].universe.findIndex(function (u) { return u.name === 'ETH'; });
          if (ethIdx >= 0 && d[1][ethIdx]) pushSample('eth', num(d[1][ethIdx].markPx));
          venues.push({ name: 'Hyperliquid', w: 0.25,
            funding8h: num(c.funding) != null ? num(c.funding) * 8 * 100 : null,
            premium: num(c.premium) != null ? num(c.premium) * 100 : null,
            oiUsd: num(c.openInterest) && num(c.markPx) ? num(c.openInterest) * num(c.markPx) : null,
            oiBtc: num(c.openInterest) });
        }),
      jget('https://www.deribit.com/api/v2/public/ticker?instrument_name=BTC-PERPETUAL', 20)
        .then(function (d) {
          var r = d.result || {};
          venues.push({ name: 'Deribit', w: 0.2,
            funding8h: num(r.funding_8h) != null ? num(r.funding_8h) * 100 : null,
            premium: num(r.mark_price) && num(r.index_price)
              ? (num(r.mark_price) - num(r.index_price)) / num(r.index_price) * 100 : null,
            oiUsd: num(r.open_interest) });
        }),
      jget('https://api.bybit.com/v5/market/tickers?category=linear&symbol=BTCUSDT', 20)
        .then(function (d) {
          var r = ((d.result || {}).list || [])[0] || {};
          venues.push({ name: 'Bybit', w: 0.2,
            funding8h: num(r.fundingRate) != null ? num(r.fundingRate) * 100 : null,
            premium: num(r.markPrice) && num(r.indexPrice)
              ? (num(r.markPrice) - num(r.indexPrice)) / num(r.indexPrice) * 100 : null,
            oiUsd: num(r.openInterestValue), oiBtc: num(r.openInterest) });
        })
    ];
    return Promise.all(jobs.map(function (p) { return p.catch(function () { return null; }); }))
      .then(function () {
        if (!venues.length) throw new Error('no perp venue');
        var wavg = function (key) {
          var parts = venues.filter(function (v) { return v[key] != null; });
          if (!parts.length) return null;
          return parts.reduce(function (s, v) { return s + v[key] * v.w; }, 0) /
            parts.reduce(function (s, v) { return s + v.w; }, 0);
        };
        var funding = wavg('funding8h'), premium = wavg('premium');
        var oiUsd = venues.reduce(function (s, v) { return s + (v.oiUsd || 0); }, 0);
        var names = venues.map(function (v) { return v.name; }).join('/');
        if (funding != null) {
          /* Crowded longs paying up = contrarian DOWN pressure, and the
             reverse when shorts pay. Baseline +0.01%/8h is neutral. */
          var crowd = tanh((funding - 0.01) / 0.03);
          setFactor('funding', -crowd * 0.8,
            venues.length + ' venues (' + names + ') funding ' + funding.toFixed(4) +
            '%/8h vs +0.01% baseline · premium ' + (premium == null ? '—' : fmtPct(premium, 3)) +
            ' · crowded side pays, scored contrarian');
        } else unavailable('funding', 'No venue reported funding.');
        var okx = venues.filter(function (v) { return v.name === 'OKX'; })[0] || {};
        oiSamples.push({ t: Date.now(), oiUsd: oiUsd });
        while (oiSamples.length && oiSamples[0].t < Date.now() - 2 * 3600e3) oiSamples.shift();
        var spotDir = 0;
        if (samples.btc.length > 4) {
          var a = samples.btc;
          spotDir = Math.sign(a[a.length - 1].v - a[Math.max(0, a.length - 12)].v);
        }
        if (okx.oi15 != null || okx.oi1h != null) {
          var oiScore = spotDir ? tanh(Math.abs(okx.oi1h || okx.oi15 || 0) / 0.8) * spotDir *
            ((okx.oi1h || 0) >= 0 ? 1 : -0.4) : 0;
          setFactor('openInterest', oiScore,
            'Aggregate OI ' + fmtUsd(oiUsd) + ' across ' + venues.length + ' venues · OKX OI ' +
            fmtPct(okx.oi15) + ' 15m, ' + fmtPct(okx.oi1h) + ' 1h' +
            (spotDir ? ' · rising OI behind the recent move confirms, falling = unwinding'
                     : ' · no recent spot direction sampled yet, scored 0'));
        } else {
          contextOnly('openInterest', 'Aggregate OI ' + fmtUsd(oiUsd) + ' across ' +
            venues.length + ' venues; OI history unavailable.');
        }
        return Promise.all([jobLiquidations(oiUsd), jobLongShort(), jobBasis()]);
      }).catch(function () {
        unavailable('funding', 'No perp venue answered.');
        unavailable('openInterest', 'No perp venue answered.');
        unavailable('liquidations', 'No perp venue answered.');
        unavailable('longShort', 'No perp venue answered.');
        unavailable('basis', 'No dated-futures venue answered.');
      });
  }
  function jobLiquidations(oiUsd) {
    return jget('https://www.okx.com/api/v5/public/liquidation-orders?instType=SWAP&instFamily=BTC-USDT&state=filled&limit=100', 20)
      .then(function (d) {
        var details = (((d.data || [{}])[0]) || {}).details || [];
        var nowS = Date.now() / 1000;
        var rows = details.map(function (x) {
          return { ts: num(x.ts) / 1000, side: x.posSide, usd: num(x.sz) * 0.01 * num(x.bkPx) };
        }).filter(function (r) { return isFinite(r.ts) && isFinite(r.usd); });
        var win = function (h) {
          var sel = rows.filter(function (r) { return r.ts >= nowS - h * 3600; });
          var longUsd = sel.filter(function (r) { return r.side === 'long'; })
            .reduce(function (s, r) { return s + r.usd; }, 0);
          var shortUsd = sel.filter(function (r) { return r.side === 'short'; })
            .reduce(function (s, r) { return s + r.usd; }, 0);
          return { n: sel.length, longUsd: longUsd, shortUsd: shortUsd, total: longUsd + shortUsd };
        };
        var w1 = win(1);
        var spot = lastSpot;
        var heat = '';
        if (spot && oiUsd) {
          /* Estimated magnet zones only: assumes leverage tiers cluster
             liquidation triggers at round distances. These are NOT
             observed orders, so they never score. */
          heat = ' · est. heatmap (assumed leverage tiers, not observed orders): ' +
            [0.5, 1, 2].map(function (p) {
              return '±' + p + '% ≈ ' + fmtUsd(oiUsd * (p === 0.5 ? 0.04 : p === 1 ? 0.07 : 0.11)) +
                ' at ' + fmtPx(spot * (1 - p / 100)) + '/' + fmtPx(spot * (1 + p / 100));
            }).join(', ');
        }
        if (!w1.total) {
          contextOnly('liquidations', 'No OKX BTC liquidations in the last hour' + heat + '.');
          return;
        }
        var imb = (w1.longUsd - w1.shortUsd) / w1.total;
        /* Longs flushed = capitulation fuel for a bounce; shorts flushed
           = squeeze fuel exhausted. Small, contrarian. */
        setFactor('liquidations', tanh(imb * 1.4) * 0.6,
          'OKX 1h liquidations ' + fmtUsd(w1.total) + ' (' + w1.n + ' orders): longs ' +
          fmtUsd(w1.longUsd) + ' vs shorts ' + fmtUsd(w1.shortUsd) +
          ' · imbalance ' + imb.toFixed(2) + heat);
      }).catch(function () {
        unavailable('liquidations', 'OKX liquidation-orders did not answer.');
      });
  }
  function jobLongShort() {
    var parts = [];
    var jobs = [
      jget('https://www.okx.com/api/v5/rubik/stat/contracts/long-short-account-ratio-contract?instId=BTC-USDT-SWAP&period=5m', 120)
        .then(function (d) {
          var row = (d.data || [])[0];
          if (row) parts.push({ name: 'OKX', ratio: num(row[1]) });
        }),
      jget('https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=BTCUSDT&period=5min&limit=1', 120)
        .then(function (d) {
          var row = ((d.result || {}).list || [])[0];
          if (row && num(row.sellRatio) > 0) {
            parts.push({ name: 'Bybit', ratio: num(row.buyRatio) / num(row.sellRatio) });
          }
        })
    ];
    return Promise.all(jobs.map(function (p) { return p.catch(function () { return null; }); }))
      .then(function () {
        parts = parts.filter(function (p) { return p.ratio > 0; });
        if (!parts.length) throw new Error('none');
        var ratio = parts.reduce(function (s, p) { return s + p.ratio; }, 0) / parts.length;
        setFactor('longShort', -tanh(Math.log(ratio) / 0.45) * 0.7,
          parts.map(function (p) { return p.name + ' ' + p.ratio.toFixed(2); }).join(' · ') +
          ' long/short accounts · crowd leaning ' + (ratio >= 1 ? 'long' : 'short') +
          ', scored contrarian');
      }).catch(function () {
        unavailable('longShort', 'OKX/Bybit account-ratio did not answer.');
      });
  }
  function jobBasis() {
    return jget('https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=BTC&kind=future', 120)
      .then(function (d) {
        var rows = (d.result || []).filter(function (r) {
          return r.instrument_name && r.instrument_name !== 'BTC-PERPETUAL' &&
            num(r.mark_price) > 0 && num(r.underlying_price) > 0;
        });
        if (!rows.length) throw new Error('no dated futures');
        var parseExp = function (name) {
          var m = name.match(/BTC-(\d{1,2})([A-Z]{3})(\d{2})/);
          if (!m) return null;
          var months = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5,
            JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
          return Date.UTC(2000 + (+m[3]), months[m[2]], +m[1], 8);
        };
        var dated = rows.map(function (r) {
          return { name: r.instrument_name, mark: num(r.mark_price),
            index: num(r.underlying_price), exp: parseExp(r.instrument_name),
            oi: num(r.open_interest) || 0 };
        }).filter(function (r) { return r.exp && r.exp > Date.now(); })
          .sort(function (a, b) { return a.exp - b.exp; });
        if (!dated.length) throw new Error('no future expiry');
        var front = dated[0];
        var days = Math.max((front.exp - Date.now()) / 86400e3, 0.04);
        var basisPct = (front.mark - front.index) / front.index * 100;
        var ann = basisPct * 365 / days;
        setFactor('basis', tanh(ann / 18) * 0.6,
          'Deribit ' + front.name + ' basis ' + fmtPct(basisPct, 3) + ' (' + fmtPct(ann, 1) +
          ' annualized, ' + days.toFixed(1) + 'd to expiry, OI ' + fmtUsd(front.oi) +
          ') · contango = leveraged long demand, backwardation = stress');
      }).catch(function () {
        unavailable('basis', 'Deribit dated futures did not answer.');
      });
  }

  /* ---------- medium: candles → anchored VWAP, sessions, ETH --------- */
  function coinbaseCandles(product, granularity, hours) {
    var end = new Date(), start = new Date(Date.now() - hours * 3600e3);
    return jget('https://api.exchange.coinbase.com/products/' + product +
      '/candles?granularity=' + granularity + '&start=' + start.toISOString() +
      '&end=' + end.toISOString(), 60).then(function (raw) {
      return (raw || []).map(function (c) {
        return { ts: c[0], low: c[1], high: c[2], open: c[3], close: c[4], volume: c[5] };
      }).filter(function (c) { return c.close > 0; }).sort(function (a, b) { return a.ts - b.ts; });
    });
  }
  function vwapOf(candles) {
    var pv = 0, vol = 0;
    candles.forEach(function (c) {
      pv += ((c.high + c.low + c.close) / 3) * c.volume; vol += c.volume;
    });
    return vol ? pv / vol : null;
  }
  var realizedVolAnn = null;
  function jobStructure() {
    return Promise.all([
      coinbaseCandles('BTC-USD', 60, 26).catch(function () { return null; }),
      coinbaseCandles('BTC-USD', 3600, 72).catch(function () { return null; }),
      coinbaseCandles('ETH-USD', 900, 8).catch(function () { return null; }),
      coinbaseCandles('BTC-USD', 900, 8).catch(function () { return null; })
    ]).then(function (r) {
      var m1 = r[0], h1 = r[1], eth15 = r[2], btc15 = r[3];
      if (btc15 && btc15.length > 8) {
        var rets = [];
        for (var i = 1; i < btc15.length; i++) rets.push(Math.log(btc15[i].close / btc15[i - 1].close));
        var mean = rets.reduce(function (a, b) { return a + b; }, 0) / rets.length;
        var sd = Math.sqrt(rets.reduce(function (a, x) { return a + (x - mean) * (x - mean); }, 0) / rets.length);
        realizedVolAnn = sd * Math.sqrt(96 * 365) * 100;
      }
      if (m1 && m1.length > 30) {
        var spot = lastSpot || m1[m1.length - 1].close;
        var nowS = Date.now() / 1000;
        var dayStart = Math.floor(nowS / 86400) * 86400;
        var winStart = windowStartS();
        var last4h = m1.filter(function (c) { return c.ts >= nowS - 4 * 3600; });
        var swingLow = last4h.reduce(function (b, c) { return c.low < b.low ? c : b; }, last4h[0]);
        var swingHigh = last4h.reduce(function (b, c) { return c.high > b.high ? c : b; }, last4h[0]);
        var anchors = [
          ['UTC day', m1.filter(function (c) { return c.ts >= dayStart; })],
          ['window open', m1.filter(function (c) { return c.ts >= winStart; })],
          ['4h swing low', m1.filter(function (c) { return c.ts >= swingLow.ts; })],
          ['4h swing high', m1.filter(function (c) { return c.ts >= swingHigh.ts; })]
        ].map(function (a) { return { name: a[0], vwap: vwapOf(a[1]), n: a[1].length }; })
          .filter(function (a) { return a.vwap && a.n >= 3; });
        if (anchors.length) {
          var devs = anchors.map(function (a) { return (spot - a.vwap) / a.vwap * 100; });
          var avgDev = devs.reduce(function (a, b) { return a + b; }, 0) / devs.length;
          var above = devs.filter(function (d) { return d > 0; }).length;
          setFactor('anchoredVwap', tanh(avgDev / 0.18) * 0.85,
            anchors.map(function (a, i) {
              return a.name + ' VWAP ' + fmtPx(a.vwap) + ' (' + fmtPct(devs[i]) + ')';
            }).join(' · ') + ' · spot above ' + above + '/' + anchors.length + ' anchors');
        } else unavailable('anchoredVwap', 'Not enough 1m candles for anchors.');
      } else unavailable('anchoredVwap', 'Coinbase 1m candles did not answer.');
      if (h1 && h1.length > 24) {
        var sessions = [['Asia', 0, 8], ['Europe', 7, 16], ['US', 13, 21]];
        var hourUTC = new Date().getUTCHours();
        var spot2 = lastSpot || h1[h1.length - 1].close;
        var parts = [], scoreParts = [];
        sessions.forEach(function (s) {
          var today = h1.filter(function (c) {
            var d = new Date(c.ts * 1000), h = d.getUTCHours();
            return Date.now() / 1000 - c.ts < 30 * 3600 && h >= s[1] && h < s[2];
          });
          if (!today.length) return;
          var hi = Math.max.apply(null, today.map(function (c) { return c.high; }));
          var lo = Math.min.apply(null, today.map(function (c) { return c.low; }));
          var pos = hi > lo ? (spot2 - lo) / (hi - lo) : 0.5;
          var active = hourUTC >= s[1] && hourUTC < s[2];
          parts.push(s[0] + (active ? ' (live)' : '') + ' ' + fmtPx(lo) + '–' + fmtPx(hi) +
            ' · spot at ' + Math.round(clamp(pos, 0, 1) * 100) + '% of range');
          if (active) scoreParts.push(tanh((pos - 0.5) * 2.4));
          if (spot2 > hi) scoreParts.push(0.5);
          if (spot2 < lo) scoreParts.push(-0.5);
        });
        var sScore = scoreParts.length
          ? scoreParts.reduce(function (a, b) { return a + b; }, 0) / scoreParts.length : 0;
        setFactor('sessionRanges', clamp(sScore, -1, 1) * 0.7,
          parts.join(' · ') + ' · UTC session clocks; range position + breakouts, small weight');
      } else unavailable('sessionRanges', 'Coinbase hourly candles did not answer.');
      if (eth15 && btc15 && eth15.length > 4 && btc15.length > 4) {
        var ret = function (c, bars) {
          var a = c[c.length - 1 - bars], b = c[c.length - 1];
          return a && b ? (b.close - a.close) / a.close * 100 : null;
        };
        var eth1h = ret(eth15, 4), btc1h = ret(btc15, 4);
        var eth4h = ret(eth15, Math.min(16, eth15.length - 1));
        var btc4h = ret(btc15, Math.min(16, btc15.length - 1));
        pushSample('eth', eth15[eth15.length - 1].close);
        var rel = (eth1h != null && btc1h != null) ? eth1h - btc1h : 0;
        setFactor('eth', tanh(((eth1h || 0) * 0.7 + rel * 0.6) / 0.55) * 0.85,
          'ETH ' + fmtPct(eth1h) + ' 1h / ' + fmtPct(eth4h) + ' 4h vs BTC ' +
          fmtPct(btc1h) + ' / ' + fmtPct(btc4h) + ' · relative strength ' + fmtPct(rel) +
          ' · ETH often leads risk turns');
      } else unavailable('eth', 'Coinbase ETH/BTC 15m candles did not answer.');
      return jobLeadLag();
    });
  }
  function jobLeadLag() {
    var btcR = returnsOf(samples.btc), ethR = returnsOf(samples.eth);
    var polyR = returnsOf(samples.poly), kalR = returnsOf(samples.kalshi);
    var pairs = [];
    if (btcR.length >= 24 && ethR.length >= 24) pairs.push(['ETH→BTC', ethR, btcR]);
    if (polyR.length >= 24 && kalR.length >= 24) pairs.push(['Polymarket→market', polyR, kalR]);
    if (polyR.length >= 24 && btcR.length >= 24) pairs.push(['Polymarket→BTC', polyR, btcR]);
    if (!pairs.length) {
      unavailable('leadLag', 'Collecting device samples while open (' +
        Math.min(btcR.length, 24) + '/24 BTC, ' + Math.min(ethR.length, 24) +
        '/24 ETH, ' + Math.min(polyR.length, 24) + '/24 Polymarket) — never backfilled.');
      return Promise.resolve();
    }
    return Promise.all(pairs.map(function (p) {
      var n = Math.min(p[1].length, p[2].length, 240);
      return runWorker('corr', { a: p[1].slice(-n), b: p[2].slice(-n) })
        .then(function (rows) { return { name: p[0], rows: rows }; })
        .catch(function () { return null; });
    })).then(function (results) {
      results = results.filter(Boolean);
      if (!results.length) throw new Error('worker');
      var detail = results.map(function (r) {
        var best = r.rows.filter(function (x) { return x.r != null; })
          .sort(function (a, b) { return Math.abs(b.r) - Math.abs(a.r); })[0];
        return best ? r.name + ' best lag ' + best.lag + ' steps r=' + best.r.toFixed(2) +
          ' (n=' + best.n + ')' : r.name + ' insufficient';
      }).join(' · ');
      contextOnly('leadLag', detail + ' · device-sampled while open; correlation is not a trade signal.');
    }).catch(function () {
      unavailable('leadLag', 'Correlation worker unavailable on this device.');
    });
  }

  /* ---------- slow: Deribit options gamma / max pain / vol ----------- */
  function jobOptions() {
    return jget('https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=BTC&kind=option', 240)
      .then(function (d) {
        var rows = (d.result || []).map(function (r) {
          var m = String(r.instrument_name || '').match(/BTC-(\d{1,2})([A-Z]{3})(\d{2})-(\d+)-([CP])/);
          if (!m) return null;
          var months = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5,
            JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
          return { exp: Date.UTC(2000 + (+m[3]), months[m[2]], +m[1], 8),
            k: +m[4], type: m[5], oi: num(r.open_interest) || 0,
            iv: num(r.mark_iv) ? num(r.mark_iv) / 100 : null,
            underlying: num(r.underlying_price) };
        }).filter(function (r) { return r && r.oi > 0; });
        if (!rows.length) throw new Error('empty chain');
        var spot = lastSpot || rows[0].underlying;
        if (!spot) throw new Error('no spot');
        var payload = { rows: rows.map(function (r) {
          return { exp: r.exp, k: r.k, type: r.type, oi: r.oi, iv: r.iv };
        }), spot: spot, now: Date.now() };
        return runWorker('options', payload).catch(function () {
          return optionsFallback(payload);
        }).then(function (res) {
          var hours = Math.max((res.expiry - Date.now()) / 3600e3, 0);
          var expLabel = new Date(res.expiry).toLocaleDateString([], { month: 'short', day: 'numeric' }) +
            ' (' + (hours < 48 ? hours.toFixed(1) + 'h' : (hours / 24).toFixed(1) + 'd') + ')';
          var painDist = (res.maxPain - spot) / spot * 100;
          var pinWeight = hours < 24 ? clamp(1 - hours / 24, 0.15, 1) : 0;
          setFactor('maxPain', tanh(painDist / 1.2) * pinWeight * 0.7,
            'Nearest expiry ' + expLabel + ' · max pain ' + fmtPx(res.maxPain) + ' (' +
            fmtPct(painDist) + ' vs spot) · OI ' + Math.round(res.totOi).toLocaleString() +
            ' BTC (calls ' + Math.round(res.callOi).toLocaleString() + ' / puts ' +
            Math.round(res.putOi).toLocaleString() + ', 8h-delayed OI)' +
            (hours >= 24 ? ' · expiry >24h away, pin pull scored 0' : ' · pin pull active into expiry'));
          var flipTxt = res.gammaFlip ? fmtPx(res.gammaFlip) : 'none in chain';
          contextOnly('gamma',
            'Gross gamma ≈ ' + fmtUsd(res.grossGamma) + ' per 1% move · signed (dealer-short-call ' +
            'assumption) ' + fmtUsd(res.netGamma) + ' · flip strike ' + flipTxt +
            ' · ' + res.strikes + ' strikes, expiry ' + expLabel +
            '. Dealer positioning is assumed, not observed.');
          var atm = res.atmIv ? res.atmIv * 100 : null;
          var skew = (res.putIv && res.callIv) ? (res.putIv - res.callIv) * 100 : null;
          var ivScore = 0;
          if (atm && realizedVolAnn) ivScore = -tanh((atm - realizedVolAnn) / 25) * 0.35;
          setFactor('volSkew', ivScore,
            'ATM IV ' + (atm ? atm.toFixed(1) + '%' : '—') +
            (realizedVolAnn ? ' vs realized ' + realizedVolAnn.toFixed(1) + '% (15m candles, ann.)' : '') +
            ' · 10%-moneyness put−call skew ' + (skew == null ? '—' : fmtPct(skew, 1).replace('%', ' vol pts')) +
            ' · expiry ' + expLabel + '; skew shown, not scored (fear vs hedge demand is ambiguous)');
        });
      }).catch(function () {
        unavailable('gamma', 'Deribit options chain did not answer.');
        unavailable('maxPain', 'Deribit options chain did not answer.');
        unavailable('volSkew', 'Deribit options chain did not answer.');
      });
  }
  function optionsFallback(payload) {
    /* Same math as the worker, chunked on the main thread. */
    var rows = payload.rows, spot = payload.spot, now = payload.now;
    var exps = {};
    rows.forEach(function (r) { (exps[r.exp] = exps[r.exp] || []).push(r); });
    var keys = Object.keys(exps).map(Number).filter(function (t) { return t > now; })
      .sort(function (a, b) { return a - b; });
    if (!keys.length) return Promise.reject(new Error('no expiry'));
    var exp = keys[0], chain = exps[exp], strikes = {};
    chain.forEach(function (r) {
      var s = strikes[r.k] || (strikes[r.k] = { k: r.k, c: 0, p: 0 });
      if (r.type === 'C') s.c += r.oi; else s.p += r.oi;
    });
    var ks = Object.keys(strikes).map(Number).sort(function (a, b) { return a - b; });
    var pain = null, best = Infinity;
    return chunked(ks, 24, function (S) {
      var tot = 0;
      ks.forEach(function (k) {
        var s = strikes[k];
        tot += s.c * Math.max(0, S - k) + s.p * Math.max(0, k - S);
      });
      if (tot < best) { best = tot; pain = S; }
    }).then(function () {
      var atm = null, bd = Infinity, putIv = null, callIv = null;
      var totOi = 0, callOi = 0, putOi = 0;
      chain.forEach(function (r) {
        totOi += r.oi;
        if (r.type === 'C') callOi += r.oi; else putOi += r.oi;
        if (!r.iv) return;
        if (Math.abs(r.k - spot) < bd) { bd = Math.abs(r.k - spot); atm = r.iv; }
        if (r.type === 'P' && Math.abs(r.k - spot * 0.9) < spot * 0.03) putIv = r.iv;
        if (r.type === 'C' && Math.abs(r.k - spot * 1.1) < spot * 0.03) callIv = r.iv;
      });
      var T = Math.max((exp - now) / 1000 / 31536000, 1 / 8760);
      var gross = 0, net = 0, flip = null, prevNet = null;
      ks.forEach(function (k) {
        var st = strikes[k], iv = 0.6;
        chain.forEach(function (r) { if (r.k === k && r.iv) iv = r.iv; });
        var d1 = (Math.log(spot / k) + 0.5 * iv * iv * T) / (iv * Math.sqrt(T));
        var g = Math.exp(-d1 * d1 / 2) / Math.sqrt(2 * Math.PI) / (spot * iv * Math.sqrt(T));
        var dg = g * spot * spot * 0.01;
        gross += dg * (st.c + st.p);
        var signed = dg * (st.p - st.c); net += signed;
        if (prevNet !== null && ((prevNet < 0 && signed >= 0) || (prevNet > 0 && signed <= 0))) flip = k;
        prevNet = signed;
      });
      return { expiry: exp, maxPain: pain, grossGamma: gross, netGamma: net, gammaFlip: flip,
        atmIv: atm, putIv: putIv, callIv: callIv, totOi: totOi, callOi: callOi,
        putOi: putOi, strikes: ks.length };
    });
  }

  /* ---------- slow: cross-asset -------------------------------------- */
  var dominanceHist = [];
  try { dominanceHist = JSON.parse(localStorage.getItem('prophetDiDominanceV1') || '[]'); } catch (e) {}
  function stooqLast(symbol) {
    return tget('https://stooq.com/q/l/?s=' + symbol + '&f=sd2t2ohlcv&h&e=csv', 900)
      .then(function (csv) {
        var lines = String(csv).trim().split(/\r?\n/);
        if (lines.length < 2 || lines[0].indexOf('Symbol') < 0) throw new Error('not csv');
        var cols = lines[1].split(',');
        var close = num(cols[6]), open = num(cols[3]);
        if (!close) throw new Error('no close');
        return { close: close, open: open, date: cols[1] };
      });
  }
  function jobCross() {
    var jobs = [
      jget('https://api.coingecko.com/api/v3/global', 600).then(function (d) {
        var g = d.data || {}, pct = g.market_cap_percentage || {};
        var dom = num(pct.btc), ethDom = num(pct.eth);
        if (dom == null) throw new Error('no dominance');
        var now = Date.now();
        if (!dominanceHist.length || now - dominanceHist[dominanceHist.length - 1].t > 3600e3) {
          dominanceHist.push({ t: now, v: dom });
          dominanceHist = dominanceHist.filter(function (p) { return p.t > now - 14 * 86400e3; });
          try { localStorage.setItem('prophetDiDominanceV1', JSON.stringify(dominanceHist)); } catch (e) {}
        }
        var dayAgo = dominanceHist.filter(function (p) { return p.t <= now - 20 * 3600e3; }).pop();
        var trend = dayAgo ? dom - dayAgo.v : null;
        setFactor('dominance', trend == null ? 0 : tanh(trend / 0.6) * 0.4,
          'BTC dominance ' + dom.toFixed(2) + '% · ETH ' + (ethDom ? ethDom.toFixed(2) + '%' : '—') +
          ' · total mcap ' + fmtUsd(num((g.total_market_cap || {}).usd)) +
          (trend == null ? ' · trend collecting on this device, level scored 0'
                         : ' · 24h trend ' + fmtPct(trend).replace('%', ' pts')) +
          ' · powered by CoinGecko');
      }).catch(function () {
        unavailable('dominance', 'CoinGecko global did not answer (keyless tier is rate-limited).');
      }),
      Promise.all([
        jget('https://api.exchange.coinbase.com/products/PAXG-USD/stats', 600)
          .then(function (d) { return { last: num(d.last), open: num(d.open) }; })
          .catch(function () { return null; }),
        stooqLast('gc.f').catch(function () { return null; }),
        stooqLast('cl.f').catch(function () { return null; })
      ]).then(function (r) {
        var paxg = r[0], gold = r[1], oil = r[2], parts = [], score = 0, n = 0;
        if (gold) {
          var gChg = gold.open ? (gold.close - gold.open) / gold.open * 100 : null;
          parts.push('gold futures ' + fmtPx(gold.close) + ' (' + fmtPct(gChg) + ' session, Stooq)');
          if (gChg != null) { score += tanh(gChg / 1.2) * 0.3; n++; }
        } else if (paxg && paxg.last) {
          var pChg = paxg.open ? (paxg.last - paxg.open) / paxg.open * 100 : null;
          parts.push('gold proxy PAXG ' + fmtPx(paxg.last) + ' (' + fmtPct(pChg) + ' 24h, Coinbase)');
          if (pChg != null) { score += tanh(pChg / 1.2) * 0.3; n++; }
        }
        if (oil) {
          var oChg = oil.open ? (oil.close - oil.open) / oil.open * 100 : null;
          parts.push('WTI oil ' + fmtPx(oil.close) + ' (' + fmtPct(oChg) + ' session, Stooq)');
          if (oChg != null) { score += tanh(oChg / 2.5) * 0.2; n++; }
        } else parts.push('oil unavailable (no public no-key CORS quote answered)');
        if (!parts.length || (!gold && !paxg && !oil)) throw new Error('none');
        setFactor('goldOil', n ? score : 0, parts.join(' · ') +
          ' · risk-asset context, small weight');
      }).catch(function () {
        unavailable('goldOil', 'Gold/oil quotes did not answer.');
      }),
      jobMacro()
    ];
    return Promise.all(jobs);
  }
  function fredSeries(id) {
    return tget('https://fred.stlouisfed.org/graph/fredgraph.csv?id=' + id, 21600)
      .then(function (csv) {
        var lines = String(csv).trim().split(/\r?\n/).slice(1)
          .map(function (l) { var p = l.split(','); return { date: p[0], v: num(p[1]) }; })
          .filter(function (r) { return r.v != null; });
        if (lines.length < 2) throw new Error('short series');
        return { id: id, last: lines[lines.length - 1], prev: lines[lines.length - 2],
          weekAgo: lines[Math.max(0, lines.length - 6)] };
      });
  }
  function jobMacro() {
    return Promise.all([
      fredSeries('DTWEXBGS').catch(function () { return null; }),
      fredSeries('DGS10').catch(function () { return null; }),
      fredSeries('VIXCLS').catch(function () { return null; })
    ]).then(function (r) {
      var dxy = r[0], y10 = r[1], vix = r[2], parts = [], score = 0;
      var chg = function (s) { return s && s.weekAgo.v ? (s.last.v - s.weekAgo.v) / s.weekAgo.v * 100 : null; };
      if (dxy) { parts.push('broad dollar ' + dxy.last.v.toFixed(2) + ' (' + fmtPct(chg(dxy)) + ' wk)'); score -= tanh(chg(dxy) / 0.8) * 0.45; }
      if (y10) { parts.push('10y yield ' + y10.last.v.toFixed(2) + '% (' + fmtPct(chg(y10)) + ' wk)'); score -= tanh(chg(y10) / 6) * 0.3; }
      if (vix) { parts.push('VIX ' + vix.last.v.toFixed(1) + ' (' + fmtPct(chg(vix)) + ' wk)'); score -= tanh(chg(vix) / 18) * 0.35; }
      if (!parts.length) throw new Error('none');
      var asOf = (dxy || y10 || vix).last.date;
      setFactor('macro', clamp(score, -1, 1),
        parts.join(' · ') + ' · FRED daily, as of ' + asOf +
        ' · stronger dollar/yields/vol = BTC headwind');
    }).catch(function () {
      unavailable('macro', 'FRED public CSV did not answer.');
    });
  }

  /* ---------- slow: COT, sentiment, social, news --------------------- */
  function jobSentiment() {
    var cotUrl = 'https://publicreporting.cftc.gov/resource/gpe5-46if.json?' +
      'cftc_contract_market_code=133741&$order=report_date_as_yyyy_mm_dd%20DESC&$limit=4&' +
      '$select=report_date_as_yyyy_mm_dd,open_interest_all,lev_money_positions_long_all,' +
      'lev_money_positions_short_all,asset_mgr_positions_long_all,asset_mgr_positions_short_all';
    var jobs = [
      jget(cotUrl, 21600).then(function (rows) {
        if (!rows || !rows.length) throw new Error('empty');
        var r = rows[0], prev = rows[1] || r;
        var oi = num(r.open_interest_all);
        var levNet = num(r.lev_money_positions_long_all) - num(r.lev_money_positions_short_all);
        var levPrev = num(prev.lev_money_positions_long_all) - num(prev.lev_money_positions_short_all);
        var amNet = num(r.asset_mgr_positions_long_all) - num(r.asset_mgr_positions_short_all);
        if (!oi || !isFinite(levNet)) throw new Error('bad row');
        var levPct = levNet / oi * 100, amPct = amNet / oi * 100;
        var levChange = (levNet - levPrev) * 5; // 5 BTC per contract
        setFactor('cot', clamp(-tanh(levPct / 28) * 0.55 + tanh(amPct / 40) * 0.35, -1, 1),
          'CME BTC futures COT ' + String(r.report_date_as_yyyy_mm_dd).slice(0, 10) +
          ' (weekly, lagged): leveraged funds net ' + Math.round(levNet).toLocaleString() +
          ' contracts (' + levPct.toFixed(1) + '% of OI, wk change ' +
          (levChange >= 0 ? '+' : '−') + Math.abs(Math.round(levChange)).toLocaleString() + ' BTC)' +
          ' · asset managers net ' + Math.round(amNet).toLocaleString() +
          ' (' + amPct.toFixed(1) + '% of OI) · lev crowd scored contrarian, AM trend followed');
      }).catch(function () {
        unavailable('cot', 'CFTC public COT (Socrata) did not answer.');
      }),
      jget('https://api.alternative.me/fng/?limit=8', 21600).then(function (d) {
        var rows = d.data || [];
        if (!rows.length) throw new Error('empty');
        var v = num(rows[0].value), wk = num(rows[rows.length - 1].value);
        setFactor('fearGreed', -tanh((v - 50) / 38) * 0.45,
          'Fear & Greed ' + v + ' (' + esc(rows[0].value_classification || '') + ')' +
          (wk != null ? ' · 7d ago ' + wk : '') +
          ' · daily index, extremes scored contrarian, small weight');
      }).catch(function () {
        unavailable('fearGreed', 'alternative.me did not answer.');
      }),
      Promise.all([
        jget('https://hn.algolia.com/api/v1/search_by_date?query=bitcoin&tags=story&hitsPerPage=50', 900)
          .then(function (d) {
            var cut = Date.now() / 1000 - 6 * 3600;
            return (d.hits || []).filter(function (h) { return h.created_at_i >= cut; }).length;
          }).catch(function () { return null; }),
        jget('https://mastodon.social/api/v1/timelines/tag/bitcoin?limit=40', 900)
          .then(function (d) {
            var cut = Date.now() - 6 * 3600e3;
            return (d || []).filter(function (p) { return new Date(p.created_at) >= cut; }).length;
          }).catch(function () { return null; }),
        tget('https://trends.google.com/trending/rss?geo=US', 1800)
          .then(function (xml) {
            var titles = String(xml).match(/<title>([^<]+)<\/title>/g) || [];
            var hit = titles.filter(function (t) { return /bitcoin|crypto|btc/i.test(t); });
            return hit.length ? hit[0].replace(/<\/?title>/g, '') : '';
          }).catch(function () { return null; })
      ]).then(function (r) {
        var hn = r[0], masto = r[1], trend = r[2], parts = [];
        if (hn != null) parts.push('Hacker News bitcoin stories (6h): ' + hn);
        if (masto != null) parts.push('Mastodon #bitcoin posts (6h, capped sample): ' + masto);
        if (trend) parts.push('Google Trends US is carrying “' + trend + '”');
        else if (trend === '') parts.push('no bitcoin term in Google Trends US top list');
        if (!parts.length) throw new Error('none');
        contextOnly('socialTrends', parts.join(' · ') +
          '. Attention is not direction; X/Reddit have no public no-key route here.');
      }).catch(function () {
        unavailable('socialTrends', 'Public social/trends endpoints did not answer.');
      }),
      jget('https://api.gdeltproject.org/api/v2/doc/doc?query=bitcoin&mode=ArtList&maxrecords=25&format=json&timespan=6h&sort=datedesc', 900)
        .then(function (d) {
          var arts = d.articles || [];
          if (!arts.length) throw new Error('empty');
          var tones = arts.map(function (a) { return num(a.tone); })
            .filter(function (t) { return t != null; });
          var avgTone = tones.length
            ? tones.reduce(function (a, b) { return a + b; }, 0) / tones.length : null;
          var heads = arts.slice(0, 3).map(function (a) {
            return '“' + String(a.title || '').slice(0, 90) + '” (' + (a.domain || 'news') + ')';
          }).join(' · ');
          if (avgTone == null) {
            contextOnly('news', arts.length + ' bitcoin articles in 6h (GDELT), no tone field returned. ' + heads);
          } else {
            setFactor('news', tanh(avgTone / 4) * 0.5,
              arts.length + ' bitcoin articles in 6h (GDELT) · avg tone ' + avgTone.toFixed(2) +
              ' · ' + heads);
          }
        }).catch(function () {
          unavailable('news', 'GDELT public news API did not answer.');
        })
    ];
    return Promise.all(jobs);
  }

  /* ---------- glacial: on-chain, mining, stablecoins, borrow --------- */
  function jobOnchain() {
    var jobs = [
      jget('https://api.blockchain.info/charts/n-unique-addresses?timespan=60days&format=json&sampled=true', 21600)
        .then(function (d) {
          var vals = (d.values || []).filter(function (v) { return num(v.y) > 0; });
          if (vals.length < 14) throw new Error('short');
          var last7 = vals.slice(-7), prior30 = vals.slice(-37, -7);
          var avg = function (a) { return a.reduce(function (s, v) { return s + num(v.y); }, 0) / a.length; };
          var a7 = avg(last7), a30 = avg(prior30.length ? prior30 : vals.slice(0, -7));
          var chg = (a7 - a30) / a30 * 100;
          setFactor('activeAddr', tanh(chg / 9) * 0.5,
            'Active addresses 7d avg ' + Math.round(a7).toLocaleString() + ' vs prior-30d ' +
            Math.round(a30).toLocaleString() + ' (' + fmtPct(chg) + ', Blockchain.com charts, daily)');
        }).catch(function () {
          unavailable('activeAddr', 'Blockchain.com charts did not answer.');
        }),
      Promise.all([
        jget('https://mempool.space/api/v1/mining/hashrate/1m', 3600),
        jget('https://mempool.space/api/v1/difficulty-adjustment', 3600).catch(function () { return null; }),
        jget('https://mempool.space/api/v1/mining/reward-stats/144', 3600).catch(function () { return null; }),
        jget('https://mempool.space/api/v1/fees/recommended', 900).catch(function () { return null; })
      ]).then(function (r) {
        var hr = r[0], diff = r[1], rewards = r[2], fees = r[3];
        var series = (hr.hashrates || []).filter(function (p) { return num(p.avgHashrate) > 0; });
        var current = num(hr.currentHashrate);
        if (!current && series.length) current = num(series[series.length - 1].avgHashrate);
        if (!current) throw new Error('no hashrate');
        var weekAgo = series.length > 7 ? num(series[series.length - 8].avgHashrate) : null;
        var hrChg = weekAgo ? (current - weekAgo) / weekAgo * 100 : null;
        var hashprice = null;
        if (rewards && lastSpot) {
          var dailyBtc = (num(rewards.totalReward) || 0) / 1e8; // last 144 blocks ≈ 1 day
          if (dailyBtc > 0) hashprice = dailyBtc * lastSpot / (current / 1e15);
        }
        setFactor('mining', hrChg == null ? 0 : tanh(hrChg / 6) * 0.4,
          'Hashrate ' + (current / 1e18).toFixed(1) + ' EH/s' +
          (hrChg != null ? ' (' + fmtPct(hrChg) + ' wk)' : '') +
          (hashprice ? ' · hashprice ≈ $' + hashprice.toFixed(0) + '/PH/day (subsidy+fees, 144 blocks)' : '') +
          (diff && num(diff.difficultyChange) != null
            ? ' · next difficulty ' + fmtPct(num(diff.difficultyChange)) + ' est.' : '') +
          (fees && num(fees.fastestFee) != null ? ' · fastest fee ' + fees.fastestFee + ' sat/vB' : '') +
          ' · mempool.space, slow-moving context');
      }).catch(function () {
        unavailable('mining', 'mempool.space mining API did not answer.');
      }),
      jget('https://stablecoins.llama.fi/stablecoincharts/all', 21600).then(function (rows) {
        var vals = (rows || []).map(function (r) {
          var tc = r.totalCirculatingUSD || r.totalCirculating || {};
          return { date: num(r.date), v: num(tc.peggedUSD) };
        }).filter(function (r) { return r.v > 0; });
        if (vals.length < 31) throw new Error('short');
        var last = vals[vals.length - 1];
        var d7 = vals[vals.length - 8], d30 = vals[vals.length - 31];
        var chg7 = (last.v - d7.v) / d7.v * 100, chg30 = (last.v - d30.v) / d30.v * 100;
        setFactor('stablecoin', tanh((chg7 * 1.4 + chg30 * 0.6) / 1.1) * 0.65,
          'Stablecoin supply ' + fmtUsd(last.v) + ' · ' + fmtPct(chg7) + ' 7d, ' +
          fmtPct(chg30) + ' 30d (DefiLlama) · expanding supply = dry powder');
      }).catch(function () {
        unavailable('stablecoin', 'DefiLlama stablecoins did not answer.');
      }),
      jget('https://www.okx.com/api/v5/rubik/stat/margin/loan-ratio?ccy=BTC&period=5m', 600)
        .then(function (d) {
          var rows = d.data || [];
          if (!rows.length) throw new Error('empty');
          var ratio = num(rows[0][1]);
          var dayAgo = rows.length > 288 ? num(rows[288][1]) : null;
          contextOnly('borrow',
            'OKX margin loan ratio (BTC borrowed ÷ USDT borrowed) ' +
            (ratio != null ? ratio.toFixed(3) : '—') +
            (dayAgo ? ' · 24h ago ' + dayAgo.toFixed(3) : '') +
            '. Borrow demand can be shorting or leveraged-long collateral — ambiguous.');
        }).catch(function () {
          unavailable('borrow', 'OKX margin loan-ratio did not answer.');
        })
    ];
    return Promise.all(jobs);
  }
  function jobUnavailableStatics() {
    unavailable('cmeBasis', 'CME delayed quotes have no public no-key CORS route; ' +
      'Deribit dated-futures basis above is the labeled substitute, not CME.');
    unavailable('soprMvrv', 'SOPR/MVRV need a keyed or non-commercial-licensed source ' +
      '(Glassnode/BGeometrics key, Coin Metrics community is CC BY-NC) — not used in a paid tier.');
    unavailable('etfFlows', 'Spot-ETF net flows have no public no-key CORS feed ' +
      '(issuer/Farside pages block cross-origin reads).');
    unavailable('exchangeFlows', 'Exchange net flows need a keyed or non-commercial-licensed ' +
      'on-chain source — not used in a paid tier.');
    return Promise.resolve();
  }

  /* ---------- scheduler: tiered, visible-only, jittered -------------- */
  var JOBS = [
    { id: 'polymarket', every: 6, tier: 'fast', fn: jobPolymarket },
    { id: 'kalshiDepth', every: 6, tier: 'fast', fn: jobKalshiDepth },
    { id: 'books', every: 6, tier: 'fast', fn: jobBooks },
    { id: 'tape', every: 6, tier: 'fast', fn: jobTape },
    { id: 'perps', every: 30, tier: 'medium', fn: jobPerps },
    { id: 'structure', every: 45, tier: 'medium', fn: jobStructure },
    { id: 'options', every: 300, tier: 'slow', fn: jobOptions },
    { id: 'cross', every: 900, tier: 'slow', fn: jobCross },
    { id: 'sentiment', every: 1800, tier: 'slow', fn: jobSentiment },
    { id: 'onchain', every: 3600, tier: 'glacial', fn: jobOnchain },
    { id: 'statics', every: 21600, tier: 'glacial', fn: jobUnavailableStatics }
  ];
  JOBS.forEach(function (j, i) { j.nextAt = Date.now() + i * 350; j.running = false; j.fails = 0; });
  var panelVisible = false;
  if (typeof IntersectionObserver !== 'undefined') {
    var io = new IntersectionObserver(function (entries) {
      panelVisible = entries.some(function (e) { return e.isIntersecting; });
      if (panelVisible) tick();
    }, { rootMargin: '240px' });
    io.observe(card); io.observe(summaryCard);
  } else panelVisible = true;
  function runJob(job) {
    if (job.running) return;
    job.running = true;
    Promise.resolve().then(job.fn).then(function () {
      job.fails = 0;
    }).catch(function () {
      job.fails++;
    }).then(function () {
      job.running = false;
      var backoff = Math.min(job.every * Math.pow(2, job.fails), 1800);
      job.nextAt = Date.now() + backoff * 1000 + Math.random() * 800;
      persistFactors();
      if (isPro() && !document.hidden) { render(); maybeRecordShadow(composite()); }
    });
  }
  function tick() {
    if (!isPro() || document.hidden) return;
    var now = Date.now();
    JOBS.forEach(function (job) {
      if (now < job.nextAt || job.running) return;
      /* Slow/glacial feeds only burn requests when a panel is near the
         viewport, or once per window so the shadow record stays fed. */
      if ((job.tier === 'slow' || job.tier === 'glacial') && !panelVisible &&
          job.ranOnce && now - (job.lastWindowRun || 0) < 900000) return;
      job.ranOnce = true; job.lastWindowRun = now;
      runJob(job);
    });
    gradePending();
    if (dirty) render();
  }
  setInterval(tick, 1000);
  setInterval(function () { if (isPro() && !document.hidden) render(); }, 5000);

  document.addEventListener('prophet:call', function (e) {
    if (!e.detail) return;
    frozen = { ticker: e.detail.ticker, probUp: num(e.detail.probUp),
      target: num(e.detail.target), minsLeft: num(e.detail.minsLeft),
      direction: e.detail.direction, at: Date.now() };
    if (isPro() && !document.hidden) {
      render();
      maybeRecordShadow(composite());
      tick();
    }
  });
  document.addEventListener('prophet:tier', function () {
    if (isPro()) { dirty = true; tick(); render(); }
    else clearLive();
  });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && isPro()) { tick(); render(); }
  });
  window.addEventListener('online', function () {
    hostBackoff = {};
    JOBS.forEach(function (j) { j.nextAt = Math.min(j.nextAt, Date.now() + Math.random() * 1500); });
    tick();
  });

  /* Read-only handle for verification; no setters, no secrets. */
  window.ProphetDataIntel = {
    factors: function () {
      var out = {};
      Object.keys(F).forEach(function (id) {
        var f = F[id];
        out[id] = { score: f.score, state: f.state, detail: f.detail,
          ageS: f.ts ? Math.round((Date.now() - f.ts) / 1000) : null, cluster: f.cluster };
      });
      return out;
    },
    shadow: function () {
      var comp = composite();
      return { adjPp: comp.adjPp, coverage: comp.coverage, live: comp.live,
        total: comp.total, shadowP: shadowP(comp), evidence: comp.ev,
        pending: Object.keys(shadowStore.pending).length };
    },
    refresh: function () {
      JOBS.forEach(function (j) { j.nextAt = 0; j.ranOnce = false; });
      tick();
    }
  };

  if (isPro()) { render(); tick(); } else clearLive();
})();
