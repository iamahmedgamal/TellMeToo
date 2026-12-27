/** Firebase ID tokens only. WebCrypto + fetch; no Admin SDK or service-account secret. */
const GOOGLE_JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const ALG = {name:'RSASSA-PKCS1-v1_5', hash:'SHA-256'} as const;
const KID = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_TOKEN = 16384;
const MAX_JWKS_BYTES = 65536;
type Failure = 'invalid-token' | 'keys-unavailable' | 'revocation-unavailable' | 'fresh-auth-required';
/** Recent-login window for sensitive actions; callers must not widen it per route. */
export const FRESH_AUTH_MAX_AGE_SECONDS = 300;
export class FirebaseAuthError extends Error {
  readonly code: Failure;
  constructor(code: Failure) { super(code); this.code=code; this.name = 'FirebaseAuthError'; }
}
export interface FirebaseIdentity {
  uid: string; authTime: number; issuedAt: number; expiresAt: number; provider: string | null;
}
export interface FirebaseVerifierOptions {
  projectId: string;
  /** Dependency injection only: never sourced from HTTP request or token header. */
  fetcher?: typeof fetch;
  now?: () => number;
  /**
   * Tolerated issuer-clock lead for iat/auth_time only, integer 0..300, default 0.
   * Never extends exp: an expired token stays expired regardless of skew.
   */
  clockSkewSeconds?: number;
  /**
   * Maximum exp-iat, integer 60..7200, default 3900. Firebase ID tokens live
   * one hour; a longer-lived token is mis-issued or forged for replay and is
   * rejected even if its signature and exp are otherwise valid.
   */
  maxTokenLifetimeSeconds?: number;
}
function invalid(): never { throw new FirebaseAuthError('invalid-token'); }
function unavailable(): never { throw new FirebaseAuthError('keys-unavailable'); }
function revocationUnavailable(): never { throw new FirebaseAuthError('revocation-unavailable'); }
function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}
function bytes(s: string): Uint8Array<ArrayBuffer> {
  if (!s || !/^[A-Za-z0-9_-]+$/.test(s) || s.length % 4 === 1) invalid();
  try {
    const raw = atob(s.replace(/-/g,'+').replace(/_/g,'/'));
    if (btoa(raw).replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_') !== s) invalid();
    const out = new Uint8Array(raw.length);
    for (let i=0;i<raw.length;i++) out[i]=raw.charCodeAt(i);
    return out;
  } catch { return invalid(); }
}
/**
 * JSON.parse is last-key-wins, so a token carrying two "aud" (or "kid",
 * "sign_in_provider") members could mean different things to different
 * parsers. Reject duplicate keys at every object level, comparing decoded
 * keys so "aud" and "au\u0064" still collide. "__proto__" is rejected
 * outright. Structural only; JSON.parse remains the syntax authority.
 */
function assertNoDuplicateKeys(text: string, fail: () => never): void {
  let i = 0;
  const ws = () => { while (i < text.length && ' \t\n\r'.includes(text[i])) i++; };
  const string = (): string => {
    if (text[i] !== '"') fail();
    i++;
    let out = '';
    while (i < text.length) {
      const ch = text[i++];
      if (ch === '"') return out;
      if (ch < ' ') fail();
      if (ch !== '\\') { out += ch; continue; }
      const esc = text[i++];
      const simple: Record<string, string> = {'"':'"', '\\':'\\', '/':'/', b:'\b', f:'\f', n:'\n', r:'\r', t:'\t'};
      if (esc === 'u') {
        const hex = text.slice(i, i + 4);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail();
        out += String.fromCharCode(parseInt(hex, 16));
        i += 4;
      } else if (esc in simple) out += simple[esc];
      else fail();
    }
    return fail();
  };
  const value = (depth: number): void => {
    if (depth > 64) fail();
    ws();
    const ch = text[i];
    if (ch === '{') {
      i++; ws();
      const seen = new Set<string>();
      if (text[i] === '}') { i++; return; }
      for (;;) {
        ws();
        const key = string();
        if (key === '__proto__' || seen.has(key)) fail();
        seen.add(key);
        ws();
        if (text[i++] !== ':') fail();
        value(depth + 1);
        ws();
        if (text[i] === ',') { i++; continue; }
        if (text[i++] === '}') return;
        fail();
      }
    } else if (ch === '[') {
      i++; ws();
      if (text[i] === ']') { i++; return; }
      for (;;) {
        value(depth + 1);
        ws();
        if (text[i] === ',') { i++; continue; }
        if (text[i++] === ']') return;
        fail();
      }
    } else if (ch === '"') string();
    else if (text.startsWith('true', i)) i += 4;
    else if (text.startsWith('false', i)) i += 5;
    else if (text.startsWith('null', i)) i += 4;
    else {
      const match = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(i));
      if (!match) fail();
      i += match[0].length;
    }
  };
  value(0);
  ws();
  if (i !== text.length) fail();
}
function json(s: string): Record<string, unknown> {
  try {
    const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes(s));
    assertNoDuplicateKeys(text, invalid);
    return object(JSON.parse(text));
  } catch { return invalid(); }
}
function seconds(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) invalid();
  return value;
}
export function extractBearer(headers: Headers): string {
  const header=headers.get('Authorization');
  const match = header?.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i);
  if (!match || match[1].length > MAX_TOKEN) invalid();
  return match[1];
}
/**
 * Revocation cutoff for the caller, who owns the account row: reject a token
 * whose auth_time predates the account's tokensValidAfter (set on suspension,
 * deletion, incident, forced re-authentication). A verified ID token is a
 * bearer credential replayable until exp, so signature validity alone never
 * proves the session is still welcome. null/undefined/0 means no cutoff;
 * any other malformed cutoff fails closed instead of silently passing.
 */
export function assertAuthNotRevoked(identity: FirebaseIdentity, tokensValidAfterMs: number | null | undefined): void {
  if (tokensValidAfterMs === null || tokensValidAfterMs === undefined || tokensValidAfterMs === 0) return;
  if (!Number.isSafeInteger(identity?.authTime) || !Number.isSafeInteger(tokensValidAfterMs) || tokensValidAfterMs < 0) invalid();
  if (identity.authTime * 1000 < tokensValidAfterMs) invalid();
}
/**
 * Authoritative account state for the revocation boundary. The caller owns
 * this record (internal account row, optionally reconciled with Firebase
 * Admin `disabled` / `tokensValidAfterTime` in staging); it must never be
 * derived from the token, the request body, or any client-supplied flag.
 * `tokensValidAfterMs` is required and explicit: null means no cutoff.
 */
export type IdentityStatus = 'active' | 'disabled' | 'revoked' | 'suspended' | 'deleted';
export interface IdentityRevocationState {
  status: IdentityStatus;
  tokensValidAfterMs: number | null;
}
export type IdentityRevocationLookup = (
  uid: string,
  signal: AbortSignal,
) => Promise<IdentityRevocationState | null>;
export interface RevocationCheckerOptions {
  /** Lookup deadline, integer 100..10000 ms, default 2000. Expiry fails closed. */
  timeoutMs?: number;
}
/**
 * Revocation check boundary: call on EVERY protected route, after signature
 * verification and before any account data is read or written. There is
 * deliberately no caching — a cached "active" answer is exactly the window
 * in which a disabled/revoked account keeps working. Semantics fail closed:
 * unknown mapping (null), any non-active status, and a token whose auth_time
 * predates the cutoff are indistinguishable `invalid-token` (401, no oracle
 * for whether the account exists or why it was cut off); a lookup that
 * throws, times out, or returns malformed state is `revocation-unavailable`
 * (map to 503) and never a silent pass. A fresh sign-in after the cutoff
 * (auth_time at/after it) passes again, which is how forced re-authentication
 * and provider-side `revokeRefreshTokens` take effect here.
 */
export function createRevocationChecker(lookup: IdentityRevocationLookup, opts: RevocationCheckerOptions = {}) {
  if (typeof lookup !== 'function') throw new Error('Invalid revocation lookup');
  const timeoutMs = opts.timeoutMs ?? 2000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 10000) throw new Error('Invalid revocation timeout');
  return async function assertIdentityNotRevoked(identity: FirebaseIdentity): Promise<void> {
    if (typeof identity?.uid !== 'string' || identity.uid.length === 0 || identity.uid.length > 128
      || /[\u0000-\u0020\u007f]/.test(identity.uid) || !Number.isSafeInteger(identity.authTime)) invalid();
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let state: IdentityRevocationState | null;
    try {
      state = await Promise.race([
        // Deferred so a synchronously-throwing lookup is a rejection, not a throw past the boundary.
        Promise.resolve().then(() => lookup(identity.uid, controller.signal)),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(new Error('revocation lookup timeout')); }, timeoutMs);
        }),
      ]);
    } catch { return revocationUnavailable(); }
    finally { if (timer !== undefined) clearTimeout(timer); }
    if (state === null) invalid();
    if (typeof state !== 'object' || Array.isArray(state)) revocationUnavailable();
    const {status, tokensValidAfterMs} = state as IdentityRevocationState;
    if (status !== 'active' && status !== 'disabled' && status !== 'revoked' && status !== 'suspended' && status !== 'deleted') revocationUnavailable();
    if (tokensValidAfterMs !== null && (!Number.isSafeInteger(tokensValidAfterMs) || tokensValidAfterMs < 0)) revocationUnavailable();
    if (status !== 'active') invalid();
    assertAuthNotRevoked(identity, tokensValidAfterMs);
  };
}
/**
 * Fresh-authentication gate for destructive/privileged routes (account
 * deletion, private-data export, identity/privacy changes, admin actions):
 * auth_time, not iat, must be within maxAgeSeconds. Ordinary routes must not
 * use this; a refreshed ID token legitimately carries an old auth_time.
 * Failure is a distinct 'fresh-auth-required' code, not 'invalid-token':
 * the session may be perfectly valid, the client must re-authenticate
 * (recent sign-in, not a silent token refresh, which keeps the old
 * auth_time) and retry. Missing/malformed auth_time fails closed the same
 * way; a malformed policy is a server bug and throws a plain Error.
 */
export function assertFreshAuth(identity: FirebaseIdentity, maxAgeSeconds: number, nowMs: number = Date.now()): void {
  if (!Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 0 || maxAgeSeconds > 86400 || !Number.isFinite(nowMs)) {
    throw new Error('Invalid fresh-auth policy');
  }
  const stale = (): never => { throw new FirebaseAuthError('fresh-auth-required'); };
  if (!Number.isSafeInteger(identity?.authTime)) stale();
  const nowSec = Math.floor(nowMs / 1000);
  if (identity.authTime - nowSec > 300 || nowSec - identity.authTime > maxAgeSeconds) stale();
}
/** Respect authoritative cache lifetime minus HTTP Age. Never use expired cache on error. */
function maxAge(response: Response): number {
  const cache=response.headers.get('Cache-Control') || '';
  if (/(^|,)\s*(?:no-cache|no-store)\s*(?:,|$)/i.test(cache)) return 0;
  const match=cache.match(/(?:^|,)\s*max-age\s*=\s*(\d+)\s*(?:,|$)/i);
  const age=response.headers.get('Age');
  const ageSec=age === null ? 0 : /^\d+$/.test(age) ? Number(age) : Infinity;
  return match ? Math.max(0, Math.min(86400, Number(match[1])-ageSec))*1000 : 0;
}
/** Read at most MAX_JWKS_BYTES; do not buffer an unbounded body before checking size. */
async function readCapped(response: Response): Promise<string> {
  if (!response.body) {
    const raw = await response.text();
    // Byte length, not character count: multibyte text must not slip a
    // body larger than MAX_JWKS_BYTES past the cap.
    if (new TextEncoder().encode(raw).length > MAX_JWKS_BYTES) unavailable();
    return raw;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_JWKS_BYTES) { await reader.cancel().catch(() => {}); unavailable(); }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
  try { return new TextDecoder('utf-8',{fatal:true}).decode(body); } catch { return unavailable(); }
}
export function createFirebaseVerifier(opts: FirebaseVerifierOptions) {
  if (!/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(opts.projectId)) throw new Error('Invalid configured project ID');
  const clockSkew = opts.clockSkewSeconds ?? 0;
  if (!Number.isSafeInteger(clockSkew) || clockSkew < 0 || clockSkew > 300) throw new Error('Invalid clock skew');
  const maxLifetime = opts.maxTokenLifetimeSeconds ?? 3900;
  if (!Number.isSafeInteger(maxLifetime) || maxLifetime < 60 || maxLifetime > 7200) throw new Error('Invalid max token lifetime');
  const issuer=`https://securetoken.google.com/${opts.projectId}`;
  const fetcher=opts.fetcher ?? fetch;
  const now=opts.now ?? Date.now;
  let cache: {keys:Map<string,CryptoKey>; expires:number} | undefined;
  let inFlight: Promise<NonNullable<typeof cache>> | undefined;
  let nextUnknownRefresh=0;
  let retryAfterFailure=0;
  async function refresh(): Promise<NonNullable<typeof cache>> {
    if (inFlight) return inFlight;
    if(now()<retryAfterFailure) unavailable();
    inFlight=(async()=>{
      try {
        const start=now();
        if (!Number.isFinite(start)) unavailable();
        const response=await fetcher(GOOGLE_JWKS,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(5000)});
        if(!response.ok) unavailable();
        const raw=await readCapped(response);
        assertNoDuplicateKeys(raw, unavailable);
        const doc=object(JSON.parse(raw));
        if(!Array.isArray(doc.keys) || doc.keys.length===0 || doc.keys.length>32) unavailable();
        const keys=new Map<string,CryptoKey>();
        for(const val of doc.keys){
          const k=object(val);
          if(typeof k.kid!=='string' || !KID.test(k.kid) || keys.has(k.kid) || k.kty!=='RSA' || (k.alg!==undefined&&k.alg!=='RS256') || (k.use!==undefined&&k.use!=='sig') || typeof k.n!=='string' || typeof k.e!=='string') unavailable();
          if(k.key_ops!==undefined && (!Array.isArray(k.key_ops) || k.key_ops.length===0 || !k.key_ops.every(op=>op==='verify'))) unavailable();
          const modulus=bytes(k.n);
          if(modulus.length<256 || modulus[0]===0 || (modulus.length===256 && modulus[0]<128) || modulus.length>1024 || modulus[modulus.length-1]%2===0) unavailable();
          // Exponent must be canonical, odd and >= 3 (Google sends 65537);
          // e=1 or an even exponent would make verification forgeable.
          const exponent=bytes(k.e);
          if(exponent.length>8 || exponent[0]===0 || exponent[exponent.length-1]%2===0) unavailable();
          let eValue=0n;
          for(const byte of exponent) eValue=(eValue<<8n)|BigInt(byte);
          if(eValue<3n) unavailable();
          const imported=await crypto.subtle.importKey('jwk',{kty:'RSA',n:k.n,e:k.e,alg:'RS256',ext:true,key_ops:['verify']},ALG,false,['verify']);
          keys.set(k.kid,imported);
        }
        const fresh={keys, expires:start+maxAge(response)};
        cache=fresh;
        retryAfterFailure=0;
        return fresh;
      }catch{retryAfterFailure=now()+5000; return unavailable();}
    })();
    try {return await inFlight;} finally {inFlight=undefined;}
  }
  async function key(kid: string):Promise<CryptoKey> {
    let current=cache;
    if(!current || now()>=current.expires){
      current=await refresh();
      // A cache miss directly after fetching keys should not cause a second network call.
      nextUnknownRefresh=now()+30000;
      const k=current.keys.get(kid); if(!k) invalid(); return k;
    }
    const existing=current.keys.get(kid); if(existing) return existing;
    // Unknown kid may reflect legitimate rotation; throttle unknown-key traffic per isolate.
    // Concurrent misses join the in-flight refresh rather than start extra requests.
    if(!inFlight && now()<nextUnknownRefresh) invalid();
    nextUnknownRefresh=now()+30000;
    current=await refresh();
    const k=current.keys.get(kid); if(!k) invalid(); return k;
  }
  return async function verify(token:string): Promise<FirebaseIdentity> {
    if(typeof token!=='string' || token.length>MAX_TOKEN) invalid();
    const p=token.split('.'); if(p.length!==3) invalid();
    const h=json(p[0]), c=json(p[1]);
    // Header allowlist: Firebase sends exactly alg/kid/typ. Anything else
    // (crit, jku, jwk, x5u, x5c, cty, b64, ...) is rejected, never ignored.
    if(Object.keys(h).some(x=>x!=='alg'&&x!=='kid'&&x!=='typ') || h.alg!=='RS256' || typeof h.kid!=='string' || !KID.test(h.kid) || h.typ!=='JWT') invalid();
    // Untrusted claims are checked before outbound key retrieval only to reject cheaply.
    if(c.iss!==issuer || c.aud!==opts.projectId || typeof c.sub!=='string' || c.sub.length===0 || c.sub.length>128 || /[\u0000-\u0020\u007f]/.test(c.sub) || (c.user_id!==undefined&&c.user_id!==c.sub)) invalid();
    const issuedAt=seconds(c.iat),expiresAt=seconds(c.exp),authTime=seconds(c.auth_time);
    if(expiresAt-issuedAt>maxLifetime) invalid();
    const temporal=()=>{
      const t=Math.floor(now()/1000);
      if(!Number.isFinite(t) || issuedAt>t+clockSkew || authTime>t+clockSkew || authTime>issuedAt || expiresAt<=t || expiresAt<=issuedAt) invalid();
    };
    temporal();
    const signature=bytes(p[2]);
    const publicKey=await key(h.kid);
    const rsa=publicKey.algorithm as RsaHashedKeyAlgorithm;
    if(signature.length!==Math.ceil(rsa.modulusLength/8)) invalid();
    let verified=false;
    try{verified=await crypto.subtle.verify(ALG,publicKey,signature,new TextEncoder().encode(p[0]+'.'+p[1]));}catch{return invalid();}
    if(!verified)invalid(); temporal();
    const firebase=c.firebase===undefined?null:object(c.firebase);
    if(firebase?.tenant!==undefined) invalid(); // this verifier is for the explicitly configured non-tenant project only
    const rawProvider=firebase?.sign_in_provider;
    if(rawProvider!==undefined && (typeof rawProvider!=='string' || rawProvider.length===0 || rawProvider.length>128 || /[\u0000-\u0020\u007f]/.test(rawProvider))) invalid();
    const provider=typeof rawProvider==='string'?rawProvider:null;
    return Object.freeze({uid:c.sub,authTime,issuedAt,expiresAt,provider});
  };
}

/**
 * Environment contract for the staging entrypoint. This is the ONLY place
 * auth mode is decided, and it fails closed: there is no default mode, no
 * fallback project, and no way for the synthetic-token lab path and a real
 * Firebase project to be enabled at the same time. A staging/production
 * entrypoint must call requireFirebaseStagingEnv() at startup (and on every
 * isolate cold start) and answer 503 `auth_unavailable` if it throws —
 * never serve traffic, never fall back to `example-qna-staging`, never
 * accept synthetic tokens. Error messages name the variable only; values
 * (which may be mis-pasted secrets) are never echoed.
 *
 * Variables (Worker plain vars unless noted; none of these is a secret —
 * verification uses Google's public JWKS, so no service-account key exists
 * in this design):
 *   TELLMETOO_AUTH_MODE               'firebase-staging' | 'lab-synthetic' (required, exact)
 *   FIREBASE_PROJECT_ID               staging: Ahmed's real project ID (required);
 *                                     lab: unset or exactly 'example-qna-staging'
 *   FIREBASE_CLOCK_SKEW_SECONDS       optional integer 0..300 (staging default 60, lab 0)
 *   FIREBASE_MAX_TOKEN_LIFETIME_SECONDS optional integer 60..7200 (default 3900)
 *   QNA_LOCAL_SYNTHETIC_ONLY          lab only, must be 'explicit-local-test';
 *                                     must be unset in firebase-staging
 *   FIXTURE_PUBLIC_JWK                test binding; must be unset in firebase-staging
 */
export type AuthMode = 'firebase-staging' | 'lab-synthetic';
export interface AuthEnvConfig {
  mode: AuthMode;
  projectId: string;
  clockSkewSeconds: number;
  maxTokenLifetimeSeconds: number;
  /** True only in lab-synthetic; a staging entrypoint must refuse to serve then. */
  syntheticTokensAllowed: boolean;
  freshAuthMaxAgeSeconds: number;
}
export class AuthConfigError extends Error {
  readonly code = 'auth-config-invalid';
  constructor(variable: string) { super(`Invalid auth configuration: ${variable}`); this.name = 'AuthConfigError'; }
}
const PROJECT_ID = /^[a-z][a-z0-9-]{4,61}[a-z0-9]$/;
function envInteger(env: Record<string, unknown>, name: string, fallback: number, min: number, max: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  // Worker vars arrive as strings; accept a safe-integer number too, but
  // never floats, hex, signs, whitespace or exponent spellings.
  const value = typeof raw === 'number' ? raw
    : typeof raw === 'string' && /^(0|[1-9]\d*)$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new AuthConfigError(name);
  return value;
}
export function parseAuthEnv(env: Record<string, unknown>): AuthEnvConfig {
  if (env === null || typeof env !== 'object' || Array.isArray(env)) throw new AuthConfigError('env');
  const mode = env.TELLMETOO_AUTH_MODE;
  if (mode !== 'firebase-staging' && mode !== 'lab-synthetic') throw new AuthConfigError('TELLMETOO_AUTH_MODE');
  const syntheticFlag = env.QNA_LOCAL_SYNTHETIC_ONLY;
  const rawProject = env.FIREBASE_PROJECT_ID;
  let projectId: string;
  if (mode === 'firebase-staging') {
    // Synthetic path and test-key binding must be unreachable in staging.
    if (syntheticFlag !== undefined && syntheticFlag !== '') throw new AuthConfigError('QNA_LOCAL_SYNTHETIC_ONLY');
    if (env.FIXTURE_PUBLIC_JWK !== undefined) throw new AuthConfigError('FIXTURE_PUBLIC_JWK');
    if (typeof rawProject !== 'string' || !PROJECT_ID.test(rawProject)
      || rawProject === 'example-qna-staging' || rawProject.startsWith('demo-')) {
      throw new AuthConfigError('FIREBASE_PROJECT_ID');
    }
    projectId = rawProject;
  } else {
    if (syntheticFlag !== 'explicit-local-test') throw new AuthConfigError('QNA_LOCAL_SYNTHETIC_ONLY');
    // A real project ID in the lab would let real tokens reach lab data.
    if (rawProject !== undefined && rawProject !== '' && rawProject !== 'example-qna-staging') {
      throw new AuthConfigError('FIREBASE_PROJECT_ID');
    }
    projectId = 'example-qna-staging';
  }
  return Object.freeze({
    mode,
    projectId,
    clockSkewSeconds: envInteger(env, 'FIREBASE_CLOCK_SKEW_SECONDS', mode === 'firebase-staging' ? 60 : 0, 0, 300),
    maxTokenLifetimeSeconds: envInteger(env, 'FIREBASE_MAX_TOKEN_LIFETIME_SECONDS', 3900, 60, 7200),
    syntheticTokensAllowed: mode === 'lab-synthetic',
    freshAuthMaxAgeSeconds: FRESH_AUTH_MAX_AGE_SECONDS,
  });
}
/** Staging/production entrypoint gate: lab configuration never serves. */
export function requireFirebaseStagingEnv(env: Record<string, unknown>): AuthEnvConfig {
  const config = parseAuthEnv(env);
  if (config.mode !== 'firebase-staging') throw new AuthConfigError('TELLMETOO_AUTH_MODE');
  return config;
}
/** Build the verifier strictly from the env contract; deps are test-only injection. */
export function createFirebaseVerifierFromEnv(
  env: Record<string, unknown>,
  deps: { fetcher?: typeof fetch; now?: () => number } = {},
) {
  const config = parseAuthEnv(env);
  return createFirebaseVerifier({
    projectId: config.projectId,
    clockSkewSeconds: config.clockSkewSeconds,
    maxTokenLifetimeSeconds: config.maxTokenLifetimeSeconds,
    fetcher: deps.fetcher,
    now: deps.now,
  });
}
