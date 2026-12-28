import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { randomBytes, createHash, createHmac, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { createProductionHandler, validateProductionEnv, parseCorsOrigins } from '../src/production.mjs';
import { fetchHandler, runScheduledAutomations } from '../worker.mjs';

const project = 'tellmetoo-test-project';
const key = randomBytes(32).toString('hex');
const goodEnv = () => ({
  DB: { prepare() {} },
  QNA_ENVIRONMENT: 'production',
  TELLMETOO_AUTH_MODE: 'firebase-staging',
  QNA_KEY: key,
  FIREBASE_PROJECT_ID: project,
  QNA_CORS_ORIGINS: 'https://app.example.test',
});

// --- Unit: env contract, CORS parsing, health, top-level errors ---

test('env contract: good env passes; problems are names only, never values', () => {
  assert.deepEqual(validateProductionEnv(goodEnv()), []);
  const bad = validateProductionEnv({ QNA_KEY: 'not-a-key', QNA_LOCAL_KEY: key, AI_TRIAGE_ENABLED: '1' });
  for (const name of ['DB', 'QNA_ENVIRONMENT', 'QNA_KEY', 'FIREBASE_PROJECT_ID', 'QNA_LOCAL_KEY',
    'AI_TRIAGE_URL', 'AI_TRIAGE_MODEL', 'AI_TRIAGE_API_KEY']) assert.ok(bad.includes(name), name);
  assert.ok(!JSON.stringify(bad).includes(key));
  assert.deepEqual(validateProductionEnv({ ...goodEnv(), QNA_LOCAL_MEDIA_LAB: 'explicit-local-media-test' }), ['QNA_LOCAL_MEDIA_LAB']);
  assert.deepEqual(validateProductionEnv({ ...goodEnv(), QNA_CORS_ORIGINS: '*' }), ['QNA_CORS_ORIGINS']);
  assert.deepEqual(validateProductionEnv({ ...goodEnv(), QNA_CORS_ORIGINS: 'http://app.example.test' }), ['QNA_CORS_ORIGINS']);
  assert.deepEqual(validateProductionEnv({ ...goodEnv(), QNA_CORS_ORIGINS: 'http://localhost:5173' }), []);
  // Lane B contract at the production entry: lab/missing mode, example/demo
  // project and fixture JWK all fail closed with names only.
  assert.deepEqual(validateProductionEnv({ ...goodEnv(), TELLMETOO_AUTH_MODE: 'lab-synthetic' }), ['TELLMETOO_AUTH_MODE']);
  const noMode = goodEnv(); delete noMode.TELLMETOO_AUTH_MODE;
  assert.deepEqual(validateProductionEnv(noMode), ['TELLMETOO_AUTH_MODE']);
  assert.deepEqual(validateProductionEnv({ ...goodEnv(), FIREBASE_PROJECT_ID: 'example-qna-staging' }), ['FIREBASE_PROJECT_ID']);
  assert.deepEqual(validateProductionEnv({ ...goodEnv(), FIREBASE_PROJECT_ID: 'demo-tellmetoo' }), ['FIREBASE_PROJECT_ID']);
  assert.deepEqual(validateProductionEnv({ ...goodEnv(), FIXTURE_PUBLIC_JWK: '{}' }), ['FIXTURE_PUBLIC_JWK']);
  assert.deepEqual(validateProductionEnv({ ...goodEnv(), FIREBASE_CLOCK_SKEW_SECONDS: '999' }), ['FIREBASE_CLOCK_SKEW_SECONDS']);
});

test('CORS origins: exact https allowlist, no wildcard/path/credentials', () => {
  assert.deepEqual([...parseCorsOrigins('https://a.example.test, https://b.example.test').origins],
    ['https://a.example.test', 'https://b.example.test']);
  for (const raw of ['*', 'https://a.example.test/path', 'https://user@a.example.test', 'a.example.test'])
    assert.equal(parseCorsOrigins(raw).error, 'QNA_CORS_ORIGINS', raw);
  assert.equal(parseCorsOrigins('').origins.size, 0);
  assert.equal(parseCorsOrigins(undefined).origins.size, 0);
});

test('health: shallow ok / misconfigured 503 names only / HEAD / 405', async () => {
  const h = createProductionHandler();
  const ok = await h.fetch(new Request('http://x.test/healthz'), { ...goodEnv(), QNA_VERSION: 'v-test' });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true, service: 'tellmetoo-worker', environment: 'production', version: 'v-test' });
  assert.equal(ok.headers.get('Cache-Control'), 'no-store');
  const bad = await h.fetch(new Request('http://x.test/healthz'), { QNA_KEY: key });
  assert.equal(bad.status, 503);
  const body = await bad.json();
  assert.equal(body.ok, false);
  assert.ok(body.problems.includes('FIREBASE_PROJECT_ID'));
  assert.ok(!JSON.stringify(body).includes(key));
  const head = await h.fetch(new Request('http://x.test/healthz', { method: 'HEAD' }), goodEnv());
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal((await h.fetch(new Request('http://x.test/healthz', { method: 'POST' }), goodEnv())).status, 405);
  // Misconfigured /v1 is down, never a lab fallback.
  const down = await h.fetch(new Request('http://x.test/v1/me'), { QNA_LOCAL_SYNTHETIC_ONLY: 'explicit-local-test', QNA_LOCAL_KEY: key, DB: { prepare() {} } });
  assert.equal(down.status, 503);
});

test('top-level error: stable JSON, no internals leaked', async () => {
  const h = createProductionHandler({
    fetchHandler: async () => { throw new Error('secret stack detail'); },
    createFirebaseVerifier: () => async () => { throw new Error('unused'); },
  });
  const res = await h.fetch(new Request('http://x.test/v1/me', { headers: { Origin: 'https://app.example.test' } }), goodEnv());
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'internal_error' });
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://app.example.test');
});

test('scheduled: misconfigured skips visibly; configured passes stripped env', async () => {
  let seen = null;
  const h = createProductionHandler({ runScheduledAutomations: async (env) => { seen = env; return { ok: true }; } });
  const skipped = await h.scheduled({}, { QNA_KEY: key }, null);
  assert.equal(skipped.skipped, 'misconfigured');
  assert.equal(seen, null);
  const ran = await h.scheduled({}, goodEnv(), null);
  assert.equal(ran.ok, true);
  assert.equal(seen.QNA_ENVIRONMENT, 'production');
});

test('entry/config files: default-only export, placeholders, names-only vars, verifier drift', async () => {
  const index = await readFile('src/index.mjs', 'utf8');
  assert.deepEqual(index.match(/^export .*$/gm), ['export default createProductionHandler();']);
  const wranglerRaw = await readFile('wrangler.jsonc', 'utf8');
  const wrangler = JSON.parse(wranglerRaw.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n'));
  assert.equal(wrangler.main, 'src/index.mjs');
  assert.equal(wrangler.workers_dev, false);
  assert.equal(wrangler.preview_urls, false);
  assert.equal(wrangler.observability.enabled, false);
  assert.deepEqual(wrangler.triggers.crons, ['0 * * * *']);
  assert.equal(wrangler.d1_databases[0].binding, 'DB');
  assert.equal(wrangler.d1_databases[0].migrations_dir, 'migrations');
  assert.ok(!Object.keys(wrangler.vars).some((k) => k.startsWith('QNA_LOCAL_')));
  assert.ok(!/[0-9a-f]{64}/.test(wranglerRaw), 'no key-shaped value in wrangler config');
  const devVars = await readFile('.dev.vars.example', 'utf8');
  assert.ok(/^QNA_KEY=$/m.test(devVars) && /^AI_TRIAGE_API_KEY=$/m.test(devVars));
  assert.ok(!/^[A-Z_]+=[0-9a-f]{32,}$/m.test(devVars), 'no secret-shaped value in .dev.vars.example');
  const canonical = await readFile('../auth-verifier/auth/firebase-id-token.ts', 'utf8');
  const generated = await readFile('src/firebase-id-token.mjs', 'utf8');
  assert.ok(generated.includes('GENERATED from auth-verifier/auth/firebase-id-token.ts'));
  assert.ok(generated.endsWith(stripTypeScriptTypes(canonical, { mode: 'transform' })), 'verifier copy drifted');
});

// --- Integration: real workerd + D1, migrations 0001-0008, generated RSA ---

const pair = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true, ['sign', 'verify']);
const jwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'prod-test-key', alg: 'RS256', use: 'sig' };
const encode = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
async function token(sub = 'fb-user-1', claims = {}) {
  const t = Math.floor(Date.now() / 1000);
  const body = encode({ alg: 'RS256', kid: 'prod-test-key', typ: 'JWT' }) + '.' + encode({
    iss: 'https://securetoken.google.com/' + project, aud: project, sub,
    iat: t, auth_time: t - 1, exp: t + 600, firebase: { sign_in_provider: 'google.com' }, ...claims,
  });
  return body + '.' + Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(body))).toString('base64url');
}

const [productionSrc, verifierSrc, workerSrc] = await Promise.all([
  readFile('src/production.mjs', 'utf8'), readFile('src/firebase-id-token.mjs', 'utf8'), readFile('worker.mjs', 'utf8'),
]);
const entry = `import {createProductionHandler} from './src/production.mjs';
export default createProductionHandler({fetcher: async (url, init) => {
  if (url !== 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com' || init.redirect !== 'error') throw new Error('fixture blocked');
  return Response.json({keys: [${JSON.stringify(jwk)}]}, {headers: {'Cache-Control': 'max-age=60'}});
}});`;
const mf = new Miniflare(convertV4MiniflareOptions({
  modules: [
    { type: 'ESModule', path: 'entry.mjs', contents: entry },
    { type: 'ESModule', path: 'src/production.mjs', contents: productionSrc },
    { type: 'ESModule', path: 'src/firebase-id-token.mjs', contents: verifierSrc },
    { type: 'ESModule', path: 'worker.mjs', contents: workerSrc },
  ],
  compatibilityDate: '2025-08-01',
  d1Databases: { DB: 'tellmetoo-prod-entry-test' },
  bindings: {
    QNA_ENVIRONMENT: 'production', TELLMETOO_AUTH_MODE: 'firebase-staging',
    QNA_KEY: key, FIREBASE_PROJECT_ID: project,
    QNA_CORS_ORIGINS: 'https://app.example.test,https://obs.example.test', QNA_VERSION: 'test',
  },
}));
const db = await mf.getD1Database('DB');
for (const file of ['0001-core.sql', '0002-usage-guard.sql', '0003-recipient-safety.sql',
  '0004-admin-overview-index.sql', '0005-retention-indexes.sql', '0006-revocation-cutoff.sql',
  '0007-polls-event-window.sql', '0008-production-identity.sql']) {
  const sql = (await readFile('migrations/' + file, 'utf8')).replace(/^--.*$/gm, '');
  if (sql.includes('CREATE TRIGGER')) await db.prepare(sql).run();
  else await db.batch(sql.split(';').map((s) => s.trim()).filter(Boolean).map((s) => db.prepare(s)));
}
const syntheticRaw = randomBytes(32).toString('base64url');
await db.batch([
  db.prepare("INSERT INTO accounts VALUES('prod-user','user',1,1,1)"),
  db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES('prod-user','produser','Prod User','initials')"),
  db.prepare("INSERT INTO firebase_identities(firebase_uid,uid) VALUES('fb-user-1','prod-user')"),
  db.prepare("INSERT INTO accounts VALUES('prod-user-2','user',1,1,1)"),
  db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES('prod-user-2','produser2','Prod User Two','teal')"),
  db.prepare("INSERT INTO firebase_identities(firebase_uid,uid) VALUES('fb-user-2','prod-user-2')"),
  db.prepare("INSERT INTO accounts VALUES('prod-admin','admin',1,1,1)"),
  db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES('prod-admin','prodadmin','Prod Admin','slate')"),
  db.prepare("INSERT INTO firebase_identities(firebase_uid,uid) VALUES('fb-admin','prod-admin')"),
  db.prepare("INSERT INTO accounts VALUES('fixture-user','user',1,1,1)"),
  db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES('fixture-user','fixtureuser','Fixture User','sand')"),
  db.prepare("INSERT INTO firebase_fixture_identities(firebase_uid,uid) VALUES('fb-fixture-only','fixture-user')"),
  db.prepare("INSERT INTO accounts VALUES('minor-user','user',0,1,1)"),
  db.prepare("INSERT INTO profiles(uid,username,display_name,avatar) VALUES('minor-user','minoruser','Minor User','olive')"),
  db.prepare("INSERT INTO firebase_identities(firebase_uid,uid) VALUES('fb-minor','minor-user')"),
  db.prepare('INSERT INTO synthetic_tokens VALUES(?,?,?)')
    .bind(createHash('sha256').update(syntheticRaw).digest('hex'), 'prod-user', Math.floor(Date.now() / 1000) + 3600),
]);
let counter = 0;
async function call(path, { bearer, method = 'GET', body, headers = {} } = {}) {
  const h = { ...headers };
  if (bearer) h.Authorization = 'Bearer ' + bearer;
  if (method !== 'GET') { h['Idempotency-Key'] = 'prod-test-' + (++counter); h['Content-Type'] = 'application/json'; }
  const res = await mf.dispatchFetch('http://local.test' + path,
    { method, headers: h, body: method === 'GET' || method === 'OPTIONS' ? undefined : JSON.stringify(body ?? {}) });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
}

try {
  await test('migration 0008 shape: identity table, unique uid, cutoff check', async () => {
    const cols = (await db.prepare('PRAGMA table_info(firebase_identities)').all()).results.map((r) => r.name);
    assert.deepEqual(cols, ['firebase_uid', 'uid', 'tokens_valid_after_ms', 'created', 'updated']);
    await assert.rejects(db.prepare("INSERT INTO firebase_identities(firebase_uid,uid,tokens_valid_after_ms) VALUES('fb-x','prod-user',-1)").run());
    await assert.rejects(db.prepare("INSERT INTO firebase_identities(firebase_uid,uid) VALUES('fb-y','prod-user')").run());
  });

  await test('production media lab path is unavailable with no binary route or binding', async () => {
    const r=await call('/local-media/v1/me/profile-photo');assert.equal(r.status,404);
  });

  await test('prod health + CORS preflight/actual/disallowed through workerd', async () => {
    const health = await call('/healthz');
    assert.deepEqual([health.status, health.body.ok, health.body.environment], [200, true, 'production']);
    const pre = await call('/v1/me', { method: 'OPTIONS', headers: { Origin: 'https://app.example.test', 'Access-Control-Request-Method': 'POST' } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'https://app.example.test');
    assert.match(pre.headers.get('Access-Control-Allow-Headers'), /Idempotency-Key/);
    const preBad = await call('/v1/me', { method: 'OPTIONS', headers: { Origin: 'https://evil.example.test', 'Access-Control-Request-Method': 'POST' } });
    assert.equal(preBad.status, 403);
    const actual = await call('/v1/me', { bearer: await token(), headers: { Origin: 'https://app.example.test' } });
    assert.equal(actual.status, 200);
    assert.equal(actual.headers.get('Access-Control-Allow-Origin'), 'https://app.example.test');
    const blocked = await call('/v1/me', { bearer: await token(), headers: { Origin: 'https://evil.example.test' } });
    assert.deepEqual([blocked.status, blocked.body], [403, { error: 'origin_not_allowed' }]);
  });

  await test('Firebase JWT maps via 0008 table only; fixture/synthetic/unknown/minor fail closed', async () => {
    const me = await call('/v1/me', { bearer: await token() });
    assert.deepEqual([me.status, me.body.profile.username, me.body.role], [200, 'produser', 'user']);
    assert.equal((await call('/v1/me', { bearer: await token('fb-fixture-only') })).status, 401);
    assert.equal((await call('/v1/me', { bearer: syntheticRaw })).status, 401);
    assert.equal((await call('/v1/me', { bearer: await token('fb-unknown') })).status, 401);
    assert.equal((await call('/v1/me', { bearer: await token('fb-minor') })).status, 403);
    assert.equal((await call('/v1/me', { bearer: await token('fb-user-1', { aud: 'another-project' }) })).status, 401);
    assert.equal((await call('/v1/me')).status, 401);
  });

  await test('fresh-auth + revocation cutoff enforced on production identity table', async () => {
    const t = Math.floor(Date.now() / 1000);
    const stale = await token('fb-user-1', { iat: t, auth_time: t - 3600, exp: t + 600 });
    assert.equal((await call('/v1/me', { bearer: stale })).status, 200);
    assert.deepEqual([(await call('/v1/me/export', { bearer: stale })).status], [401]);
    const cutoff = t * 1000;
    await db.prepare("UPDATE firebase_identities SET tokens_valid_after_ms=? WHERE firebase_uid='fb-user-1'").bind(cutoff).run();
    assert.equal((await call('/v1/me', { bearer: await token('fb-user-1', { iat: t - 120, auth_time: t - 120, exp: t + 600 }) })).status, 401);
    assert.equal((await call('/v1/me', { bearer: await token('fb-user-1', { iat: t, auth_time: t, exp: t + 600 }) })).status, 200);
    await db.prepare("UPDATE firebase_identities SET tokens_valid_after_ms=0 WHERE firebase_uid='fb-user-1'").run();
  });

  await test('guest adult-proof fails closed in production even with a valid cap', async () => {
    await call('/v1/me/settings', { bearer: await token(), method: 'PATCH', body: { allowGuest: true } });
    const capKey = createHmac('sha256', Buffer.from(key, 'hex')).update('qna-d1-cap-v1').digest();
    const body = Buffer.from(JSON.stringify({
      purpose: 'adult_guest', adult: true, terms: true,
      handle: 'synthetic-adult-' + randomUUID(), jti: randomUUID(), exp: Math.floor(Date.now() / 1000) + 300,
    })).toString('base64url');
    const proof = body + '.' + createHmac('sha256', capKey).update(body).digest('base64url');
    const res = await call('/v1/guest/produser/challenge', { method: 'POST', body: { adultProof: proof } });
    assert.deepEqual([res.status, res.body], [403, { error: 'guest_disabled' }]);
  });

  await test('private confession stays private; admin overview reports production mode', async () => {
    const sent = await call('/v1/questions', {
      bearer: await token('fb-user-2'), method: 'POST',
      body: { recipientUsername: 'produser', text: 'اعتراف خاص', kind: 'confession', visibility: 'private', anonymous: true, consentToPublic: false },
    });
    assert.equal(sent.status, 200);
    const inbox = await call('/v1/inbox', { bearer: await token() });
    assert.equal(inbox.body.items[0].sender, null);
    const answers = await call('/v1/profiles/produser/answers', { bearer: await token('fb-user-2') });
    assert.equal(answers.body.items.length, 0);
    const overview = await call('/v1/admin/overview', { bearer: await token('fb-admin') });
    assert.deepEqual([overview.status, overview.body.dataMode], [200, 'production']);
  });

  await test('production-shaped local JWT sent history: only signed original author, no receipt or anonymous identity', async () => {
    const path='/v1/me/sent';
    assert.equal((await call(path,{bearer:syntheticRaw})).status,401);
    assert.equal((await call(path,{bearer:await token('fb-unknown')})).status,401);
    assert.equal((await call(path,{bearer:await token('fb-minor')})).status,403);
    assert.equal((await call(path,{bearer:await token('fb-admin')})).status,403);
    assert.deepEqual((await call(path,{bearer:await token('fb-user-1')})).body,{items:[],nextCursor:null});
    const sender=await call(path,{bearer:await token('fb-user-2')});
    assert.equal(sender.status,200);assert.equal(sender.headers.get('Cache-Control'),'no-store');
    assert.equal(sender.body.items.length,1);const row=sender.body.items[0];
    assert.deepEqual(Object.keys(row).sort(),['anonymous','createdAt','id','kind','status','text','visibility']);
    assert.equal(row.text,'اعتراف خاص');assert.equal(row.status,'submitted');assert.equal(row.anonymous,true);
  });

  await test('production profile review: owner-only pending flag, old public profile, duplicate draft denied and rejection releases editing', async () => {
    const bearer = await token(), other = await token('fb-user-2'), admin = await token('fb-admin');
    const before = await call('/v1/me', { bearer });
    assert.equal(before.body.profilePending, false);
    const draft = { username: 'produser_edited', displayName: 'Synthetic Review Candidate', bio: 'Synthetic draft details', avatar: 'teal' };
    const submitted = await call('/v1/me/profile', { bearer, method: 'PATCH', body: draft });
    assert.equal(submitted.status, 200);
    assert.deepEqual(submitted.body, { status: 'review', profile: before.body.profile });
    assert.equal((await call('/v1/me', { bearer })).body.profilePending, true);
    const publicView = await call('/v1/profiles/produser', { bearer: other });
    assert.equal(publicView.status, 200);
    assert.equal(publicView.body.profile.username, 'produser');
    assert.ok(!Object.hasOwn(publicView.body, 'profilePending'));
    assert.ok(!JSON.stringify(publicView.body).includes(draft.bio));
    assert.equal((await call('/v1/profiles/produser_edited', { bearer: other })).status, 404);
    const duplicate = await call('/v1/me/profile', { bearer, method: 'PATCH', body: { ...draft, bio: 'Other synthetic draft' } });
    assert.deepEqual([duplicate.status, duplicate.body.error], [409, 'profile_review_pending']);
    assert.equal((await call('/v1/me', { bearer: other })).body.profilePending, false);
    const cases = (await call('/v1/admin/reports', { bearer: admin })).body.items.filter(c => c.kind === 'profile' && c.targetId === 'prod-user' && c.status === 'open');
    assert.equal(cases.length, 1);
    const rejected = await call('/v1/admin/reports/' + cases[0].id + '/decision', { bearer: admin, method: 'POST', body: { decision: 'reject', note: 'Synthetic contract fixture' } });
    assert.equal(rejected.status, 200);
    const restored = await call('/v1/me', { bearer });
    assert.equal(restored.body.profilePending, false);
    assert.deepEqual(restored.body.profile, before.body.profile);
  });

  await test('core gates: production without verifier down; lab vars in production down', async () => {
    const req = () => new Request('http://local.test/v1/me');
    assert.equal((await fetchHandler(req(), { DB: db, QNA_ENVIRONMENT: 'production', QNA_KEY: key })).status, 404);
    assert.equal((await fetchHandler(req(), {
      DB: db, QNA_ENVIRONMENT: 'production', QNA_KEY: key,
      QNA_LOCAL_SYNTHETIC_ONLY: 'explicit-local-test', QNA_LOCAL_KEY: key,
    }, async () => ({}))).status, 404);
  });

  await test('production cron defaults to dry-run; explicit 0 writes audit counters only', async () => {
    const env = { DB: db, QNA_ENVIRONMENT: 'production', QNA_KEY: key };
    const dry = await runScheduledAutomations(env);
    assert.deepEqual([dry.ok, dry.dryRun, dry.skipped], [true, true, null]);
    assert.equal((await db.prepare("SELECT count(*) n FROM audit WHERE actor='automation'").first()).n, 0);
    const real = await runScheduledAutomations({ ...env, QNA_CRON_DRY_RUN: '0' });
    assert.deepEqual([real.ok, real.dryRun], [true, false]);
    assert.equal((await db.prepare("SELECT count(*) n FROM audit WHERE actor='automation'").first()).n, 1);
    const gated = await runScheduledAutomations({ DB: db, QNA_ENVIRONMENT: 'production' });
    assert.equal(gated.skipped, 'gate_closed');
  });
} finally {
  await mf.dispose();
}
