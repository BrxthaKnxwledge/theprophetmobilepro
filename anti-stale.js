/* Anti-stale feed layer (owner approved 2026-12-25, all 6):
   1 WebSocket streaming (Coinbase + Kraken public) w/ REST polling fallback
   2 Dual feeds, freshest print wins, automatic failover
   3 Edge cache: see feed-edge-worker.js (prepared, NOT deployed)
   4 Exponential-backoff reconnect + instant visibility/online resume
   5 Health watchdog: print/market >10s -> fastest-venue REST race,
     market re-poll, WS reconnect, honest banner
   6 Service worker never caches market data (sw.js)
   Feed/display only: frozen v1.4.1 parity region untouched, zero
   probability/gate/decision changes. Fresher inputs only. */
(function(){
'use strict';
var H={src:{coinbase:{t:0,ws:'off',fails:0},kraken:{t:0,ws:'off',fails:0}},
  switches:0,lastWatchdog:0,restFails:0};
window.__feedHealth=H;
function now(){return Date.now();}
function accept(src,price){
  price=parseFloat(price);
  if(!isFinite(price)||price<1000||price>1000000)return;
  var t=now();H.src[src].t=t;H.src[src].fails=0;
  if(typeof S==='undefined')return;
  /* Freshest wins; avoid sub-250ms venue flip-flop unless same venue. */
  if(S.spotT&&t-S.spotT<250&&S.spotSrc&&S.spotSrc!==src)return;
  if(S.spotSrc&&S.spotSrc!==src)H.switches++;
  S.spot=price;S.spotT=t;S.spotSrc=src;
  if(S.feedErr)delete S.feedErr.spot;
  try{localStorage.setItem('prophet.lastSpot',JSON.stringify({spot:price,t:t}));}catch(e){}
  if(S.mkt&&S.settleSamples){var mins=(new Date(S.mkt.close_time)-t)/60000;
    var last=S.settleSamples[S.settleSamples.length-1];
    if(mins<=1&&mins>0&&(!last||t-last.t>1000))S.settleSamples.push({t:t,p:price});}
}
function backoff(fails){return Math.min(30000,1000*Math.pow(2,Math.min(fails,5)))*(0.75+Math.random()*0.5);}
var socks={};
function connect(name,url,onOpen,onMsg){
  if(!('WebSocket' in window))return;
  var old=socks[name];
  if(old&&(old.readyState===0||old.readyState===1))return;
  var ws;try{ws=new WebSocket(url);}catch(e){schedule(name,url,onOpen,onMsg);return;}
  socks[name]=ws;H.src[name].ws='connecting';
  ws.onopen=function(){H.src[name].ws='open';try{onOpen(ws);}catch(e){}};
  ws.onmessage=function(ev){H.src[name].fails=0;try{onMsg(JSON.parse(ev.data));}catch(e){}};
  ws.onerror=function(){try{ws.close();}catch(e){}};
  ws.onclose=function(){H.src[name].ws='closed';if(socks[name]===ws)delete socks[name];
    schedule(name,url,onOpen,onMsg);};
}
function schedule(name,url,onOpen,onMsg){
  if(document.hidden)return; /* visibility resume reconnects instantly */
  H.src[name].fails++;
  setTimeout(function(){connect(name,url,onOpen,onMsg);},backoff(H.src[name].fails));
}
function connectAll(){
  connect('coinbase','wss://ws-feed.exchange.coinbase.com',
    function(ws){ws.send(JSON.stringify({type:'subscribe',product_ids:['BTC-USD'],
      channels:['ticker','heartbeat']}));},
    function(m){if(m&&m.type==='ticker'&&m.product_id==='BTC-USD')accept('coinbase',m.price);});
  connect('kraken','wss://ws.kraken.com/v2',
    function(ws){ws.send(JSON.stringify({method:'subscribe',
      params:{channel:'ticker',symbol:['BTC/USD']}}));},
    function(m){if(m&&m.channel==='ticker'&&m.data&&m.data[0])
      accept('kraken',m.data[0].last);});
}
/* Dual REST race: first valid venue print wins (watchdog/fallback). */
function restRace(){
  var done=false;
  function one(url,parse){fetch(url,{cache:'no-store'}).then(function(r){
    if(!r.ok)throw new Error(r.status);return r.json();}).then(function(d){
    if(done)return;var p=parse(d);if(p){done=true;H.restFails=0;accept(p[0],p[1]);}
  }).catch(function(){H.restFails++;});}
  one('https://api.exchange.coinbase.com/products/BTC-USD/ticker',
    function(d){return d.price?['coinbase',d.price]:null;});
  one('https://api.kraken.com/0/public/Ticker?pair=XBTUSD',function(d){
    var r=Object.values(d.result||{})[0]||{};return r.c?['kraken',r.c[0]]:null;});
}
function banner(txt){
  var b=document.getElementById('feedWatchdog');
  if(!txt){if(b)b.style.display='none';return;}
  if(!b){b=document.createElement('div');b.id='feedWatchdog';b.setAttribute('role','alert');
    b.style.cssText='position:fixed;top:calc(8px + env(safe-area-inset-top));left:14px;right:14px;'+
      'z-index:80;background:#7c2d12;color:#fff;border-radius:16px;padding:10px 14px;'+
      'font-size:14px;font-weight:700;box-shadow:0 12px 30px rgba(0,0,0,.3)';
    document.body.appendChild(b);}
  b.textContent=txt;b.style.display='block';
}
function watchdog(){
  if(typeof S==='undefined'||document.hidden)return;
  var t=now(),spotAge=S.spotT?(t-S.spotT)/1000:null,
      mktAge=S.mktT?(t-S.mktT)/1000:null;
  var stale=(spotAge!=null&&spotAge>10)||(mktAge!=null&&mktAge>10);
  if(!stale){banner(null);return;}
  banner('⚠️ Feed watchdog — '+(spotAge!=null&&spotAge>10?'print '+Math.round(spotAge)+'s old':'market '+Math.round(mktAge)+'s old')+
    '; switched to fastest venue, reconnecting streams. Last good data labeled stale.');
  if(t-H.lastWatchdog<5000)return;H.lastWatchdog=t;
  restRace();connectAll();
  if(typeof pollMarket==='function')try{pollMarket(true);}catch(e){}
  if(typeof pollSpot==='function')try{pollSpot();}catch(e){}
}
function resume(){
  if(document.hidden)return;
  connectAll();restRace();
  var fn=window.__prophetRefresh||window.__kbRefresh;
  if(typeof fn==='function')try{fn();}catch(e){}
  watchdog();
}
document.addEventListener('visibilitychange',resume);
window.addEventListener('online',resume);
window.addEventListener('pageshow',resume);
window.addEventListener('focus',resume);
setInterval(watchdog,1000);
setInterval(function(){ /* heartbeat ping keeps sockets warm */
  var k=socks.kraken;if(k&&k.readyState===1)try{k.send(JSON.stringify({method:'ping'}));}catch(e){}
},20000);
connectAll();restRace();
})();
