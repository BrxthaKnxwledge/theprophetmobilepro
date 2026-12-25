/* The Prophet — OPTIONAL login configuration.
   Project URL below is the owner's existing Supabase project "the-prophet"
   (public identifier, not a secret). The anon key is a public client key
   protected by Row Level Security — safe to ship once pasted.
   NEVER put the Supabase service_role key, Google client SECRET, or Apple
   private key here. Google/Apple secrets live only in the Supabase
   dashboard provider settings. While the anon-key placeholder remains,
   accounts stay off and the app runs Guest Free (delayed call + record).
   Setup steps: docs/auth-username-google-setup.md */
window.ProphetAuthConfig = {
  supabaseUrl: 'https://etitgqzbfydqwcpvsihc.supabase.co',
  supabaseAnonKey: 'YOUR-SUPABASE-ANON-PUBLIC-KEY',      // TODO(owner): Project Settings > API > anon public
  // Sign in with Google (Supabase Auth provider "google").
  // Owner must enable it in Supabase + Google Cloud first (see doc).
  googleEnabled: true,
  // Username-or-email + password sign-in. Username lookup uses the
  // resolve_username_email() RPC (usernames are public identifiers;
  // set false to require email-only sign-in instead).
  allowUsernameSignIn: true,
  // Web return address after Google / magic-link / email confirmation.
  // Must be listed in Supabase Auth > URL Configuration > Redirect URLs.
  webRedirectUrl: 'https://brxthaknxwledge.github.io/theprophetmobilepro/',
  // Sign in with Apple: Services ID (web) created in Apple Developer portal.
  appleClientId: 'com.marquezmcd1.prophet.signin',     // TODO(owner): Services ID
  appleRedirectUri: 'https://etitgqzbfydqwcpvsihc.supabase.co/auth/v1/callback',
  // Custom URL scheme for native return into the app.
  deepLinkScheme: 'theprophet',
  authCallbackUrl: 'theprophet://auth-callback'
};
