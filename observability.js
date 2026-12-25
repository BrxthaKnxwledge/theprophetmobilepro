/* Optional Sentry error reporting: lazy-loads ONLY with real DSN+SDK URL.
   Placeholders = total no-op. JS/WebView errors only, not native crashes
   (that needs @sentry/capacitor + a bundler; separate decision). */
(function () {
  'use strict';
  var cfg = window.ProphetSentryConfig || {};
  var dsn = (cfg.dsn || '').trim(), sdkUrl = (cfg.sdkUrl || '').trim();
  var ph = function (v) { return !v || v.indexOf('YOUR-') === 0 || v.indexOf('<') !== -1; };
  if (ph(dsn) || ph(sdkUrl)) return;
  function boot() {
    if (!window.Sentry || !window.Sentry.init) return;
    try {
      window.Sentry.init({ dsn: dsn, environment: cfg.environment || 'production',
        release: cfg.release || undefined,
        tracesSampleRate: typeof cfg.tracesSampleRate === 'number' ? cfg.tracesSampleRate : 0,
        ignoreErrors: cfg.ignoreErrors || [],
        beforeSend: function (event) {
          if (event && event.request) {
            delete event.request.cookies;
            if (typeof event.request.url === 'string')
              event.request.url = event.request.url.split('?')[0].split('#')[0];
          }
          return event;
        } });
      if (window.ProphetNative) window.ProphetNative.errorReporting = true;
    } catch (e) { /* reporting must never break the app */ }
  }
  var s = document.createElement('script');
  s.src = sdkUrl; s.async = true; s.crossOrigin = 'anonymous';
  s.onload = boot; s.onerror = function () {};
  (document.head || document.documentElement).appendChild(s);
})();
