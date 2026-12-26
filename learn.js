/* The Prophet — Learn tab (owner-approved 2026-12-25).
   Prophet Trading Course (10 modules) + Learn The Prophet Terms +
   Chart Reading Cheat Sheet + how-it-works / reading-your-call /
   risk & bankroll + glossary search + 10-question quiz.
   Education only, paper-only, display-only: zero model weight, never
   computes or alters probabilities, gates, or max price. No profit
   promises. Free = basics; Pro = full course + quiz.
   Same black-purple / serif style as the rest of the app. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function isPro() { return !!(window.ProphetTiers && window.ProphetTiers.isPro()); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function store(k, v) {
    try {
      if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null');
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) { return null; }
  }

  /* ---------------- Course: 10 modules (1-3 free, 4-10 Pro) -------- */
  var MODULES = [
    { t: 'What a BTC 15-minute window is', free: 1, b: [
      'Every 15 minutes a new window opens with a target price (the strike). At the close, official settlement decides one question: did BTC finish at or above the target (UP) or below it (DOWN)? A tie at the target counts as UP.',
      'You are not buying Bitcoin. A contract pays $1 if your side settles right and $0 if it settles wrong, so its price in cents is the market\u2019s implied probability: 62\u00a2 \u2248 the market saying \u201cabout 62% likely.\u201d',
      'The Prophet is paper-only. It grades every call against official settlement and never places orders. Learning here costs nothing and risks nothing.'] },
    { t: 'Probability is not a promise', free: 1, b: [
      'A 60% call loses 4 times in 10 over the long run \u2014 that is the math working, not the model failing. Judge probabilities over hundreds of graded windows, never one window.',
      'Calibration is the real test: when The Prophet says 60%, does it happen about 60% of the time? That is what Brier score and ECE measure on the Record tab.',
      'A ~50% lean is a coin flip, and The Prophet labels it that way. Honest uncertainty beats fake confidence every time.'] },
    { t: 'Price discipline: ask vs max', free: 1, b: [
      'Direction and value are separate jobs. Even a strong UP call is a bad buy if the ask is too high: paying 99\u00a2 to win $1 risks 99\u00a2 to make 1\u00a2.',
      'Max worth paying = fair value \u2212 fees \u2212 safety margin. PAPER TRADE only when all three pass: EV > 0¢, confidence ≥55% with EV > 0¢, and confidence ≥55% with ask ≤ max + 5¢; otherwise NO TRADE. The no-discipline record is kept separate. NO TRADE does not mean no prediction \u2014 the directional call is still recorded and graded.',
      'Fees matter: the taker fee is 0.07\u00b7P\u00b7(1\u2212P) per contract, biggest near 50\u00a2. Expected value (EV) after fees must clear the bar before a paper trade qualifies.'] },
    { t: 'Reading the chart: EMA stack', b: [
      'EMA 9 reacts fast, EMA 21 slower, EMA 200 is the long trend. Stacked 9 > 21 > 200 = uptrend structure; 9 < 21 < 200 = downtrend; tangled together = chop, where flips are common.',
      'Price above a rising EMA 200 with the stack fanned out is trend. Price whipping across a flat stack is noise \u2014 the same move means less.',
      'In a 15-minute window the chart is context, not a crystal ball. The Prophet weighs it as one cluster among many, never alone.'] },
    { t: 'RSI without the superstition', b: [
      'RSI measures momentum speed on a 0\u2013100 scale. Above ~75 is stretched/overbought, below ~25 is washed-out/oversold \u2014 stretched does not mean \u201cmust reverse now.\u201d',
      'RSI 98 in a strong trend usually means buyers are aggressive, not that a crash is scheduled. RSI 18 can stay pinned while sellers keep pressing.',
      'Use RSI for exhaustion context alongside price vs target and flow. One indicator is a hint; independent clusters agreeing is evidence.'] },
    { t: 'Flow: buyers vs sellers', b: [
      'The Live Tape aggregates real trades across venues. Buys vs sells in dollars, the 60-second delta, and the biggest trade shows who is pressing right now.',
      'A big trade is not a prediction. One $100K buy into heavy selling can be absorption or a trap \u2014 persistence across minutes and venues is what matters.',
      'Tape in The Prophet is display-only, zero model weight. It teaches you to see pressure; the frozen model makes the call.'] },
    { t: 'Flip risk and the reversal watch', b: [
      'Flip risk is the minority probability: call UP 62% and flip risk is 38%. The closer to 50/50, the more one strong trade can flip the window.',
      'Checkpoints at minutes 3/5/7 and journal marks at 4/11 track how the window evolves. A flip vs the original call is flagged honestly \u2014 the original is never rewritten.',
      'The Reversal Advisory needs persistence and independent clusters before it warns. Silence is not safety: silent-window reversal rate is tracked too.'] },
    { t: 'Grades, evidence, and the record', b: [
      'Grade A\u2013D is evidence quality, not confidence: how much independent support, data freshness, and agreement stand behind the call.',
      'Evidence counts unique graded windows. Checkpoints inside a window are not independent samples, and historical, walk-forward, and live results are never blended.',
      'Accuracy, the $5-every-window book, and disciplined-trade results are three separate scoreboards. Beating 50/50 is not enough \u2014 the model must beat the market price on the same windows.'] },
    { t: 'Bankroll and sizing discipline', b: [
      'The $5 book exists to make results concrete: fixed size, every window, fees included, held to settlement. Fixed sizing keeps one bad window from ending the experiment.',
      'Never size up to win it back. Losses at 60% are scheduled by the math; chasing turns a probability game into a ruin game.',
      'Paper first, always. If a strategy cannot survive paper with honest grading, real money only makes the lesson more expensive.'] },
    { t: 'Putting it together: one window, start to finish', b: [
      'Minute 1: the official call lands \u2014 direction, both probabilities, grade, flip risk, ask vs max, PAPER TRADE or NO TRADE with ranked reasons.',
      'Minutes 3\u201311: confirmations and checkpoints show whether the window is confirming, drifting, or flipping. The original call stands either way.',
      'Settlement: official result grades the call, the books update, the record grows by one honest window. Earning the name \u2014 one graded call at a time.'] }
  ];

  /* ---------------- Glossary: Learn The Prophet Terms --------------- */
  var TERMS = [
    ['Target / strike', 'The price BTC must finish at or above for UP to win. Set when the window opens; tie = UP.'],
    ['Settlement', 'The official closing determination that grades the call. Estimates never grade \u2014 only official settlement does.'],
    ['BRTI approx', 'A multi-exchange estimate of the settlement index shown for context. Labeled approx because it is not the official settlement value.'],
    ['Ask', 'The price you would pay right now for a contract, in cents. 62\u00a2 ask \u2248 market implying ~62%.'],
    ['Max worth paying', 'Fair value minus fees and margin. Paper gate allows ask up to max + 5¢ only when confidence ≥55% and EV > 0¢ also pass.'],
    ['Fair value', 'What a contract is worth if the model probability is right: P \u00d7 $1.'],
    ['EV (expected value)', 'Average profit per contract if the probability is right, after fees. Negative EV = paying too much.'],
    ['Edge vs market', 'Model probability minus market-implied probability, in points. Small edge + fees = no trade.'],
    ['Flip risk', 'The minority probability \u2014 the chance the other side wins. 62/38 call = 38% flip risk.'],
    ['Grade A\u2013D', 'Evidence quality behind the call: agreement, freshness, independent support. Not confidence.'],
    ['NO TRADE', 'Direction may be clear but not all three paper parameters pass (EV > 0¢; conf ≥55% + EV > 0¢; conf ≥55% + ask ≤ max+5¢). The call is still recorded and graded.'],
    ['PAPER TRADE', 'All three paper parameters passed at the recorded ask. Paper only \u2014 no order is ever placed.'],
    ['Gate', 'A rule a trade must pass: confidence, edge after fees, flip-risk cap, flow not strongly opposing.'],
    ['Checkpoint', 'Minute 3/5/7 confirmations and 4/11 journal marks inside a window. Not independent samples.'],
    ['Reversal Advisory', 'A separate risk layer warning when a window flips against the original. Advisory only; never rewrites the call.'],
    ['Agreement', 'Weighted share of signal clusters supporting the call. Rows are not independent evidence.'],
    ['Cluster', 'A family of related signals counted once, so five versions of the same idea cannot outvote reality.'],
    ['Brier score', 'Calibration score: mean squared error of probability vs outcome. Lower is better; 0.25 = coin flip.'],
    ['ECE', 'Expected calibration error: gap between stated probability and actual frequency. Lower is better.'],
    ['Calibration', 'Whether 60% calls happen ~60% of the time. The honesty test for any probability model.'],
    ['Evidence n', 'Count of unique graded windows behind the record. Bigger n, tighter conclusions.'],
    ['$5 book', 'Paper book staking $5 on the called side every window at the recorded ask, fees included.'],
    ['Disciplined book', 'Only windows that passed every gate. Separate scoreboard from accuracy and the $5 book.'],
    ['EMA 9/21/200', 'Exponential moving averages: fast, medium, long trend. Stacked = trend; tangled = chop.'],
    ['RSI', 'Momentum gauge 0\u2013100. >75 stretched, <25 washed out. Context, not a reversal guarantee.'],
    ['MACD', 'Trend/momentum lines from EMA differences; histogram shows momentum expanding or fading.'],
    ['VWAP', 'Volume-weighted average price. Above it, buyers have been in control of the session.'],
    ['Live Tape', 'Aggregated real trades across venues. Display-only, zero model weight.'],
    ['Delta (60s)', 'Buy dollars minus sell dollars over the last minute. Who is pressing right now.'],
    ['Distance to target', 'Spot estimate minus target in dollars. Small distance + late window = flip danger.'],
    ['Session base rate', 'How often this hour historically settled UP. Shown in your own timezone, AM/PM. Context inside the model, capped.'],
    ['Frozen model', 'v1.4.1 probabilities do not change during observation. Evidence first; changes need their own gate.']
  ];

  /* ---------------- Quiz: 10 questions ------------------------------ */
  var QUIZ = [
    { q: 'The Prophet calls UP 60%. Over many such windows, about how often should UP win?',
      a: ['Every time', 'About 60% of the time', 'About 90% of the time'], c: 1,
      why: 'Calibration: a 60% call losing 4 in 10 is the math working.' },
    { q: 'Call is UP 94% but the ask is 99.9\u00a2 and max worth paying is 90\u00a2. Correct verdict?',
      a: ['PAPER TRADE \u2014 direction is strong', 'NO TRADE \u2014 price is bad', 'Buy DOWN instead'], c: 1,
      why: 'Direction and value are separate jobs. PAPER needs all three: EV > 0¢, conf ≥55%, ask ≤ max+5¢.' },
    { q: 'Flip risk on a DOWN 57% / UP 43% call is\u2026',
      a: ['57%', '43%', '14%'], c: 1, why: 'Flip risk is the minority probability.' },
    { q: 'What grades a call at the close?',
      a: ['The BRTI estimate', 'The last tape trade', 'Official settlement'], c: 2,
      why: 'Estimates are context. Only official settlement grades.' },
    { q: 'RSI reads 98 during a strong uptrend. Best read?',
      a: ['Crash is guaranteed', 'Buyers are aggressive; stretched, not a scheduled reversal', 'Ignore price entirely'], c: 1,
      why: 'Overbought = stretched momentum, not a timing signal by itself.' },
    { q: 'EMA 9 > 21 > 200, fanned out, price above all three. Structure is\u2026',
      a: ['Chop', 'Downtrend', 'Uptrend'], c: 2, why: 'Stacked EMAs = trend structure; tangled = chop.' },
    { q: 'Checkpoints inside one window count as\u2026',
      a: ['Independent samples', 'One graded window of evidence', 'Extra wins'], c: 1,
      why: 'Evidence counts unique graded windows only.' },
    { q: 'A single $100K buy trade appears while sellers dominate the tape. It means\u2026',
      a: ['UP is confirmed', 'Nothing alone \u2014 persistence across venues/minutes matters', 'The model must flip'], c: 1,
      why: 'A big trade is not a prediction. Tape is display-only.' },
    { q: 'Grade A on a call means\u2026',
      a: ['Guaranteed win', 'Strong evidence quality behind the call', 'The ask is cheap'], c: 1,
      why: 'Grade is evidence quality, not confidence or price.' },
    { q: 'You lose three windows in a row at ~60% calls. Discipline says\u2026',
      a: ['Double size to win it back', 'Keep fixed size; losses are scheduled by the math', 'Lower max price standards to trade more'], c: 1,
      why: 'Fixed sizing and price discipline protect the bankroll. Never chase.' }
  ];

  /* ---------------- Styles (current app style) ---------------------- */
  var CSS = '#learnView{display:none}' +
    'body.learn-open #learnView{display:block}' +
    'body.learn-open>*:not(header):not(#learnView):not(#prophetMenuBtn):not(#prophetMenuOverlay):not(#prophetSettingsOverlay):not(footer):not(#prophet-paywall){display:none!important}' +
    'body.learn-open #freshness{display:none!important}' +
    '.lnChips{display:flex;gap:6px;overflow-x:auto;padding:6px 0}' +
    '.lnChips button{flex:none;background:rgba(0,0,0,.3);color:var(--mut);border:1px solid var(--line);border-radius:999px;padding:7px 13px;font-size:12px;font-weight:800;font-family:inherit}' +
    '.lnChips button.on{background:var(--acc);color:#fff}' +
    '.lnMod{border:1px solid var(--line);border-radius:14px;padding:12px;margin:8px 0;background:rgba(0,0,0,.25)}' +
    '.lnMod h3{margin:0 0 6px}.lnMod p{margin:6px 0}' +
    '.lnLock{text-align:center;padding:18px 12px}' +
    '.lnTerm{padding:8px 0;border-bottom:1px solid var(--line)}' +
    '#lnSearch{width:100%;box-sizing:border-box;background:rgba(0,0,0,.35);border:1px solid var(--line);border-radius:12px;color:var(--txt);padding:11px 13px;font-size:14px;font-family:inherit}' +
    '.lnQ{border:1px solid var(--line);border-radius:14px;padding:12px;margin:10px 0;background:rgba(0,0,0,.25)}' +
    '.lnQ label{display:block;padding:7px 9px;border-radius:10px;margin:5px 0;background:rgba(124,58,237,.10);font-size:13.5px}' +
    '.lnWhy{font-size:12.5px;color:var(--mut);margin-top:6px}' +
    '.lnDone{float:right;font-size:11px;color:var(--mut)}';

  function lockHtml(what) {
    return '<div class="lnLock"><div class="big">🔒 ' + what + ' is Pro</div>' +
      '<p class="small mut">Free covers the basics. The full 10-module course and the quiz ' +
      'come with Prophet Pro \u2014 7-day free trial, then $25/month, cancel anytime.</p>' +
      '<button class="act" data-ln="paywall">🔮 Start 7-day free trial</button></div>';
  }

  function courseHtml() {
    var done = store('prophetLearnDone') || {};
    var h = '<div class="card"><h2>Prophet Trading Course</h2>' +
      '<p class="small mut">10 modules, paper-only, built for BTC 15-minute windows. ' +
      'Modules 1\u20133 free; full course Pro. No profit promises \u2014 discipline is the curriculum.</p>';
    MODULES.forEach(function (m, i) {
      h += '<div class="lnMod"><span class="lnDone">' +
        (done[i] ? '✓ done' : (m.free ? 'free' : '🔒 Pro')) + '</span>' +
        '<h3>Module ' + (i + 1) + ' \u00b7 ' + esc(m.t) + '</h3>';
      if (m.free || isPro()) {
        m.b.forEach(function (p) { h += '<p class="small">' + esc(p) + '</p>'; });
        h += '<button class="act" data-ln="done" data-i="' + i + '">' +
          (done[i] ? '✓ Completed' : 'Mark complete') + '</button>';
      } else {
        h += '<p class="small mut">' + esc(m.b[0].slice(0, 110)) + '\u2026</p>';
      }
      h += '</div>';
    });
    if (!isPro()) h += lockHtml('The full course');
    return h + '</div>';
  }

  function termsHtml(filter) {
    var f = (filter || '').toLowerCase();
    var rows = TERMS.filter(function (t) {
      return !f || t[0].toLowerCase().indexOf(f) > -1 || t[1].toLowerCase().indexOf(f) > -1;
    }).map(function (t) {
      return '<div class="lnTerm" id="ln-term-' + esc(t[0].toLowerCase().replace(/[^a-z0-9]+/g, '-')) +
        '"><b>' + esc(t[0]) + '</b><div class="small mut">' + esc(t[1]) + '</div></div>';
    }).join('');
    return '<div class="card"><h2>Learn The Prophet Terms</h2>' +
      '<input id="lnSearch" type="search" placeholder="Search terms\u2026 (flip risk, EV, RSI)" value="' + esc(filter || '') + '">' +
      (rows || '<p class="small mut">No term matches \u2014 try \u201cflip\u201d, \u201cmax\u201d, or \u201cgrade\u201d.</p>') + '</div>';
  }

  function cheatHtml() {
    return '<div class="card"><h2>Chart Reading Cheat Sheet</h2><div class="small">' +
      '<p><b>EMA stack</b> \u2014 9 &gt; 21 &gt; 200 fanned = uptrend. 9 &lt; 21 &lt; 200 = downtrend. Tangled/flat = chop; expect flips, demand more edge.</p>' +
      '<p><b>RSI</b> \u2014 &gt;75 stretched hot, &lt;25 washed out, 45\u201355 neutral. Extreme RSI in trend = aggression, not an automatic reversal.</p>' +
      '<p><b>MACD</b> \u2014 histogram growing = momentum expanding; shrinking toward zero = move tiring. Signal cross = momentum shift, late by design.</p>' +
      '<p><b>VWAP</b> \u2014 price above = buyers in control of the session; below = sellers. Reclaim/loss flips the intraday bias.</p>' +
      '<p><b>Distance to target</b> \u2014 far + late = settled shape; near + late = coin-flip danger zone, flip risk rules.</p>' +
      '<p><b>Tape</b> \u2014 buy/sell dollars and 60s delta show pressure now. Persistence beats one big trade.</p>' +
      '<p class="mut">Chart is context. The frozen model weighs clusters; no single line makes the call.</p></div></div>';
  }

  function howHtml() {
    return '<div class="card"><h2>How The Prophet Works</h2><div class="small">' +
      '<p>Three separate jobs: <b>predict direction</b> (both probabilities, exact to one decimal), ' +
      '<b>calculate value</b> (fair value vs ask, fees, EV, max worth paying), and <b>protect the bankroll</b> ' +
      '(gates, fixed $5 book, NO TRADE when the price is bad).</p>' +
      '<p>The model (v1.4.1) is <b>frozen</b> during observation: no new indicators, no probability tweaks. ' +
      'Every window is recorded once, graded on official settlement, and never rewritten \u2014 wins and losses alike.</p>' +
      '<p>It does not get rewarded for more predictions or more trades. It earns credibility by honest ' +
      'probabilities, respecting uncertainty, and refusing bad prices.</p></div></div>' +
      '<div class="card"><h2>Reading Your Call</h2><div class="small">' +
      '<p><b>Verdict</b> PAPER TRADE / NO TRADE first, plain English. <b>Direction + both probabilities</b> ' +
      'underneath \u2014 62.0% UP means 38.0% DOWN and 38% flip risk.</p>' +
      '<p><b>Ask vs max:</b> ask at or under max can qualify; ask above max cannot, whatever the direction. ' +
      '<b>Grade</b> = evidence quality. <b>One Thing to Watch</b> = the single fact most likely to change the window.</p>' +
      '<p>Example: UP 94.2%, Grade A, ask 99.9\u00a2, max 90\u00a2 \u2192 NO TRADE. Strong direction, terrible price. ' +
      'That refusal is the product working.</p></div></div>' +
      '<div class="card"><h2>Risk &amp; Bankroll</h2><div class="small">' +
      '<p>Fixed size, every window, fees counted: that is the $5 book. It exists so results are concrete ' +
      'and one window can never end the experiment.</p>' +
      '<p>At honest 60% probabilities, losing streaks are guaranteed by math. Sizing up to chase turns a ' +
      'probability edge into ruin risk. Lowering standards to trade more manufactures losses, not opportunity.</p>' +
      '<p>Paper only here \u2014 no orders, no real-money trading, no guaranteed calls. Learn the discipline ' +
      'where mistakes are free.</p></div></div>';
  }

  function quizHtml() {
    if (!isPro()) {
      return '<div class="card"><h2>Quiz \u00b7 10 questions</h2>' + lockHtml('The quiz') + '</div>';
    }
    var saved = store('prophetLearnQuiz');
    var h = '<div class="card"><h2>Quiz \u00b7 10 questions</h2>' +
      '<p class="small mut">Paper discipline check. Score saves on this device; unlocks nothing fake.</p>' +
      (saved ? '<p class="small">Last score <b>' + saved.last + '/10</b> \u00b7 best <b>' + saved.best + '/10</b></p>' : '');
    QUIZ.forEach(function (q, i) {
      h += '<div class="lnQ"><b>' + (i + 1) + '. ' + esc(q.q) + '</b>';
      q.a.forEach(function (a, j) {
        h += '<label><input type="radio" name="lnq' + i + '" value="' + j + '"> ' + esc(a) + '</label>';
      });
      h += '<div class="lnWhy" id="lnWhy' + i + '"></div></div>';
    });
    return h + '<button class="act" data-ln="grade">Grade my quiz</button>' +
      '<div class="big" id="lnScore" style="margin-top:8px"></div></div>';
  }

  var SECTIONS = [
    ['how', 'How it works', howHtml],
    ['course', 'Course', courseHtml],
    ['terms', 'Terms', function () { return termsHtml(''); }],
    ['cheat', 'Cheat sheet', cheatHtml],
    ['quiz', 'Quiz', quizHtml]
  ];
  var current = 'how';

  function render() {
    var v = $('learnView');
    if (!v) return;
    var chips = SECTIONS.map(function (s) {
      return '<button type="button" data-lnsec="' + s[0] + '"' +
        (s[0] === current ? ' class="on"' : '') + '>' + s[1] + '</button>';
    }).join('');
    var body = SECTIONS.filter(function (s) { return s[0] === current; })[0][2]();
    v.innerHTML = '<div class="lnChips" role="tablist" aria-label="Learn sections">' + chips + '</div>' + body +
      '<p class="sub" style="text-align:center">Education only \u00b7 paper only \u00b7 display-only, zero model weight</p>';
    var search = $('lnSearch');
    if (search) search.addEventListener('input', function () {
      var val = search.value, pos = search.selectionStart;
      renderTermsOnly(val);
      var s2 = $('lnSearch');
      if (s2) { s2.focus(); try { s2.setSelectionRange(pos, pos); } catch (e) {} }
    });
  }
  function renderTermsOnly(val) {
    var v = $('learnView');
    var card = v.querySelector('.card');
    if (card) card.outerHTML = termsHtml(val);
    var search = $('lnSearch');
    if (search) search.addEventListener('input', function () {
      var v2 = search.value, pos = search.selectionStart;
      renderTermsOnly(v2);
      var s2 = $('lnSearch');
      if (s2) { s2.focus(); try { s2.setSelectionRange(pos, pos); } catch (e) {} }
    });
  }

  function open(section, term) {
    if (section) current = section;
    document.body.classList.add('learn-open');
    render();
    window.scrollTo(0, 0);
    if (term) {
      var el = $('ln-term-' + term.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
      if (el) el.scrollIntoView({ block: 'center' });
    }
  }
  function close() { document.body.classList.remove('learn-open'); }

  function gradeQuiz() {
    var score = 0, answered = 0;
    QUIZ.forEach(function (q, i) {
      var sel = document.querySelector('input[name="lnq' + i + '"]:checked');
      var why = $('lnWhy' + i);
      if (sel) {
        answered++;
        var ok = parseInt(sel.value, 10) === q.c;
        if (ok) score++;
        if (why) why.innerHTML = (ok ? '✓ ' : '✗ ') + esc(q.why);
      } else if (why) why.textContent = 'Not answered \u2014 ' + q.why;
    });
    var saved = store('prophetLearnQuiz') || { best: 0 };
    saved.last = score; saved.best = Math.max(saved.best || 0, score);
    saved.at = new Date().toISOString();
    store('prophetLearnQuiz', saved);
    var el = $('lnScore');
    if (el) el.textContent = 'Score: ' + score + '/10' +
      (answered < 10 ? ' (' + (10 - answered) + ' unanswered)' : '') +
      ' \u00b7 best ' + saved.best + '/10';
  }

  function init() {
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    var view = document.createElement('section');
    view.id = 'learnView';
    view.setAttribute('aria-label', 'Learn');
    var nav = $('gfBottomNav');
    var menuBtn = $('prophetMenuBtn');
    if (menuBtn && menuBtn.parentNode) menuBtn.parentNode.insertBefore(view, menuBtn);
    else document.body.appendChild(view);

    if (nav) nav.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-gfnav]') : null;
      if (!b) return;
      if (b.dataset.gfnav === 'learn') open();
      else close();
    });
    ['viewQuick', 'viewMore', 'viewFull'].forEach(function (id) {
      var b = $(id);
      if (b) b.addEventListener('click', close);
    });
    view.addEventListener('click', function (e) {
      var sec = e.target.closest ? e.target.closest('[data-lnsec]') : null;
      if (sec) { current = sec.dataset.lnsec; render(); window.scrollTo(0, 0); return; }
      var act = e.target.closest ? e.target.closest('[data-ln]') : null;
      if (!act) return;
      if (act.dataset.ln === 'paywall' && window.ProphetTiers) {
        window.ProphetTiers.showPaywall('learn');
      } else if (act.dataset.ln === 'done') {
        var done = store('prophetLearnDone') || {};
        done[act.dataset.i] = !done[act.dataset.i];
        store('prophetLearnDone', done);
        render();
      } else if (act.dataset.ln === 'grade') gradeQuiz();
    });
    document.addEventListener('prophet:tier', function () {
      if (document.body.classList.contains('learn-open')) render();
    });
    window.ProphetLearn = { open: open, close: close };
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else init();
})();
