/* Prophet Pro configuration — PLACEHOLDERS ONLY, no real keys.
   Owner fills after RevenueCat + App Store Connect setup (docs/tiers-and-pricing.md).
   The RevenueCat *public* SDK key (appl_...) is safe in the app; never put
   RevenueCat secret keys, App Store shared secrets, or .p8 keys here. */
window.ProphetTiersConfig = {
  revenueCatIosApiKey: 'YOUR-REVENUECAT-IOS-PUBLIC-KEY',
  revenueCatAndroidApiKey: 'YOUR-REVENUECAT-ANDROID-PUBLIC-KEY', // goog_... Play key; platform-scoped
  entitlementId: 'pro',
  productId: 'prophet_pro_monthly',
  priceDisplay: '$25/month',
  trialDays: 7, // owner decision 2026-12-25: 7-day free trial, all new subscribers
  trialDisplay: '7 days free, then $25/month. Cancel anytime.',
  termsUrl: 'YOUR-TERMS-URL',
  privacyUrl: 'YOUR-PRIVACY-URL',
  manageSubscriptionUrl: 'https://apps.apple.com/account/subscriptions'
};
