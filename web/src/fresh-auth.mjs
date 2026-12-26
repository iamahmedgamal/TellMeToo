// Fresh-auth (recent sign-in) error contract, shared by every surface that
// can hit a sensitive action (export, account deletion, identity/privacy
// changes, admin actions). The server returns 401 {error:'fresh_auth_required'}
// when auth_time is older than the recent-login window; the session itself
// may still be valid, so copy must ask for sign-in again, not imply logout
// or a generic failure. A silent token refresh does not update auth_time.
export const FRESH_AUTH_ERROR = 'fresh_auth_required';
export const isFreshAuthError = error =>
  error?.code === FRESH_AUTH_ERROR || error?.message === FRESH_AUTH_ERROR;
export const freshAuthCopy = phrase => phrase(
  'لحماية حسابك، سجّل دخولك من جديد وبعدين جرّب تاني.',
  'For your account safety, sign in again, then try again.');
export const actionErrorCopy = (error, phrase, fallback) =>
  isFreshAuthError(error) ? freshAuthCopy(phrase) : fallback;
