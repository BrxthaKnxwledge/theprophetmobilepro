# The Prophet — standalone website (honesty-cleaned)

Paper-only recreation of the Prophet Space (Quick Call / More / Full, black-and-purple,
live tickers) as one static `index.html`. No build step, no credentials, no orders.

## Deploy (pick one, all free)

### GitHub Pages
1. Create a GitHub repo (e.g. `the-prophet-web`), upload `index.html` (and this README).
2. Repo → Settings → Pages → Source: `main` branch, `/ (root)` → Save.
3. Your site: `https://<username>.github.io/the-prophet-web/`

### Vercel / Netlify
Drag the folder onto vercel.com/new or app.netlify.com/drop. Done — you get a URL.

### Streamlit
Not needed for this build (it's static HTML/JS). The separate Streamlit app already
lives at the-prophet.streamlit.app; this site is the Space-style version.

## Data
- Coinbase public ticker/trades/candles (1s spot ticker).
- Kalshi public markets via the prophet-kalshi-proxy Cloudflare Worker (`KXBTC15M`, target + Yes/No asks, polled every 5s; proxy forwards only that public GET, CORS locked to the GitHub Pages origin).
- If Kalshi blocks your browser origin (CORS) or rate-limits (429), the page labels
  market data stale/unavailable instead of inventing numbers. Fix if needed: put a
  tiny proxy in front (e.g. a Cloudflare Worker that forwards the Kalshi GET and adds
  `Access-Control-Allow-Origin: *`), then point `pollMarket()` at it.

## Honest limits vs the private Space
- Probability is a simplified distance/time/volatility model, shrunk toward 50% —
  NOT the frozen v1.4.1 model, no calibration pin, no graded ledger/record/$5 book.
  Those need the private backend; a static page cannot keep an append-only record.
- Spot is Coinbase, labeled approximation — settlement is official CF Benchmarks
  BRTI averages (60s before open = target, final 60s = settlement, tie = UP).
- Session paper log is localStorage in the visitor's browser only.
- Paper only. Nothing here can place a trade.


## Honesty cleanup (2026-12-23)
- Removed the candle-only backtest: it used future path bars, invented asks from model confidence, and could not reproduce Kalshi prices or official BRTI settlement. It was not valid evidence.
- Kalshi price is no longer blended into the model probability; it is only compared against the independent estimate for EV/ask-vs-max.
- Removed online calibration and adaptive gates driven by tiny manually graded session samples. Confidence/edge gates stay fixed pending prospective evidence.
- Removed stale hardcoded event windows. Any future event marker must use verified official times and remain context only, never a directional signal.
- Removed "lock" language. Late-window strength is display only; outcomes are never certain.
- Contract chart now plots the actual leading-side Kalshi ask, not model probability.
- Session log records one snapshot per window only if the page is open around minute 1; missed windows are not backfilled. Manual grading remains a limitation.
- Grade shown in the UI is a confidence tier, not an evidence grade.


## Install as an app (PWA)
Deploy over HTTPS (GitHub Pages/Vercel/Netlify), open on your phone, then Share → Add to Home Screen (iPhone) or Install app (Android/Chrome). It launches standalone with its own icon. The app shell can reopen offline, but live prices require internet and are never served from cache as if fresh. iOS suspends background web apps, so it cannot reliably record every window or send alerts while closed — that still needs the backend Prophet.
