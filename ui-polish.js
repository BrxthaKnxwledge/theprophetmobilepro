/* The Prophet — UI polish layer (owner-approved 2026-12-25, suggestions 1-10).
   Display only, zero model weight. Reads the existing prophet:call event
   (Pro-only payload; free tier never receives live values) and public
   record/clock text. Never computes or alters probabilities. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function isPro() { return !!(window.ProphetTiers && window.ProphetTiers.isPro()); }

  /* --- 3. Countdown ring around the crystal ball -----------------------
     Window closes on quarter hours; UTC minute math is timezone-proof
     (ET offset is whole hours). Public clock only — no live-call data,
     so the ring is safe to show on the free tier too. */
  var RING_C = 2 * Math.PI * 54; // r=54 in index.html SVG
  function tickRing() {
    var arc = $('ringArcHero'), lab = $('ringLeft');
    if (!arc) return;
    var now = new Date();
    var intoQ = (now.getUTCMinutes() % 15) * 60 + now.getUTCSeconds() + now.getUTCMilliseconds() / 1000;
    var left = Math.max(0, 900 - intoQ);
    arc.style.strokeDasharray = String(RING_C);
    arc.style.strokeDashoffset = String(RING_C * (1 - left / 900));
    arc.style.stroke = left < 60 ? 'var(--warn)' : 'var(--acc)';
    if (lab) lab.textContent = Math.floor(left / 60) + ':' +
      String(Math.floor(left % 60)).padStart(2, '0') + ' left in window';
  }

  /* --- 5. Sticky record strip (More/Full) — mirrors public record ----- */
  function syncStickyRecord() {
    var src = $('spRecordStrip'), dst = $('stickyRecordVal');
    if (src && dst && src.textContent) dst.textContent = src.textContent;
  }

  /* --- 6. Plain-English verdict big; numbers stay small underneath ---- */
  function setVerdict(detail) {
    var v = $('plainVerdict');
    if (!v || !detail) return;
    var pill = $('spPricePill');
    var tooExpensive = pill && /TOO EXPENSIVE/.test(pill.textContent || '');
    if (/^PAPER/.test(detail.recommendation || '')) {
      v.textContent = 'Paper trade — the price is worth it.';
      v.className = 'plainVerdict paper';
    } else if (tooExpensive) {
      v.textContent = 'Too expensive — wait.';
      v.className = 'plainVerdict notrade';
    } else {
      v.textContent = 'No trade — the gates say wait.';
      v.className = 'plainVerdict notrade';
    }
  }

  /* --- 8. Haptic + sound on new window call (Pro, default off) -------- */
  var FX_KEY = 'prophet.alertFx';
  var fxOn = false;
  try { fxOn = localStorage.getItem(FX_KEY) === '1'; } catch (e) {}
  var audioCtx = null;
  var lastWindowKey = Math.floor(Date.now() / 900000); // no buzz on open
  function beep() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      [880, 1318].forEach(function (freq, i) {
        var o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'sine'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, audioCtx.currentTime + i * 0.14);
        g.gain.exponentialRampToValueAtTime(0.12, audioCtx.currentTime + i * 0.14 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + i * 0.14 + 0.16);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(audioCtx.currentTime + i * 0.14);
        o.stop(audioCtx.currentTime + i * 0.14 + 0.18);
      });
    } catch (e) { /* sound is best-effort; haptic still fires */ }
  }
  function buzz() {
    if (window.ProphetNative && ProphetNative.callHaptic) ProphetNative.callHaptic();
    if (navigator.vibrate) navigator.vibrate([70, 40, 70]);
    beep();
  }
  function renderFxToggle() {
    var row = $('fxRow'), btn = $('fxToggle');
    if (!row || !btn) return;
    row.style.display = isPro() ? '' : 'none'; // Pro feature; hidden on free
    btn.textContent = fxOn ? '🔔 Buzz + sound: ON' : '🔕 Buzz + sound: OFF';
    btn.setAttribute('aria-pressed', fxOn ? 'true' : 'false');
    btn.classList.toggle('on', fxOn);
  }
  function wireFxToggle() {
    var btn = $('fxToggle');
    if (!btn) return;
    btn.onclick = function () {
      fxOn = !fxOn;
      try { localStorage.setItem(FX_KEY, fxOn ? '1' : '0'); } catch (e) {}
      lastWindowKey = Math.floor(Date.now() / 900000);
      renderFxToggle();
      if (fxOn) buzz(); // immediate feedback + unlocks audio on the tap
    };
    renderFxToggle();
  }

  document.addEventListener('prophet:call', function (e) {
    if (!isPro()) return; // live payload is Pro-only, belt and braces
    setVerdict(e.detail || {});
    var key = Math.floor(Date.now() / 900000);
    if (key !== lastWindowKey) {
      lastWindowKey = key;
      if (fxOn) buzz(); // first call of a new window
    }
  });
  document.addEventListener('prophet:tier', renderFxToggle);

  /* --- 10. Full mode: collapsible sections on phone -------------------
     Groups each §1-§5 heading + its panels; default closed except
     1 LIVE. CSS forces everything open at >=760px (landscape/tablet),
     so collapsing can never hide content on wide screens. */
  function buildCollapsibles() {
    var full = document.querySelector('.d-full');
    if (!full || full.dataset.collapsible) return;
    full.dataset.collapsible = '1';
    var groups = [], current = null;
    Array.prototype.slice.call(full.children).forEach(function (node) {
      if (node.tagName === 'H2' && /^sec-/.test(node.id || '')) {
        current = { head: node, body: document.createElement('div') };
        current.body.className = 'fullSecBody';
        groups.push(current);
      } else if (current && node.tagName !== 'NAV') {
        current.body.appendChild(node);
      }
    });
    groups.forEach(function (g) {
      g.head.parentNode.insertBefore(g.body, g.head.nextSibling);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'secToggle';
      var open = g.head.id === 'sec-live';
      function paint() {
        g.body.classList.toggle('collapsed', !open);
        btn.textContent = open ? '▾' : '▸';
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.setAttribute('aria-label', (open ? 'Collapse ' : 'Expand ') + g.head.textContent.trim());
      }
      btn.onclick = function () { open = !open; paint(); };
      g.head.appendChild(btn);
      g.head.classList.add('secHead');
      g.expand = function () { if (!open) { open = true; paint(); } };
      paint();
    });
    // Sticky-nav jump expands the target section first.
    full.querySelectorAll('.stickyNav a').forEach(function (a) {
      a.addEventListener('click', function () {
        var id = (a.getAttribute('href') || '').slice(1);
        groups.forEach(function (g) { if (g.head.id === id) g.expand(); });
      });
    });
  }

  // PWA shortcut deep links: ?view=quick|record|chart (manifest shortcuts).
  function handleViewParam() {
    try {
      var v = new URLSearchParams(location.search).get('view');
      if (!v) return;
      setTimeout(function () {
        var sel = v === 'record' ? '[data-gfnav="record"]'
          : v === 'chart' ? '[data-gfnav="chart"]'
          : v === 'quick' ? '[data-mode="quick"]' : null;
        var el = sel && document.querySelector(sel);
        if (el) el.click();
      }, 350);
    } catch (e) {}
  }
  function init() {
    handleViewParam();
    tickRing();
    syncStickyRecord();
    wireFxToggle();
    buildCollapsibles();
    setInterval(function () { if(!document.hidden){tickRing(); syncStickyRecord();} }, 1000);
    document.addEventListener('visibilitychange',function(){if(!document.hidden){tickRing();syncStickyRecord();}});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
