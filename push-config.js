/* The Prophet — Web Push configuration. PLACEHOLDERS ONLY.
   Owner fills after generating VAPID keys + deploying the push sender
   (docs/always-live.md). The VAPID *public* key is safe in the app;
   NEVER put the VAPID private key, APNs .p8, or any secret here.
   While placeholders remain, alerts UI shows an honest not-yet state
   and nothing pretends to be subscribed. */
window.ProphetPushConfig = {
  vapidPublicKey: 'YOUR-VAPID-PUBLIC-KEY',        // TODO(owner)
  pushApiUrl: 'https://YOUR-PUSH-WORKER.workers.dev', // TODO(owner): POST /subscribe, /unsubscribe
  recordUrl: '' // optional override; empty = RECORD_URL in index.html
};
