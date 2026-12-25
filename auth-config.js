/* The Prophet — OPTIONAL login configuration.
   PLACEHOLDERS ONLY. Owner fills these after creating the Supabase project
   (free tier) and Apple Services ID. The anon key is a public client key
   protected by Row Level Security — it is safe to ship in the app.
   NEVER put the Supabase service_role key or Apple private key here.
   While placeholders remain, the app runs fully in guest mode. */
window.ProphetAuthConfig = {
  supabaseUrl: 'https://YOUR-PROJECT-REF.supabase.co',   // TODO(owner)
  supabaseAnonKey: 'YOUR-SUPABASE-ANON-PUBLIC-KEY',      // TODO(owner)
  // Sign in with Apple: Services ID (web) created in Apple Developer portal.
  // On native iOS the plugin uses the app bundle ID; clientId/redirectURI
  // below are used by the web fallback and must match Supabase Apple provider.
  appleClientId: 'com.quezchurch.theprophet.signin',     // TODO(owner): Services ID
  appleRedirectUri: 'https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback',
  // Custom URL scheme for email magic-link return into the app.
  // Must match CFBundleURLSchemes in ios/App/App/Info.plist and be added to
  // Supabase Auth > URL Configuration > Redirect URLs.
  deepLinkScheme: 'theprophet',
  authCallbackUrl: 'theprophet://auth-callback'
};
