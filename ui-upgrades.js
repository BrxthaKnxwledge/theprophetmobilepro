/* The Prophet — UI upgrades 2026-12-25 (owner-approved 8, display-only,
   zero model weight). Streak/sparkline/share read the PUBLIC record feed;
   flip pulse + price labels read already-rendered DOM; theme is local.
   Never computes or alters probabilities, gates, or the frozen model.
   Countdown ring, price bar and Pro haptic live in ui-polish.js/index.html;
   this layer enhances them (ring urgency pulse, marker labels). */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  var RECORD_URL = window.PROPHET_RECORD_URL ||
    'https://prophet-record.marquezmcd1.workers.dev/record';
  var lastRecord = null;

  /* --- 8. Theme: Dark (brand default) -> Light -> Auto, persisted ------ */
  var THEME_KEY = 'prophet.theme';
  var themeMode = 'dark';
  try { themeMode = localStorage.getItem(THEME_KEY) || 'dark'; } catch (e) {}
  if (['dark', 'light', 'auto'].indexOf(themeMode) < 0) themeMode = 'dark';
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  function applyTheme() {
    var light = themeMode === 'light' || (themeMode === 'auto' && mq && mq.matches);
    document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', light ? '#f4eefc' : '#050208');
    var btn = $('themeToggle');
    if (btn) {
      btn.textContent = themeMode === 'dark' ? '☾ Dark'
        : themeMode === 'light' ? '☀ Light' : '◐ Auto';
      btn.setAttribute('aria-label', 'Theme: ' + themeMode + '. Tap to change.');
    }
  }
  function wireTheme() {
    var btn = $('themeToggle');
    if (btn) btn.onclick = function () {
      themeMode = themeMode === 'dark' ? 'light' : themeMode === 'light' ? 'auto' : 'dark';
      try { localStorage.setItem(THEME_KEY, themeMode); } catch (e) {}
      applyTheme();
    };
    if (mq && mq.addEventListener) mq.addEventListener('change', applyTheme);
    applyTheme();
  }

  /* --- 1+4. Streak flame + last-50 W/L sparkline (public record) ------- */
  function renderStreak(rec) {
    var flame = $('streakFlame'), dots = $('recordSpark');
    if (!flame || !dots) return;
    var r = (rec && rec.record) || {};
    var recent = Array.isArray(r.recent_results) ? r.recent_results : null;
    if (typeof r.current_streak !== 'number' || !recent) {
      flame.textContent = '🔥 Streak loads with the live record feed…';
      dots.innerHTML = '';
      return;
    }
    flame.textContent = r.current_streak > 0
      ? '🔥 ' + r.current_streak + ' straight · best ' + r.best_streak
      : 'Streak reset · best ' + r.best_streak + ' straight';
    dots.innerHTML = recent.slice(-50).map(function (x, i, a) {
      var w = x === 'W';
      return '<i class="' + (w ? 'w' : 'l') + '" title="' +
        (w ? 'Right' : 'Wrong') + ' · ' + (a.length - i) + ' graded ago"></i>';
    }).join('');
    var lab = $('recordSparkLab');
    if (lab) {
      var wins = recent.slice(-50).filter(function (x) { return x === 'W'; }).length;
      lab.textContent = 'Last ' + Math.min(50, recent.length) + ' graded: ' +
        wins + 'W–' + (Math.min(50, recent.length) - wins) + 'L · oldest → newest';
    }
  }
  function pollStreak() {
    fetch(RECORD_URL + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) {
        if (d && d.record) { lastRecord = d; renderStreak(d); }
      })
      .catch(function () { /* keep last good; freshness label elsewhere */ });
  }

  /* --- 7. Share card: canvas record image, share sheet or download ----- */
  function shareCard() {
    var btn = $('shareCardBtn');
    var rec = lastRecord || {};
    var r = rec.record || {}, b = rec.five_dollar_book || {};
    var strip = ($('spRecordStrip') || {}).textContent || '';
    var c = document.createElement('canvas');
    c.width = 1080; c.height = 1350;
    var x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 1080, 1350);
    g.addColorStop(0, '#1b0b38'); g.addColorStop(0.6, '#0a0418'); g.addColorStop(1, '#050208');
    x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
    x.strokeStyle = 'rgba(167,139,250,.55)'; x.lineWidth = 4;
    x.strokeRect(36, 36, 1008, 1278);
    function text(s, y, size, color, font, align) {
      x.fillStyle = color; x.textAlign = align || 'center';
      x.font = (font || '700') + ' ' + size + 'px Georgia, serif';
      x.fillText(s, 540, y);
    }
    function finish() {
      text('THE PROPHET', 470, 84, '#f3e9d2');
      text('BTC 15-Minute Analyzer', 530, 40, '#cdbcf2', 'italic 500');
      if (r.right != null) {
        text(r.right + 'R / ' + r.wrong + 'W · ' + r.win_pct + '%', 660, 76, '#ffffff');
        text(r.evidence_windows + ' graded windows · lifetime record', 725, 38, '#bdb0dc', '500');
      } else {
        text(strip || 'Record loading', 660, 44, '#ffffff');
      }
      if (typeof r.current_streak === 'number' && r.current_streak > 0)
        text('🔥 ' + r.current_streak + ' straight · best ' + r.best_streak, 815, 52, '#f6c453');
      if (b.wins != null)
        text('$5 paper book: ' + b.wins + 'W–' + b.losses + 'L · ' +
          (b.pnl_usd >= 0 ? '+' : '') + '$' + Number(b.pnl_usd).toFixed(2),
          895, 44, '#2ee6a8');
      var recent = Array.isArray(r.recent_results) ? r.recent_results.slice(-50) : [];
      recent.forEach(function (v, i) {
        x.beginPath();
        x.fillStyle = v === 'W' ? '#2ee6a8' : '#ff7d8f';
        x.arc(140 + (i % 25) * 33, 985 + Math.floor(i / 25) * 44, 11, 0, 7);
        x.fill();
      });
      text('Earning the name — one graded call at a time.', 1150, 40, '#e9dcc0', 'italic 500');
      text('Paper only · no guaranteed calls · losses included', 1215, 34, '#bdb0dc', '500');
      c.toBlob(function (blob) {
        if (!blob) return;
        var file = null;
        try { file = new File([blob], 'the-prophet-record.png', { type: 'image/png' }); } catch (e) {}
        if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
          navigator.share({ files: [file], title: 'The Prophet — record' }).catch(function () {});
        } else {
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'the-prophet-record.png';
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
        }
        if (btn) { btn.textContent = '✓ Share card ready'; setTimeout(function () {
          btn.textContent = '⤴ Share record card'; }, 2500); }
      }, 'image/png');
    }
    var img = new Image();
    img.onload = function () {
      x.save();
      x.beginPath(); x.arc(540, 255, 150, 0, 7); x.clip();
      x.drawImage(img, 390, 105, 300, 300);
      x.restore();
      finish();
    };
    img.onerror = finish;
    img.src = 'ball.png';
  }

  /* --- 3. Flip banner pulse on confirmed reversal (DOM-observed) ------- */
  function watchFlip() {
    var alert = $('spReversalAlert'), card = $('quickCard');
    if (!alert || !window.MutationObserver) return;
    function sync() {
      var on = alert.style.display !== 'none' && /CONFIRMED/.test(alert.textContent || '');
      alert.classList.toggle('flipPulse', on);
      if (card) card.classList.toggle('flipPulseCard', on);
    }
    new MutationObserver(sync).observe(alert,
      { attributes: true, attributeFilter: ['style'], childList: true, characterData: true, subtree: true });
    sync();
  }

  /* --- 2+5. Ring urgency + ask/max marker labels (enhance existing) ---- */
  function tickEnhance() {
    var left = $('ringLeft'), ring = document.querySelector('.ballRing');
    if (left && ring) {
      var m = /(\d+):(\d+)/.exec(left.textContent || '');
      var secs = m ? (+m[1]) * 60 + (+m[2]) : 999;
      ring.classList.toggle('ringUrgent', secs < 60);
    }
    var lab = $('spBarLab'), askLab = $('priceAskLab'), maxLab = $('priceMaxLab');
    if (lab && askLab && maxLab) {
      var mm = /MAX\s*([\d.]+)¢\s*·\s*ASK\s*([\d.]+)¢/.exec(lab.textContent || '');
      if (mm) {
        maxLab.style.left = Math.max(9, Math.min(91, +mm[1])) + '%';
        askLab.style.left = Math.max(9, Math.min(91, +mm[2])) + '%';
        askLab.style.top = Math.abs(+mm[2] - +mm[1]) < 20 ? '11px' : '0';
        maxLab.textContent = 'MAX ' + mm[1] + '¢';
        askLab.textContent = 'ASK ' + mm[2] + '¢';
        askLab.classList.toggle('over', +mm[2] > +mm[1]);
      }
    }
  }

  function init() {
    wireTheme();
    watchFlip();
    var btn = $('shareCardBtn');
    if (btn) btn.onclick = shareCard;
    renderStreak(null);
    pollStreak();
    setInterval(function () { if (!document.hidden) pollStreak(); }, 15000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) pollStreak();
    });
    tickEnhance();
    setInterval(function () { if (!document.hidden) tickEnhance(); }, 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
