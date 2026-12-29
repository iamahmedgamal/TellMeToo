/** GENERATED from auth-verifier/auth/firebase-id-token.ts by stripTypeScriptTypes.
 * Do not hand-edit: change the canonical TypeScript, regenerate this file,
 * and keep test/production-entry.test.mjs drift guard green. Pure JS so the
 * production entry bundles/runs in workerd without a TS step. */
const GOOGLE_JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const ALG = {
    name: 'RSASSA-PKCS1-v1_5',
    hash: 'SHA-256'
};
const KID = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_TOKEN = 16384;
const MAX_JWKS_BYTES = 65536;
export const FRESH_AUTH_MAX_AGE_SECONDS = 300;
export class FirebaseAuthError extends Error {
    code;
    constructor(code){
        super(code);
        this.code = code;
        this.name = 'FirebaseAuthError';
    }
}
function invalid() {
    throw new FirebaseAuthError('invalid-token');
}
function unavailable() {
    throw new FirebaseAuthError('keys-unavailable');
}
function revocationUnavailable() {
    throw new FirebaseAuthError('revocation-unavailable');
}
function object(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid();
    return value;
}
function bytes(s) {
    if (!s || !/^[A-Za-z0-9_-]+$/.test(s) || s.length % 4 === 1) invalid();
    try {
        const raw = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
        if (btoa(raw).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_') !== s) invalid();
        const out = new Uint8Array(raw.length);
        for(let i = 0; i < raw.length; i++)out[i] = raw.charCodeAt(i);
        return out;
    } catch  {
        return invalid();
    }
}
function assertNoDuplicateKeys(text, fail) {
    let i = 0;
    const ws = ()=>{
        while(i < text.length && ' \t\n\r'.includes(text[i]))i++;
    };
    const string = ()=>{
        if (text[i] !== '"') fail();
        i++;
        let out = '';
        while(i < text.length){
            const ch = text[i++];
            if (ch === '"') return out;
            if (ch < ' ') fail();
            if (ch !== '\\') {
                out += ch;
                continue;
            }
            const esc = text[i++];
            const simple = {
                '"': '"',
                '\\': '\\',
                '/': '/',
                b: '\b',
                f: '\f',
                n: '\n',
                r: '\r',
                t: '\t'
            };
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
    const value = (depth)=>{
        if (depth > 64) fail();
        ws();
        const ch = text[i];
        if (ch === '{') {
            i++;
            ws();
            const seen = new Set();
            if (text[i] === '}') {
                i++;
                return;
            }
            for(;;){
                ws();
                const key = string();
                if (key === '__proto__' || seen.has(key)) fail();
                seen.add(key);
                ws();
                if (text[i++] !== ':') fail();
                value(depth + 1);
                ws();
                if (text[i] === ',') {
                    i++;
                    continue;
                }
                if (text[i++] === '}') return;
                fail();
            }
        } else if (ch === '[') {
            i++;
            ws();
            if (text[i] === ']') {
                i++;
                return;
            }
            for(;;){
                value(depth + 1);
                ws();
                if (text[i] === ',') {
                    i++;
                    continue;
                }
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
function json(s) {
    try {
        const text = new TextDecoder('utf-8', {
            fatal: true
        }).decode(bytes(s));
        assertNoDuplicateKeys(text, invalid);
        return object(JSON.parse(text));
    } catch  {
        return invalid();
    }
}
function seconds(value) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) invalid();
    return value;
}
export function extractBearer(headers) {
    const header = headers.get('Authorization');
    const match = header?.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i);
    if (!match || match[1].length > MAX_TOKEN) invalid();
    return match[1];
}
export function assertAuthNotRevoked(identity, tokensValidAfterMs) {
    if (tokensValidAfterMs === null || tokensValidAfterMs === undefined || tokensValidAfterMs === 0) return;
    if (!Number.isSafeInteger(identity?.authTime) || !Number.isSafeInteger(tokensValidAfterMs) || tokensValidAfterMs < 0) invalid();
    if (identity.authTime * 1000 < tokensValidAfterMs) invalid();
}
export function createRevocationChecker(lookup, opts = {}) {
    if (typeof lookup !== 'function') throw new Error('Invalid revocation lookup');
    const timeoutMs = opts.timeoutMs ?? 2000;
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 10000) throw new Error('Invalid revocation timeout');
    return async function assertIdentityNotRevoked(identity) {
        if (typeof identity?.uid !== 'string' || identity.uid.length === 0 || identity.uid.length > 128 || /[\u0000-\u0020\u007f]/.test(identity.uid) || !Number.isSafeInteger(identity.authTime)) invalid();
        const controller = new AbortController();
        let timer;
        let state;
        try {
            state = await Promise.race([
                Promise.resolve().then(()=>lookup(identity.uid, controller.signal)),
                new Promise((_, reject)=>{
                    timer = setTimeout(()=>{
                        controller.abort();
                        reject(new Error('revocation lookup timeout'));
                    }, timeoutMs);
                })
            ]);
        } catch  {
            return revocationUnavailable();
        } finally{
            if (timer !== undefined) clearTimeout(timer);
        }
        if (state === null) invalid();
        if (typeof state !== 'object' || Array.isArray(state)) revocationUnavailable();
        const { status, tokensValidAfterMs } = state;
        if (status !== 'active' && status !== 'disabled' && status !== 'revoked' && status !== 'suspended' && status !== 'deleted') revocationUnavailable();
        if (tokensValidAfterMs !== null && (!Number.isSafeInteger(tokensValidAfterMs) || tokensValidAfterMs < 0)) revocationUnavailable();
        if (status !== 'active') invalid();
        assertAuthNotRevoked(identity, tokensValidAfterMs);
    };
}
export function assertFreshAuth(identity, maxAgeSeconds, nowMs = Date.now()) {
    if (!Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 0 || maxAgeSeconds > 86400 || !Number.isFinite(nowMs)) {
        throw new Error('Invalid fresh-auth policy');
    }
    const stale = ()=>{
        throw new FirebaseAuthError('fresh-auth-required');
    };
    if (!Number.isSafeInteger(identity?.authTime)) stale();
    const nowSec = Math.floor(nowMs / 1000);
    if (identity.authTime - nowSec > 300 || nowSec - identity.authTime > maxAgeSeconds) stale();
}
function maxAge(response) {
    const cache = response.headers.get('Cache-Control') || '';
    if (/(^|,)\s*(?:no-cache|no-store)\s*(?:,|$)/i.test(cache)) return 0;
    const match = cache.match(/(?:^|,)\s*max-age\s*=\s*(\d+)\s*(?:,|$)/i);
    const age = response.headers.get('Age');
    const ageSec = age === null ? 0 : /^\d+$/.test(age) ? Number(age) : Infinity;
    return match ? Math.max(0, Math.min(86400, Number(match[1]) - ageSec)) * 1000 : 0;
}
async function readCapped(response) {
    if (!response.body) {
        const raw = await response.text();
        if (new TextEncoder().encode(raw).length > MAX_JWKS_BYTES) unavailable();
        return raw;
    }
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    for(;;){
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > MAX_JWKS_BYTES) {
            await reader.cancel().catch(()=>{});
            unavailable();
        }
        chunks.push(value);
    }
    const body = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks){
        body.set(chunk, offset);
        offset += chunk.length;
    }
    try {
        return new TextDecoder('utf-8', {
            fatal: true
        }).decode(body);
    } catch  {
        return unavailable();
    }
}
export function createFirebaseVerifier(opts) {
    if (!/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(opts.projectId)) throw new Error('Invalid configured project ID');
    const clockSkew = opts.clockSkewSeconds ?? 0;
    if (!Number.isSafeInteger(clockSkew) || clockSkew < 0 || clockSkew > 300) throw new Error('Invalid clock skew');
    const maxLifetime = opts.maxTokenLifetimeSeconds ?? 3900;
    if (!Number.isSafeInteger(maxLifetime) || maxLifetime < 60 || maxLifetime > 7200) throw new Error('Invalid max token lifetime');
    const issuer = `https://securetoken.google.com/${opts.projectId}`;
    const fetcher = opts.fetcher ?? fetch;
    const now = opts.now ?? Date.now;
    let cache;
    let inFlight;
    let nextUnknownRefresh = 0;
    let retryAfterFailure = 0;
    async function refresh() {
        if (inFlight) return inFlight;
        if (now() < retryAfterFailure) unavailable();
        inFlight = (async ()=>{
            try {
                const start = now();
                if (!Number.isFinite(start)) unavailable();
                const response = await fetcher(GOOGLE_JWKS, {
                    redirect: 'manual', // Workers refuse 'error'; a redirect is not ok, so it still fails below
                    headers: {
                        Accept: 'application/json'
                    },
                    signal: AbortSignal.timeout(5000)
                });
                if (!response.ok) unavailable();
                const raw = await readCapped(response);
                assertNoDuplicateKeys(raw, unavailable);
                const doc = object(JSON.parse(raw));
                if (!Array.isArray(doc.keys) || doc.keys.length === 0 || doc.keys.length > 32) unavailable();
                const keys = new Map();
                for (const val of doc.keys){
                    const k = object(val);
                    if (typeof k.kid !== 'string' || !KID.test(k.kid) || keys.has(k.kid) || k.kty !== 'RSA' || k.alg !== undefined && k.alg !== 'RS256' || k.use !== undefined && k.use !== 'sig' || typeof k.n !== 'string' || typeof k.e !== 'string') unavailable();
                    if (k.key_ops !== undefined && (!Array.isArray(k.key_ops) || k.key_ops.length === 0 || !k.key_ops.every((op)=>op === 'verify'))) unavailable();
                    const modulus = bytes(k.n);
                    if (modulus.length < 256 || modulus[0] === 0 || modulus.length === 256 && modulus[0] < 128 || modulus.length > 1024 || modulus[modulus.length - 1] % 2 === 0) unavailable();
                    const exponent = bytes(k.e);
                    if (exponent.length > 8 || exponent[0] === 0 || exponent[exponent.length - 1] % 2 === 0) unavailable();
                    let eValue = 0n;
                    for (const byte of exponent)eValue = eValue << 8n | BigInt(byte);
                    if (eValue < 3n) unavailable();
                    const imported = await crypto.subtle.importKey('jwk', {
                        kty: 'RSA',
                        n: k.n,
                        e: k.e,
                        alg: 'RS256',
                        ext: true,
                        key_ops: [
                            'verify'
                        ]
                    }, ALG, false, [
                        'verify'
                    ]);
                    keys.set(k.kid, imported);
                }
                const fresh = {
                    keys,
                    expires: start + maxAge(response)
                };
                cache = fresh;
                retryAfterFailure = 0;
                return fresh;
            } catch  {
                retryAfterFailure = now() + 5000;
                return unavailable();
            }
        })();
        try {
            return await inFlight;
        } finally{
            inFlight = undefined;
        }
    }
    async function key(kid) {
        let current = cache;
        if (!current || now() >= current.expires) {
            current = await refresh();
            nextUnknownRefresh = now() + 30000;
            const k = current.keys.get(kid);
            if (!k) invalid();
            return k;
        }
        const existing = current.keys.get(kid);
        if (existing) return existing;
        if (!inFlight && now() < nextUnknownRefresh) invalid();
        nextUnknownRefresh = now() + 30000;
        current = await refresh();
        const k = current.keys.get(kid);
        if (!k) invalid();
        return k;
    }
    return async function verify(token) {
        if (typeof token !== 'string' || token.length > MAX_TOKEN) invalid();
        const p = token.split('.');
        if (p.length !== 3) invalid();
        const h = json(p[0]), c = json(p[1]);
        if (Object.keys(h).some((x)=>x !== 'alg' && x !== 'kid' && x !== 'typ') || h.alg !== 'RS256' || typeof h.kid !== 'string' || !KID.test(h.kid) || h.typ !== 'JWT') invalid();
        if (c.iss !== issuer || c.aud !== opts.projectId || typeof c.sub !== 'string' || c.sub.length === 0 || c.sub.length > 128 || /[\u0000-\u0020\u007f]/.test(c.sub) || c.user_id !== undefined && c.user_id !== c.sub) invalid();
        const issuedAt = seconds(c.iat), expiresAt = seconds(c.exp), authTime = seconds(c.auth_time);
        if (expiresAt - issuedAt > maxLifetime) invalid();
        const temporal = ()=>{
            const t = Math.floor(now() / 1000);
            if (!Number.isFinite(t) || issuedAt > t + clockSkew || authTime > t + clockSkew || authTime > issuedAt || expiresAt <= t || expiresAt <= issuedAt) invalid();
        };
        temporal();
        const signature = bytes(p[2]);
        const publicKey = await key(h.kid);
        const rsa = publicKey.algorithm;
        if (signature.length !== Math.ceil(rsa.modulusLength / 8)) invalid();
        let verified = false;
        try {
            verified = await crypto.subtle.verify(ALG, publicKey, signature, new TextEncoder().encode(p[0] + '.' + p[1]));
        } catch  {
            return invalid();
        }
        if (!verified) invalid();
        temporal();
        const firebase = c.firebase === undefined ? null : object(c.firebase);
        if (firebase?.tenant !== undefined) invalid();
        const rawProvider = firebase?.sign_in_provider;
        if (rawProvider !== undefined && (typeof rawProvider !== 'string' || rawProvider.length === 0 || rawProvider.length > 128 || /[\u0000-\u0020\u007f]/.test(rawProvider))) invalid();
        const provider = typeof rawProvider === 'string' ? rawProvider : null;
        return Object.freeze({
            uid: c.sub,
            authTime,
            issuedAt,
            expiresAt,
            provider,
            // Only a Google-verified address is kept; anything else is dropped.
            email: c.email_verified === true && typeof c.email === 'string' && c.email.length <= 254 ? c.email : null
        });
    };
}
export class AuthConfigError extends Error {
    code = 'auth-config-invalid';
    constructor(variable){
        super(`Invalid auth configuration: ${variable}`);
        this.name = 'AuthConfigError';
    }
}
const PROJECT_ID = /^[a-z][a-z0-9-]{4,61}[a-z0-9]$/;
function envInteger(env, name, fallback, min, max) {
    const raw = env[name];
    if (raw === undefined || raw === '') return fallback;
    const value = typeof raw === 'number' ? raw : typeof raw === 'string' && /^(0|[1-9]\d*)$/.test(raw) ? Number(raw) : NaN;
    if (!Number.isSafeInteger(value) || value < min || value > max) throw new AuthConfigError(name);
    return value;
}
export function parseAuthEnv(env) {
    if (env === null || typeof env !== 'object' || Array.isArray(env)) throw new AuthConfigError('env');
    const mode = env.TELLMETOO_AUTH_MODE;
    if (mode !== 'firebase-staging' && mode !== 'lab-synthetic') throw new AuthConfigError('TELLMETOO_AUTH_MODE');
    const syntheticFlag = env.QNA_LOCAL_SYNTHETIC_ONLY;
    const rawProject = env.FIREBASE_PROJECT_ID;
    let projectId;
    if (mode === 'firebase-staging') {
        if (syntheticFlag !== undefined && syntheticFlag !== '') throw new AuthConfigError('QNA_LOCAL_SYNTHETIC_ONLY');
        if (env.FIXTURE_PUBLIC_JWK !== undefined) throw new AuthConfigError('FIXTURE_PUBLIC_JWK');
        if (typeof rawProject !== 'string' || !PROJECT_ID.test(rawProject) || rawProject === 'example-qna-staging' || rawProject.startsWith('demo-')) {
            throw new AuthConfigError('FIREBASE_PROJECT_ID');
        }
        projectId = rawProject;
    } else {
        if (syntheticFlag !== 'explicit-local-test') throw new AuthConfigError('QNA_LOCAL_SYNTHETIC_ONLY');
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
        freshAuthMaxAgeSeconds: FRESH_AUTH_MAX_AGE_SECONDS
    });
}
export function requireFirebaseStagingEnv(env) {
    const config = parseAuthEnv(env);
    if (config.mode !== 'firebase-staging') throw new AuthConfigError('TELLMETOO_AUTH_MODE');
    return config;
}
export function createFirebaseVerifierFromEnv(env, deps = {}) {
    const config = parseAuthEnv(env);
    return createFirebaseVerifier({
        projectId: config.projectId,
        clockSkewSeconds: config.clockSkewSeconds,
        maxTokenLifetimeSeconds: config.maxTokenLifetimeSeconds,
        fetcher: deps.fetcher,
        now: deps.now
    });
}
