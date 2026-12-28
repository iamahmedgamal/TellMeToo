/** Production Worker handler factory for TellMeToo.
 *
 * src/index.mjs is the deployable entry (default export only, because workerd
 * rejects non-handler named exports from the entry module) and wires this
 * factory with no overrides. Overrides exist only so tests can inject a fake
 * JWKS fetcher / stub core; they are reachable by code import, never from
 * env, headers, or any request.
 *
 * Safety shape:
 *  - Fail closed: any missing/invalid production config => /healthz 503 with
 *    variable NAMES only (never values) and every /v1 route 503.
 *  - Lab variables (QNA_LOCAL_*) are stripped before the core sees env, and
 *    their presence is itself a misconfiguration, so a deployed Worker can
 *    never silently become the synthetic lab.
 *  - CORS is an exact-origin allowlist (QNA_CORS_ORIGINS). No wildcard, no
 *    reflection of unlisted origins. Requests without an Origin header
 *    (native apps, server-side monitors) are unaffected.
 *  - Top-level errors return a stable JSON shape; stacks, messages, tokens,
 *    receipt/OBS URLs and content never reach the response or the log line.
 */
import { fetchHandler, runScheduledAutomations } from '../worker.mjs';
import { createFirebaseVerifier, extractBearer, requireFirebaseStagingEnv } from './firebase-id-token.mjs';

const LAB_VARS = ['QNA_LOCAL_SYNTHETIC_ONLY', 'QNA_LOCAL_KEY', 'QNA_LOCAL_BODY_DEADLINE_MS', 'QNA_LOCAL_MEDIA_LAB'];
const PROJECT_ID = /^[a-z][a-z0-9-]{4,61}[a-z0-9]$/;
const HEX_KEY = /^[0-9a-f]{64}$/;
const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
const CORS_ALLOW_HEADERS = 'Authorization, Content-Type, Idempotency-Key, X-Adult-Guest-Proof';
const CORS_ALLOW_METHODS = 'GET, POST, PATCH, OPTIONS';

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return Response.json(data, { status, headers: { ...SECURITY_HEADERS, ...extraHeaders } });
}

/** Parse QNA_CORS_ORIGINS: comma-separated exact origins, https only
 * (http allowed for localhost/127.0.0.1 so `wrangler dev` web works).
 * Returns { origins:Set } or { error:'QNA_CORS_ORIGINS' }. Empty/unset is
 * valid and means: no browser origin may read responses (native-only). */
export function parseCorsOrigins(raw) {
  const origins = new Set();
  if (raw === undefined || raw === null || String(raw).trim() === '') return { origins };
  const parts = String(raw).split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length > 10) return { error: 'QNA_CORS_ORIGINS' };
  for (const part of parts) {
    let url;
    try { url = new URL(part); } catch { return { error: 'QNA_CORS_ORIGINS' }; }
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.origin !== part || url.username || url.password) return { error: 'QNA_CORS_ORIGINS' };
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return { error: 'QNA_CORS_ORIGINS' };
    origins.add(url.origin);
  }
  return { origins };
}

/** Validate the production env contract. Returns a list of variable NAMES
 * that are missing/invalid/forbidden — never values. Empty list = ready. */
export function validateProductionEnv(env = {}) {
  const problems = [];
  if (!env.DB || typeof env.DB.prepare !== 'function') problems.push('DB');
  if (env.QNA_ENVIRONMENT !== 'production') problems.push('QNA_ENVIRONMENT');
  if (!HEX_KEY.test(env.QNA_KEY || '')) problems.push('QNA_KEY');
  if (!PROJECT_ID.test(env.FIREBASE_PROJECT_ID || '')) problems.push('FIREBASE_PROJECT_ID');
  // Lane B auth env contract, enforced at this entrypoint: production must
  // declare TELLMETOO_AUTH_MODE='firebase-staging' exactly, a real (never
  // example/demo) project, no fixture JWK, canonical skew/lifetime. The
  // contract error carries the variable NAME only; surface it as-is.
  if (env.TELLMETOO_AUTH_MODE !== 'firebase-staging') problems.push('TELLMETOO_AUTH_MODE');
  else try { requireFirebaseStagingEnv(env); } catch (e) {
    const name = String(e?.message || '').split(': ').pop();
    if (/^[A-Z_]+$/.test(name) && !problems.includes(name)) problems.push(name);
    else if (!problems.includes('TELLMETOO_AUTH_MODE')) problems.push('TELLMETOO_AUTH_MODE');
  }
  for (const name of LAB_VARS) if (env[name] !== undefined && env[name] !== '') problems.push(name);
  if (parseCorsOrigins(env.QNA_CORS_ORIGINS).error) problems.push('QNA_CORS_ORIGINS');
  const ai = env.AI_TRIAGE_ENABLED;
  if (ai !== undefined && ai !== '' && ai !== '0' && ai !== '1') problems.push('AI_TRIAGE_ENABLED');
  if (ai === '1') {
    let urlOk = false;
    try { const u = new URL(env.AI_TRIAGE_URL || ''); urlOk = u.protocol === 'https:' && !u.username && !u.password; } catch { urlOk = false; }
    if (!urlOk) problems.push('AI_TRIAGE_URL');
    if (!env.AI_TRIAGE_MODEL) problems.push('AI_TRIAGE_MODEL');
    if (!env.AI_TRIAGE_API_KEY) problems.push('AI_TRIAGE_API_KEY');
  }
  for (const name of ['QNA_CRON_BATCH', 'QNA_CRON_AI_BATCH', 'QNA_CRON_ESCALATE_AFTER_SECONDS',
    'QNA_CRON_OVERDUE_HIGH_SECONDS', 'AI_TRIAGE_DAILY_LIMIT', 'AI_TRIAGE_TIMEOUT_MS']) {
    if (env[name] !== undefined && env[name] !== '' && !/^\d+$/.test(String(env[name]))) problems.push(name);
  }
  if (env.QNA_CRON_DRY_RUN !== undefined && env.QNA_CRON_DRY_RUN !== '' &&
      env.QNA_CRON_DRY_RUN !== '0' && env.QNA_CRON_DRY_RUN !== '1') problems.push('QNA_CRON_DRY_RUN');
  return problems;
}

/** Env as the core may see it: lab variables removed, everything else as-is. */
function coreEnv(env) {
  const out = { ...env };
  for (const name of LAB_VARS) delete out[name];
  return out;
}

function withCors(response, origin) {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!headers.has(k)) headers.set(k, v);
  if (origin) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.append('Vary', 'Origin');
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export function createProductionHandler(overrides = {}) {
  const coreFetch = overrides.fetchHandler || fetchHandler;
  const coreScheduled = overrides.runScheduledAutomations || runScheduledAutomations;
  const makeVerifier = overrides.createFirebaseVerifier || createFirebaseVerifier;
  // One verifier (and its JWKS cache) per project id per isolate.
  const verifiers = new Map();
  function verifierFor(env) {
    const projectId = env.FIREBASE_PROJECT_ID;
    if (!verifiers.has(projectId)) {
      const auth = requireFirebaseStagingEnv(env);
      verifiers.set(projectId, makeVerifier({
        projectId,
        clockSkewSeconds: auth.clockSkewSeconds,
        maxTokenLifetimeSeconds: auth.maxTokenLifetimeSeconds,
        ...(overrides.fetcher ? { fetcher: overrides.fetcher } : {}),
      }));
    }
    return verifiers.get(projectId);
  }

  async function fetch(req, env = {}) {
    const url = new URL(req.url);
    const problems = validateProductionEnv(env);
    // Shallow health: config shape only, no D1 query, so unauthenticated
    // health hits cannot burn database quota. Names only, never values.
    if (url.pathname === '/healthz' || url.pathname === '/health') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return jsonResponse({ error: 'method_not_allowed' }, 405, { Allow: 'GET, HEAD' });
      }
      const ok = problems.length === 0;
      const body = ok
        ? { ok: true, service: 'tellmetoo-worker', environment: 'production', version: env.QNA_VERSION || null }
        : { ok: false, error: 'misconfigured', problems };
      const res = jsonResponse(body, ok ? 200 : 503);
      return req.method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res;
    }
    if (problems.length) return jsonResponse({ error: 'not_available' }, 503);

    const { origins } = parseCorsOrigins(env.QNA_CORS_ORIGINS);
    const origin = req.headers.get('Origin');
    const originAllowed = origin !== null && origins.has(origin);
    if (req.method === 'OPTIONS') {
      // Preflight: only for allowlisted origins and the real method set.
      const requested = req.headers.get('Access-Control-Request-Method');
      if (!originAllowed || !['GET', 'POST', 'PATCH'].includes(requested || '')) {
        return jsonResponse({ error: 'origin_not_allowed' }, 403);
      }
      return new Response(null, {
        status: 204,
        headers: {
          ...SECURITY_HEADERS,
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Methods': CORS_ALLOW_METHODS,
          'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS,
          'Access-Control-Max-Age': '600',
          Vary: 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers',
        },
      });
    }
    // A browser origin that is not allowlisted gets a clear refusal instead
    // of a response it cannot read. No Origin (native/server) passes through.
    if (origin !== null && !originAllowed) return jsonResponse({ error: 'origin_not_allowed' }, 403);

    try {
      const verify = verifierFor(env);
      const res = await coreFetch(req, coreEnv(env), (r) => verify(extractBearer(r.headers)));
      return withCors(res, originAllowed ? origin : null);
    } catch {
      // Stable shape only. The core already maps its own errors; anything
      // reaching here is unexpected and must not leak internals.
      return withCors(jsonResponse({ error: 'internal_error' }, 500), originAllowed ? origin : null);
    }
  }

  async function scheduled(event, env = {}, ctx) {
    const problems = validateProductionEnv(env);
    if (problems.length) {
      // Names only; a misconfigured cron must be visible, never silent,
      // and must not run retention/AI work against a half-set env.
      console.error('tellmetoo cron skipped: misconfigured', problems.join(','));
      return { ok: false, skipped: 'misconfigured', problems };
    }
    const run = coreScheduled(coreEnv(env));
    ctx?.waitUntil?.(run);
    return run;
  }

  return { fetch, scheduled };
}
