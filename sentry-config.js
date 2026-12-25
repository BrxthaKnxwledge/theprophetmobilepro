/* The Prophet — error reporting config. PLACEHOLDERS ONLY, inert.
   Owner fills after creating a Sentry project. DSN is a public client id;
   never put a Sentry auth token here. */
window.ProphetSentryConfig = {
  dsn: '', sdkUrl: '', environment: 'production', release: '',
  tracesSampleRate: 0,
  ignoreErrors: ['ResizeObserver loop limit exceeded',
    'Non-Error promise rejection captured', 'Load failed',
    'NetworkError when attempting to fetch resource.']
};
