import { widenByModel } from './search.mjs';
import * as mail from './mail.mjs';
import { createFirebaseVerifier } from './firebase-id-token.mjs';
import { keyring, randomToken } from './crypto.mjs';
import { screen, matchesHidden } from './filter.mjs';
import { notify, notifyPhones, validEndpoint, validPhone } from './push.mjs';
import { later as alertTeam } from './alerts.mjs';
import * as watch from './watch.mjs';
import { desk, logDecision, settings, REACTION_CATALOG } from './desk.mjs';
import * as questions from './questions.mjs';
import * as streak from './streak.mjs';
import * as notices from './notices.mjs';
import * as held from './held.mjs';
import * as support from './support.mjs';
import * as crashes from './crashes.mjs';
import * as team from './team.mjs';
import * as looks from './looks.mjs';
import { ROUTES, handles, taken } from './handles.mjs';
import * as polls from './polls.mjs';
import * as extras from './extras.mjs';
import * as gifts from './gifts.mjs';
import * as plus from './plus.mjs';
import * as prompts from './prompts.mjs';
import { upload, claim, drop, dropAll, dropUnused, serve, picUrl } from './pics.mjs';
import { uploadVoice, claimVoice, dropVoices, dropAllVoices, dropUnusedVoices, serveVoice, voiceUrl } from './voices.mjs';
import { bannedPhone, cleanup, forget, messageTotals, openSession, sawMessage, sawOwner, sawVisit } from './insight.mjs';
import { about, ban, manyReports, pauseNetwork, stopped, strike, trace } from './sender.mjs';
const NAMED_SINCE = 1798734000;   // 31 Dec 2026: likes made before this were given without a name

const MINUTE = 60, HOUR = 3600, DAY = 86400;
const SESSION_TTL = 60 * DAY, PAGE = 20;
export const THEMES = ['yellow', 'red', 'green', 'blue', 'pink'];
const REASONS = ['threat', 'sexual', 'harassment', 'minor', 'spam', 'other'];
class Fail extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const need = (ok, status, code) => { if (!ok) throw new Fail(status, code); };
const now = () => Math.floor(Date.now() / 1000);
// What a page shows next to a name: a picture, a verified mark, and Plus while it lasts.
const voiceOf = m => (m.voice ? { voice: voiceUrl(m.voice), secs: m.voice_secs } : {});
const marks = u => ({ avatar: picUrl(u.avatar), verified: u.verified === 1 || undefined, official: u.verified === 2 || undefined, staff: u.verified === 3 || undefined, plus: u.plus_until > now() || undefined });

const SECURITY = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { ...SECURITY, 'Cache-Control': 'no-store', ...headers } });

function line(v, max, code, { empty = false, multiline = false } = {}) {
  need(typeof v === 'string', 400, code);
  const s = v.replace(/\r\n?/g, '\n').trim();
  need((empty || s) && [...s].length <= max, 400, code);
  need(!/[\p{Cc}\p{Cs}\p{Co}\u202a-\u202e\u2066-\u2069]/u.test(multiline ? s.replace(/\n/g, '') : s), 400, code);
  return s.replace(/\n{3,}/g, '\n\n');
}
const ownText = text => { need(screen(text).action !== 'block', 400, 'not_allowed'); return text; };
const cookies = req => Object.fromEntries((req.headers.get('Cookie') || '').split(/;\s*/).map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
const cookie = (name, value, age, secure) => `${name}=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;

export function configProblems(env) {
  const bad = [];
  if (!env.DB?.prepare) bad.push('DB');
  if (!env.PICS?.prepare) bad.push('PICS');
  if (!/^[0-9a-f]{64}$/.test(env.APP_KEY || '')) bad.push('APP_KEY');
  for (const k of ['FIREBASE_PROJECT_ID', 'FIREBASE_API_KEY', 'FIREBASE_APP_ID']) if (!env[k] || env[k].includes('<')) bad.push(k);
  return bad;
}

export function createHandler({ fetcher, pushFetcher, looker = looks.byModel, thinker = widenByModel, undoWait } = {}) {
  let verify, verifyFor;
  const verifier = env => {
    if (verifyFor !== env.FIREBASE_PROJECT_ID) {
      verify = createFirebaseVerifier({ projectId: env.FIREBASE_PROJECT_ID, clockSkewSeconds: 30, ...(fetcher ? { fetcher } : {}) });
      verifyFor = env.FIREBASE_PROJECT_ID;
    }
    return verify;
  };

  // The project dashboard (ijimmy.pages.dev/tellmetoo) signs its staff in with its own Firebase project.
  let deskVerify, deskFor;
  const deskVerifier = env => {
    const id = env.DESK_FIREBASE_PROJECT || 'rafeeq-22196';
    if (deskFor !== id) { deskVerify = createFirebaseVerifier({ projectId: id, clockSkewSeconds: 30, ...(fetcher ? { fetcher } : {}) }); deskFor = id; }
    return deskVerify;
  };
  // The free plan's cron slots are taken, so the clean-up also runs at most once an hour from ordinary requests.
  let cleaned = now(), looked = 0;

  const listed = v => (v || '').split(',').map(s => s.trim()).filter(Boolean);
  class Api {
    constructor(req, env, ctx, keys) { Object.assign(this, { req, env, ctx, keys, url: new URL(req.url), setCookies: [], pushFetcher, looker, thinker }); this.secure = this.url.protocol === 'https:'; }
    q(sql, ...p) { return this.env.DB.prepare(sql).bind(...p); }
    async body() {
      need((this.req.headers.get('Content-Type') || '').startsWith('application/json'), 415, 'json_only');
      const raw = await this.req.text(); need(raw.length <= 16384, 413, 'too_large');
      try { const b = JSON.parse(raw || '{}'); need(b && typeof b === 'object' && !Array.isArray(b), 400, 'bad_json'); return b; } catch { throw new Fail(400, 'bad_json'); }
    }
    async limit(name, who, max, seconds) {
      const slot = Math.floor(now() / seconds), k = await this.keys.hash('hit', `${name}:${who}:${slot}`);
      const row = await this.q('INSERT INTO hits VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n', k, (slot + 1) * seconds).first();
      need(row.n <= max, 429, 'slow_down');
    }
    net() { return this.req.headers.get('CF-Connecting-IP') || 'local'; }

    // --- accounts ---
    async identity(idToken) {
      await this.limit('auth', this.net(), 60, HOUR);
      let who; try { who = await verifier(this.env)(idToken); } catch (e) { throw new Fail(e.code === 'keys-unavailable' ? 503 : 401, e.code === 'keys-unavailable' ? 'try_later' : 'sign_in'); }
      need(who.provider === 'google.com', 401, 'sign_in');
      need(!await this.q('SELECT 1 FROM bans WHERE key=? AND (until IS NULL OR until>?)', await this.keys.hash('fuid', who.uid), now()).first() && !await bannedPhone(this), 403, 'suspended');
      this.email = who.email; return who.uid;
    }
    async startSession(uid, client) {
      const token = randomToken();
      await openSession(this, await this.keys.hash('session', token), uid, SESSION_TTL, client);
      if (client === 'android') return { token };
      this.setCookies.push(cookie('tmt_s', token, SESSION_TTL, this.secure)); return {};
    }
    async user() {
      const bearer = (this.req.headers.get('Authorization') || '').match(/^Bearer ([\w-]{43})$/)?.[1], token = bearer || cookies(this.req).tmt_s;
      need(token && /^[\w-]{43}$/.test(token), 401, 'sign_in');
      const hash = await this.keys.hash('session', token), u = await this.q('SELECT u.*,s.seen AS used FROM sessions s JOIN users u ON u.id=s.uid WHERE s.hash=? AND s.expires>?', hash, now()).first();
      need(u, 401, 'sign_in'); need(u.status === 'active', 403, 'suspended'); sawOwner(this, u, hash, u.used);
      u.admin = (this.env.ADMIN_HANDLES || '').split(',').map(s => s.trim()).includes(u.handle);
      if (this.req.headers.get('X-Act-As') !== 'official') return u;
      // Someone the owner chose uses the app as the app's own account. Everything they do that way is written down.
      const app = u.acts && await this.q("SELECT * FROM users WHERE verified=2 AND status='active'").first(), path = this.url.pathname.slice(4), wrote = this.req.method !== 'GET';
      need(app, 403, 'not_allowed'); need(!/^\/(push|logout|me\/export)$/.test(path) && !(path === '/me' && this.req.method === 'DELETE'), 403, 'not_as_official');
      if (wrote && !this.noted && !/seen|opened|read$/.test(path)) { this.noted = true; const at = path.match(/^\/p\/([\w.]+)$/)?.[1]; await this.q('INSERT INTO desk_log(at,staff,action,handle,detail,uid) VALUES(?,?,?,?,?,NULL)', now(), '@' + u.handle, 'official_act', at ?? null, at ? 'ask' : path.split('/').filter(p => /^[a-z]+$/.test(p)).pop() ?? null).run(); }
      app.actor = u.id; return app;
    }
    async words(u) { return u.hidden_words ? JSON.parse(await this.keys.open(u.hidden_words, 'words:' + u.id)) : []; }
    async me(u) {
      const n = await this.q("SELECT count(*) AS n FROM (SELECT 1 FROM messages WHERE uid=? AND box='inbox' AND read=0 LIMIT 100)", u.id).first('n');
      const warning = await this.q("SELECT id,text,at FROM notes WHERE uid=? AND kind='warning' AND seen IS NULL ORDER BY id LIMIT 1", u.id).first();
      // The owner sees how many people follow them, never who.
      const [followers, following] = await Promise.all(['followee', 'follower'].map(c => this.q(`SELECT count(*) AS n FROM follows WHERE ${c}=?`, u.id).first('n')));
      const s = await this.q('SELECT count(*) AS answers, coalesce(sum(likes),0) AS likes FROM messages WHERE uid=? AND reply_public=1', u.id).first();
      const app = await settings(this.env), days = await streak.brief(this, u); u.best_streak = Math.max(u.best_streak || 0, days.streak);
      const renaming = app.handleDays > 0 && !this.fixedHandle(u);
      return { handleFixed: renaming ? undefined : true, handleNext: renaming && u.handle_at > now() ? u.handle_at : undefined, handle: u.handle, name: u.name, bio: u.bio || '', prompt: u.prompt, theme: u.theme, paused: !!u.paused, ...marks(u), hiddenWords: await this.words(u), unread: n, warning: warning || undefined, followers, following,
        answers: s.answers, likes: s.likes, activity: await this.fresh(u), ...await this.news(u), notices: await notices.unseen(this, u), ...days, badges: await extras.badges(this, u, s, true), support: await support.unread(this, u), week: app.weekly ? extras.weekReady(u) : undefined, namedOnly: !!u.named_only || undefined, welcome: !u.welcomed || undefined, admin: u.admin || undefined,
        likesSort: u.likes_sort !== 0,
        avatarHeld: await looks.avatarHeld(this, u), birthday: u.bday || undefined, birthdayToday: app.birthdays && u.bday && u.bday === gifts.cairoDay() || undefined, coins: u.coins || undefined, actAs: u.acts || u.actor ? 'official' : undefined, acting: u.actor ? 'official' : undefined };
    }
    // Apps before 1.5 would draw a message line as a like, so they are not sent one.
    linesMessages() { return !/^[1-5] /.test(this.req.headers.get('X-App') || ''); }
    // How much happened since the owner last looked: likes from others and new followers, up to 99.
    async fresh(u) {
      const seen = Math.max(u.activity_seen || 0, now() - 30 * DAY);
      return this.q(`SELECT (SELECT count(*) FROM (SELECT 1 FROM likes l JOIN messages m ON m.id=l.mid AND m.uid=?1 AND m.reply_public=1 WHERE l.created>?2 AND l.uid<>?1 LIMIT 99))
        + (SELECT count(*) FROM (SELECT 1 FROM follows WHERE followee=?1 AND created>?2 LIMIT 99))
        + (SELECT count(*) FROM (SELECT 1 FROM messages WHERE uid=?1 AND box='inbox' AND sender<>'self' AND created>?2 AND ?3 LIMIT 99)) AS n`, u.id, seen, this.linesMessages() ? 1 : 0).first('n');
    }
    // What a notification has to say: the newest unread message, and likes and follows told apart. Never who followed.
    async news(u) {
      const seen = Math.max(u.activity_seen || 0, now() - 30 * DAY);
      const [msg, likes, follows] = await this.env.DB.batch([
        this.q("SELECT m.id,w.name FROM messages m LEFT JOIN users w ON w.id=m.from_uid AND w.status='active' WHERE m.uid=? AND m.box='inbox' AND m.read=0 AND m.sender<>'self' ORDER BY m.id DESC LIMIT 1", u.id),
        this.q('SELECT count(*) OVER () AS n,m.id,l.created AS at FROM likes l JOIN messages m ON m.id=l.mid AND m.uid=?1 AND m.reply_public=1 WHERE l.created>?2 AND l.uid<>?1 ORDER BY l.created DESC LIMIT 1', u.id, seen),
        this.q('SELECT count(*) AS n,max(created) AS at FROM follows WHERE followee=? AND created>?', u.id, seen)]);
      const m = msg.results[0], l = likes.results[0], by = l ? (await this.likedBy([l.id], seen)).get(l.id)?.[0] : undefined;
      return { newest: m ? { id: m.id, from: m.name || undefined } : undefined, newLikes: l?.n || 0, likedAnswer: l?.id, likedAt: l?.at, likedBy: by?.name, newFollows: follows.results[0].n, followedAt: follows.results[0].at || undefined };
    }
    // Activity: likes name who (when staff leave that on), followers stay a count.
    async activity(u) {
      const since = now() - 30 * DAY, seen = u.activity_seen || 0;
      const [likes, follows, msgs] = await this.env.DB.batch([
        this.q(`SELECT m.id,m.uid,m.body,m.reply,m.pic,count(*) AS n,max(l.created) AS at FROM likes l JOIN messages m ON m.id=l.mid AND m.uid=?1 AND m.reply_public=1
          WHERE l.created>?2 AND l.uid<>?1 GROUP BY m.id ORDER BY at DESC LIMIT 40`, u.id, since),
        this.q('SELECT created/86400 AS d,count(*) AS n,max(created) AS at FROM follows WHERE followee=? AND created>? GROUP BY d ORDER BY d DESC LIMIT 30', u.id, since),
        // New messages, one line a day: a count only, so the sender stays as hidden here as in the inbox.
        this.q("SELECT created/86400 AS d,count(*) AS n,max(created) AS at FROM messages WHERE uid=? AND box='inbox' AND sender<>'self' AND created>? GROUP BY d ORDER BY d DESC LIMIT 30", u.id, since)]);
      const by = await this.likedBy(likes.results.map(m => m.id), since);
      const items = [
        ...await Promise.all(likes.results.map(async m => ({ kind: 'like', id: m.id, n: m.n, at: m.at, who: by.get(m.id)?.slice(0, 2), text: await this.keys.open(m.body, 'msg:' + m.uid), pic: picUrl(m.pic), new: m.at > seen || undefined }))),
        ...follows.results.map(f => ({ kind: 'follow', n: f.n, at: f.at, new: f.at > seen || undefined })),
        ...(this.linesMessages() ? msgs.results : []).map(f => ({ kind: 'message', n: f.n, at: f.at, new: f.at > seen || undefined })),
      ].sort((a, b) => b.at - a.at);
      return { items, seen };
    }
    async freeHandle(handle) {
      return !await this.q('SELECT 1 FROM users WHERE handle=?1', handle).first() &&
        !await this.q('SELECT 1 FROM retired_handles WHERE hash=? AND until>?', await this.keys.hash('handle', handle), now()).first();
    }
    async signup(b) {
      const fuid = await this.identity(b.idToken), handle = await handles(this, b.handle, need), name = ownText(line(b.name, 40, 'bad_name'));
      const born = Number(b.birthYear), year = new Date().getUTCFullYear();
      need(Number.isInteger(born) && born > 1900 && born <= year, 400, 'bad_year'); need(year - born > 18, 403, 'too_young');
      need(b.terms === true, 400, 'terms_required');
      need(!await this.q('SELECT 1 FROM users WHERE fuid=?', fuid).first(), 409, 'has_account');
      need((await settings(this.env)).signups, 403, 'signups_closed');
      need(!await taken(this, handle) && await this.freeHandle(handle), 409, 'handle_taken');
      const u = { id: crypto.randomUUID(), handle, name, prompt: '', theme: 'yellow', paused: 0, created: now(), week_seen: 0 };
      try { await this.q('INSERT INTO users(id,fuid,handle,name,email,created) VALUES(?,?,?,?,?,?)', u.id, fuid, handle, name, this.email, u.created).run(); }
      catch { throw new Fail(409, 'handle_taken'); }
      const session = await this.startSession(u.id, b.client); await extras.joined(this, u.id, b.invite);
      return { ...session, me: await this.me(u) };
    }
    async login(b) {
      const fuid = await this.identity(b.idToken), u = await this.q('SELECT * FROM users WHERE fuid=?', fuid).first();
      if (!u) return { isNew: true };
      if (u.suspended_until && u.suspended_until <= now()) { await this.q("UPDATE users SET status='active',suspended_until=NULL WHERE id=?", u.id).run(); u.status = 'active'; }
      need(u.status === 'active', 403, 'suspended');
      if (this.email && this.email !== u.email) await this.q('UPDATE users SET email=? WHERE id=?', this.email, u.id).run();
      return { ...await this.startSession(u.id, b.client), me: await this.me(u) };
    }
    // Whoever the app knows by this name (staff, the official account) keeps it.
    fixedHandle(u) { return !!u.admin || u.verified === 2 || u.verified === 3; }
    // The old name stops working and is kept from everyone else for six months.
    async rename(u, raw) {
      const handle = await handles(this, raw, need), { handleDays } = await settings(this.env), t = now();
      if (handle === u.handle) return null;
      need(handleDays > 0 && !this.fixedHandle(u), 403, 'handle_fixed');
      need(!(u.handle_at > t), 429, 'handle_wait');
      await this.limit('rename', u.id, 10, HOUR);
      const hash = await this.keys.hash('handle', handle), old = await this.keys.hash('handle', u.handle), back = hash === u.old_handle;
      need(!await taken(this, handle) && (back ? !await this.q('SELECT 1 FROM users WHERE handle=?', handle).first() : await this.freeHandle(handle)), 409, 'handle_taken');
      const same = 'id=? AND handle=? AND coalesce(handle_at,0)<=?';
      try {
        const done = await this.env.DB.batch([
          this.q(`INSERT OR REPLACE INTO retired_handles SELECT ?,? WHERE EXISTS(SELECT 1 FROM users WHERE ${same})`, old, t + 180 * DAY, u.id, u.handle, t),
          this.q(`UPDATE users SET handle=?,handle_at=?,old_handle=? WHERE ${same}`, handle, t + handleDays * DAY, old, u.id, u.handle, t),
          ...(back ? [this.q('DELETE FROM retired_handles WHERE hash=?', hash)] : [])]);
        need(done[1].meta.changes, 429, 'handle_wait');
      } catch (e) { need(!/UNIQUE/.test(String(e?.message)), 409, 'handle_taken'); throw e; }
      return { handle, handle_at: t + handleDays * DAY, old_handle: old };
    }
    async updateMe(u, b) {
      const next = { ...u };
      if ('name' in b) next.name = ownText(line(b.name, 40, 'bad_name'));
      if ('bio' in b) next.bio = ownText(line(b.bio, 160, 'bad_bio', { empty: true }));
      if ('prompt' in b) next.prompt = ownText(line(b.prompt, 100, 'bad_prompt', { empty: true }));
      if ('theme' in b) { need(THEMES.includes(b.theme) && (await settings(this.env)).themes.includes(b.theme), 400, 'bad_theme'); next.theme = b.theme; }
      if ('paused' in b) { need(typeof b.paused === 'boolean', 400, 'bad_value'); next.paused = +b.paused; }
      if ('namedOnly' in b) { need(typeof b.namedOnly === 'boolean', 400, 'bad_value'); next.named_only = +b.namedOnly; }
      if ('birthday' in b) { need(b.birthday === null || gifts.BDAY.test(b.birthday), 400, 'bad_birthday'); next.bday = b.birthday; }
      if ('welcomed' in b) { need(b.welcomed === true, 400, 'bad_value'); next.welcomed = 1; }
      if ('likesSort' in b) { need(typeof b.likesSort === 'boolean', 400, 'bad_value'); next.likes_sort = +b.likesSort; }
      // Closing this only stops new changes. Words someone already hid keep protecting them.
      if ('hiddenWords' in b) {
        await this.feature('hiddenWords');
        need(Array.isArray(b.hiddenWords) && b.hiddenWords.length <= 50, 400, 'bad_words');
        const list = [...new Set(b.hiddenWords.map(w => line(w, 40, 'bad_words')))];
        next.hidden_words = list.length ? await this.keys.seal(JSON.stringify(list), 'words:' + u.id) : null;
      }
      if ('avatar' in b) { need(b.avatar === null, 400, 'bad_value'); next.avatar = null; }
      // Last of the checks, so a refused field never leaves a new name behind.
      if ('handle' in b) Object.assign(next, await this.rename(u, b.handle));
      await this.q('UPDATE users SET name=?,bio=?,prompt=?,theme=?,paused=?,hidden_words=?,avatar=?,named_only=?,welcomed=?,likes_sort=? WHERE id=?', next.name, next.bio || '', next.prompt, next.theme, next.paused, next.hidden_words, next.avatar ?? null, next.named_only || 0, next.welcomed || 0, next.likes_sort ?? 1, u.id).run();
      if ('birthday' in b) await this.q('UPDATE users SET bday=? WHERE id=?', next.bday ?? null, u.id).run();
      if (u.avatar && !next.avatar) await drop(this.env, [u.avatar]);
      return this.me(next);
    }
    async deleteMe(u, b) {
      need(b.confirm === u.handle, 400, 'confirm_handle');
      await this.env.DB.batch([
        this.q('INSERT OR REPLACE INTO retired_handles VALUES(?,?)', await this.keys.hash('handle', u.handle), now() + 180 * DAY),
        ...extras.forget(this, u.id), ...gifts.forget(this, u.id), ...plus.forget(this, u.id), ...prompts.forget(this, u.id), ...['messages', 'blocks', 'push', 'sessions'].map(t => this.q(`DELETE FROM ${t} WHERE uid=?`, u.id)),
        this.q('DELETE FROM follows WHERE follower=?1 OR followee=?1', u.id),
        this.q('DELETE FROM passes WHERE uid=?1 OR owner=?1', u.id),
        this.q('UPDATE messages SET from_uid=NULL WHERE from_uid=?', u.id),
        this.q('UPDATE messages SET likes=likes-1 WHERE id IN (SELECT mid FROM likes WHERE uid=?)', u.id),
        this.q('DELETE FROM likes WHERE uid=?1 OR mid IN (SELECT id FROM messages WHERE uid=?1)', u.id),
        ...held.forget(this, u.id), ...forget(this, u.id), ...notices.forget(this, u.id), ...streak.forget(this, u.id), ...polls.forget(this, u.id), ...support.forget(this, u.id), ...looks.forget(this, u.id), this.q('DELETE FROM users WHERE id=?', u.id),
      ]);
      await dropAll(this.env, u.id); await dropAllVoices(this.env, u.id);
      this.setCookies.push(cookie('tmt_s', '', 0, this.secure)); return { ok: true };
    }
    async exportMe(u) {
      const { results } = await this.q('SELECT * FROM messages WHERE uid=? ORDER BY id DESC LIMIT 1000', u.id).all();
      const { results: follows } = await this.q('SELECT u.handle FROM follows f JOIN users u ON u.id=f.followee WHERE f.follower=?', u.id).all();
      return { account: { ...await this.me(u), email: u.email || null }, following: follows.map(f => f.handle), messages: await Promise.all(results.map(m => this.message(m))) };
    }

    // --- the public page ---
    async page(raw) {
      const u = await this.q("SELECT * FROM users WHERE handle=? AND status='active'", String(raw).toLowerCase()).first(); need(u, 404, 'no_page'); return u;
    }
    async viewer() { try { return await this.user(); } catch (e) { if (e.code?.startsWith('not_a')) throw e; return null; } }
    async publicPage(handle) {
      const u = await this.page(handle), v = await this.viewer(); 
      if (v?.id !== u.id && !this.url.searchParams.get('before')) { sawVisit(this, u.id); extras.sawViewer(this, u.id); }
      const following = v && v.id !== u.id ? !!await this.q('SELECT 1 FROM follows WHERE follower=? AND followee=?', v.id, u.id).first() : undefined;
      // By likes is offered to visitors unless the owner switched it off; the owner can always sort their own.
      const cfg = await settings(this.env), sortable = cfg.likesSort !== false && cfg.likes !== false && (u.likes_sort !== 0 || v?.id === u.id);
      const byLikes = sortable && this.url.searchParams.get('sort') === 'likes';
      const before = Number(this.url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER, turn = Math.min(Math.max(Math.trunc(Number(this.url.searchParams.get('page'))) || 0, 0), 50);
      const cols = 'id,uid,body,reply,replied,pic,voice,voice_secs,likes,from_uid';
      const { results } = byLikes
        ? await this.q(`SELECT ${cols} FROM messages WHERE uid=? AND reply_public=1 ORDER BY likes DESC, replied DESC LIMIT ? OFFSET ?`, u.id, PAGE + 1, turn * PAGE).all()
        : await this.q(`SELECT ${cols} FROM messages WHERE uid=? AND reply_public=1 AND replied<? AND id IS NOT ? ORDER BY replied DESC LIMIT ?`, u.id, before, u.pinned ?? null, PAGE + 1).all();
      const rows = results.slice(0, PAGE);
      // Sorted by likes, the pinned answer sits wherever its likes put it.
      const pin = u.pinned && !byLikes && !this.url.searchParams.get('before') ? await this.q('SELECT id,uid,body,reply,replied,pic,voice,voice_secs,likes,from_uid FROM messages WHERE id=? AND uid=? AND reply_public=1', u.pinned, u.id).first() : null;
      // Other people's follower counts stay private; a profile shows how much it has answered and how liked that is.
      const s = await this.q('SELECT count(*) AS answers, coalesce(sum(likes),0) AS likes FROM messages WHERE uid=? AND reply_public=1', u.id).first();
      return { handle: u.handle, name: u.name, bio: u.bio || '', prompt: u.prompt, theme: u.theme, paused: !!u.paused, namedOnly: !!u.named_only || undefined, ...marks(u), following, mine: v?.id === u.id || undefined,
        answerCount: s.answers, likes: s.likes, badges: await extras.badges(this, u, s, false), pinned: pin ? (await this.answers([pin], v, false))[0] : undefined, answers: await this.answers(rows, v, false), next: results.length > PAGE ? byLikes ? turn + 1 : rows.at(-1).replied : null, likesSort: sortable || undefined,
        polls: !this.url.searchParams.get('before') && (await settings(this.env)).polls !== false ? await polls.ofPage(this, u.id, v) : undefined,
        asked: !(await settings(this.env)).promptLinks ? undefined : await prompts.forPage(this, u.id, this.url.searchParams.get('q')) };
    }
    // One shape for a published answer wherever it shows: a profile, the home feed, Explore.
    // Askers who chose to show their name; everyone else stays anonymous.
    async askers(rows) {
      const ids = [...new Set(rows.map(m => m.from_uid).filter(Boolean))], by = new Map();
      if (ids.length) { const { results } = await this.q(`SELECT id,handle,name,avatar,verified,plus_until FROM users WHERE status='active' AND id IN (${ids.map(() => '?').join(',')})`, ...ids).all(); for (const r of results) by.set(r.id, { handle: r.handle, name: r.name, ...marks(r) }); }
      return by;
    }
    async answers(rows, v, withPage = true) {
      const mine = new Set(), from = await this.askers(rows), felt = await extras.reactionsOn(this, rows, v);
      if (v && rows.length) {
        const { results } = await this.q(`SELECT mid FROM likes WHERE uid=? AND mid IN (${rows.map(() => '?').join(',')})`, v.id, ...rows.map(m => m.id)).all();
        for (const r of results) mine.add(r.mid);
      }
      return Promise.all(rows.map(async m => ({ id: m.id, ...(withPage ? { handle: m.handle, name: m.name, theme: m.theme, ...marks(m) } : {}), pic: picUrl(m.pic), ...voiceOf(m),
        text: await this.keys.open(m.body, 'msg:' + m.uid), reply: await this.keys.open(m.reply, 'reply:' + m.uid), at: m.replied, likes: m.likes || 0, liked: mine.has(m.id) || undefined, ...felt.get(m.id), from: from.get(m.from_uid) })));
    }
    ring(uid) { this.ctx?.waitUntil?.(notifyPhones(this.env, uid, pushFetcher).catch(e => console.error('push error', e?.name))); }
    async like(u, id, on) {
      await this.feature('likes');
      const m = await this.q("SELECT m.id,m.uid,m.likes FROM messages m JOIN users u ON u.id=m.uid AND u.status='active' WHERE m.id=? AND m.reply_public=1", Number(id)).first(); need(m, 404, 'no_message');
      if (on) {
        await this.limit('like', u.id, 1000, DAY);
        const r = await this.q('INSERT OR IGNORE INTO likes VALUES(?,?,?)', m.id, u.id, now()).run();
        if (r.meta.changes) { await this.q('UPDATE messages SET likes=likes+1 WHERE id=?', m.id).run(); if (m.uid !== u.id) this.ring(m.uid); }
      } else {
        const r = await this.q('DELETE FROM likes WHERE mid=? AND uid=?', m.id, u.id).run();
        if (r.meta.changes) await this.q('UPDATE messages SET likes=max(likes-1,0) WHERE id=?', m.id).run();
      }
      return { liked: on, likes: (await this.q('SELECT likes FROM messages WHERE id=?', m.id).first('likes')) || 0 };
    }
    // One answer on its own page, so it can be shared.
    async answer(id) {
      const m = await this.q("SELECT m.id,m.uid,m.body,m.reply,m.replied,m.pic,m.voice,m.voice_secs,m.likes,m.from_uid,u.handle,u.name,u.theme,u.avatar,u.verified,u.plus_until,u.prompt FROM messages m JOIN users u ON u.id=m.uid AND u.status='active' WHERE m.id=? AND m.reply_public=1", Number(id)).first();
      need(m, 404, 'no_message'); const v = await this.viewer();
      return { ...(await this.answers([m], v))[0], prompt: m.prompt, mine: v?.id === m.uid || undefined };
    }
    // Anyone may report a published answer; staff see the question and the reply as they were.
    async reportAnswer(id, b) {
      need(REASONS.includes(b.reason), 400, 'bad_reason');
      const m = await this.q("SELECT m.*,u.name,u.prompt,u.avatar FROM messages m JOIN users u ON u.id=m.uid WHERE m.id=? AND m.reply_public=1", Number(id)).first(); need(m, 404, 'no_message');
      await this.limit('report', this.net(), 20, DAY);
      const shown = JSON.stringify({ name: m.name, prompt: m.prompt, avatar: m.avatar || undefined, answer: { text: await this.keys.open(m.body, 'msg:' + m.uid), reply: await this.keys.open(m.reply, 'reply:' + m.uid), pic: m.pic || undefined } });
      await this.q("INSERT INTO reports(kind,uid,message_id,reason,body,created) VALUES('page',?,?,?,?,?)", m.uid, m.id, b.reason, await this.keys.seal(shown, 'report:' + m.uid), now()).run(); alertTeam(this, 'report');
      return { ok: true };
    }
    async pin(u, id, on) {
      if (on) { const m = await this.q('SELECT id FROM messages WHERE id=? AND uid=? AND reply_public=1', Number(id), u.id).first(); need(m, 404, 'no_message'); }
      await this.q(on ? 'UPDATE users SET pinned=? WHERE id=?' : 'UPDATE users SET pinned=NULL WHERE id=? AND pinned=?', ...(on ? [Number(id), u.id] : [u.id, Number(id)])).run();
      return { pinned: on };
    }
    async explore() {
      await this.feature('explore');
      const v = await this.viewer(), sp = this.url.searchParams, tab = sp.get('tab') || 'top', t = now();
      need(['top', 'new', 'random'].includes(tab), 400, 'bad_value');
      const cols = `m.id,m.uid,m.body,m.reply,m.replied,m.pic,m.voice,m.voice_secs,m.likes,m.from_uid,u.handle,u.name,u.theme,u.avatar,u.verified,u.plus_until`;
      // What someone marked "not interested" stays away, and so does a page they did that to three times.
      const skip = v && (await settings(this.env)).notInterested !== false ? [v.id, v.id] : [];
      const from = `FROM messages m JOIN users u ON u.id=m.uid AND u.status='active' AND u.explore>=0 WHERE m.reply_public=1` +
        (skip.length ? ' AND m.id NOT IN (SELECT mid FROM passes WHERE uid=?) AND m.uid NOT IN (SELECT owner FROM passes WHERE uid=? GROUP BY owner HAVING count(*)>=3)' : '');
      let rows, next = null;
      if (tab === 'top') {
        const since = t - (sp.get('range') === 'day' ? DAY : 7 * DAY), page = Math.min(Math.max(Number(sp.get('page')) || 0, 0), 20);
        const { results } = await this.q(`SELECT ${cols} ${from} AND m.replied>? ORDER BY m.likes DESC, m.replied DESC LIMIT ? OFFSET ?`, ...skip, since, PAGE + 1, page * PAGE).all();
        rows = results.slice(0, PAGE); if (results.length > PAGE) next = page + 1;
      } else if (tab === 'new') {
        const before = Number(sp.get('before')) || Number.MAX_SAFE_INTEGER;
        const { results } = await this.q(`SELECT ${cols} ${from} AND m.replied<? ORDER BY m.replied DESC LIMIT ?`, ...skip, before, PAGE + 1).all();
        rows = results.slice(0, PAGE); if (results.length > PAGE) next = rows.at(-1).replied;
      } else rows = (await this.q(`SELECT ${cols} ${from} AND m.replied>? ORDER BY random() LIMIT ?`, ...skip, t - 30 * DAY, PAGE).all()).results;
      const first = !sp.get('page') && !sp.get('before');
      const promo = tab === 'top' && first && (await settings(this.env)).boosts === true ? await gifts.promoted(this, cols, t) : [];
      const items = await this.answers([...promo, ...rows.filter(r => !promo.some(x => x.id === r.id))], v);
      for (const a of items) if (promo.some(x => x.id === a.id)) a.promoted = true;
      return { items, next, people: first ? await this.popular(v) : undefined };
    }
    // Who liked, for the answer's owner only. Likes from before names were shown stay a number.
    async likedBy(ids, after = 0) {
      const by = new Map(); if (!ids.length || (await settings(this.env)).likers === false) return by;
      const { results } = await this.q(`SELECT l.mid,w.handle,w.name,w.avatar,w.verified,w.plus_until FROM likes l JOIN messages m ON m.id=l.mid JOIN users w ON w.id=l.uid AND w.status='active'
        WHERE l.mid IN (${ids.map(() => '?').join(',')}) AND l.uid<>m.uid AND l.created>? ORDER BY l.created DESC LIMIT 500`, ...ids, Math.max(after, NAMED_SINCE)).all();
      for (const r of results) by.set(r.mid, [...by.get(r.mid) || [], { handle: r.handle, name: r.name, ...marks(r) }]);
      return by;
    }
    async likers(u, id) {
      await this.feature('likers');
      const m = await this.q('SELECT id,likes FROM messages WHERE id=? AND uid=? AND reply_public=1', Number(id), u.id).first(); need(m, 404, 'no_message');
      const items = (await this.likedBy([m.id])).get(m.id) || [];
      return { items, others: Math.max(0, (m.likes || 0) - items.length) };
    }
    // "Not interested", from Explore. Only the person who said it ever sees the effect.
    async pass(u, id) {
      await this.feature('notInterested');
      const m = await this.q('SELECT uid FROM messages WHERE id=? AND reply_public=1', Number(id)).first(); need(m && m.uid !== u.id, 404, 'no_message');
      await this.limit('pass', u.id, 200, DAY);
      await this.q('INSERT OR IGNORE INTO passes VALUES(?,?,?,?)', u.id, Number(id), m.uid, now()).run();
      return { ok: true };
    }
    // Pages to follow: the ones staff feature, then the most followed. Counts are not shown.
    // Someone to write to at random: an active page that takes messages, has answered lately, and isn't you.
    async randomPerson() {
      await this.feature('randomAsk');
      const v = await this.viewer();
      const r = await this.q(`SELECT u.handle FROM users u WHERE u.status='active' AND u.paused=0 AND u.explore>=0 AND (?1='' OR u.id<>?1) AND (?2=1 OR u.named_only=0)
        AND EXISTS(SELECT 1 FROM messages m WHERE m.uid=u.id AND m.reply_public=1 AND m.replied>?3) ORDER BY random() LIMIT 1`, v?.id || '', v ? 1 : 0, now() - 30 * DAY).first();
      need(r, 404, 'no_page');
      return { handle: r.handle };
    }
    async popular(v) {
      const { results } = await this.q(`SELECT u.handle,u.name,u.bio,u.theme,u.avatar,u.verified,u.plus_until,u.explore,(SELECT count(*) FROM follows f WHERE f.followee=u.id) AS n FROM users u
        WHERE u.status='active' AND u.explore>=0 AND (?1='' OR u.id<>?1) AND EXISTS(SELECT 1 FROM messages m WHERE m.uid=u.id AND m.reply_public=1) ORDER BY u.explore DESC, n DESC, u.created DESC LIMIT 12`, v?.id || '').all();
      return this.people(results, v);
    }
    async people(results, v) {
      const mine = new Set();
      if (v && results.length) {
        const { results: f } = await this.q(`SELECT u.handle FROM follows f JOIN users u ON u.id=f.followee WHERE f.follower=? AND u.handle IN (${results.map(() => '?').join(',')})`, v.id, ...results.map(r => r.handle)).all();
        for (const r of f) mine.add(r.handle);
      }
      return results.map(r => ({ handle: r.handle, name: r.name, bio: r.bio || '', theme: r.theme, ...marks(r), featured: r.explore > 0 || undefined, following: v ? mine.has(r.handle) : undefined }));
    }
    async search() {
      const raw = (this.url.searchParams.get('q') || '').trim().replace(/^@/, '').slice(0, 40);
      if (raw.length < 2) return { items: [] };
      await this.limit('search', this.net(), 300, HOUR);
      const q = raw.replace(/[\\%_]/g, '\\$&'), v = await this.viewer();
      const { results } = await this.q(`SELECT handle,name,bio,theme,avatar,verified,plus_until,explore FROM users WHERE status='active' AND (handle LIKE ?1||'%' ESCAPE '\\' OR name LIKE '%'||?1||'%' ESCAPE '\\')
        ORDER BY (handle=?2) DESC, (handle LIKE ?1||'%' ESCAPE '\\') DESC, verified DESC, created DESC LIMIT 20`, q, raw.toLowerCase()).all();
      return { items: await this.people(results, v) };
    }
    deviceId() {
      let id = this.req.headers.get('X-Device') || cookies(this.req).tmt_d;
      if (!/^[\w-]{43}$/.test(id || '')) { id = randomToken(); this.setCookies.push(cookie('tmt_d', id, 365 * DAY, this.secure)); }
      return id;
    }
    async device() { return this.keys.hash('device', this.deviceId()); }
    async send(handle, b) {
      const u = await this.page(handle), text = line(b.text, (await settings(this.env)).maxMessage || 500, 'bad_text', { multiline: true });
      need(typeof b.receipt === 'string' && /^[\w-]{43}$/.test(b.receipt), 400, 'bad_receipt');
      const receipt = await this.keys.hash('receipt', b.receipt);
      if (await this.q('SELECT 1 FROM messages WHERE receipt=?1 UNION ALL SELECT 1 FROM held WHERE receipt=?1', receipt).first()) return { ok: true }; // a retry of a send that already landed
      need(!u.paused, 403, 'paused');
      const app = await settings(this.env); need(app.sending, 403, 'sending_closed');
      const sender = await this.device();
      // Mobile carriers put thousands of people behind one address, so the
      // per-network limit is loose and the per-device one does the real work.
      await this.limit('send-device', sender + u.id, 5, 10 * MINUTE);
      // One device, every page together: an hour first, so a burst stops long before the day's allowance is gone.
      await this.limit('send-hour', sender, app.sendsPerHour, HOUR);
      await this.limit('send-day', sender, app.sendsPerDay, DAY);
      await this.limit('send-net', this.net() + u.id, 60, 10 * MINUTE);
      need(!await stopped(this, sender), 403, 'suspended');
      const verdict = screen(text, app);
      if (verdict.action === 'block') await strike(this, sender, app.autoStrikes);
      need(verdict.action !== 'block' && !matchesHidden(text, app.blockWords), 422, 'not_allowed');
      // Someone who was blocked is not told so.
      if (await this.q('SELECT 1 FROM blocks WHERE uid=? AND sender=?', u.id, sender).first()) return { ok: true };
      // Insults and the words staff list wait for a person to look at them. Links and numbers go straight to the filtered box.
      const rude = verdict.reason === 'abuse' || matchesHidden(text, app.filterWords);
      const box = verdict.action === 'filter' || rude || matchesHidden(text, await this.words(u)) ? 'filtered' : 'inbox';
      // Asking with your name is a choice made per message, and only someone signed in can make it.
      const named = b.named === true || u.named_only ? await this.viewer() : null; need((b.named !== true && !u.named_only) || named, 401, 'sign_in');
      const body = await this.keys.seal(text, 'msg:' + u.id), seen = await this.keys.seal(JSON.stringify(trace(this.req)), 'trace:' + u.id), from = named && named.id !== u.id ? named.id : null, prompt = app.promptLinks && Number.isSafeInteger(b.prompt) ? await prompts.check(this, u.id, b.prompt) : null;
      if (rude && app.holdFlagged) await held.hold(this, { uid: u.id, body, sender, receipt, created: now(), trace: seen, from, prompt });
      else await this.q('INSERT INTO messages(uid,body,sender,receipt,box,created,trace,from_uid,prompt) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(receipt) DO NOTHING', u.id, body, sender, receipt, box, now(), seen, from, prompt).run();
      sawMessage(this);
      // While the sender can still take it back, the owner is not told: nobody should be called to a message that is no longer there.
      if (box === 'inbox') this.ctx?.waitUntil?.(new Promise(done => setTimeout(done, app.undo ? undoWait ?? (app.undoSeconds + 1) * 1000 : 0)).then(async () => { if (await this.q('SELECT 1 FROM messages WHERE receipt=?', receipt).first()) await notify(this.env, u.id, this.url.origin, pushFetcher); }).catch(e => console.error('push error', e?.name)));
      return { ok: true, care: verdict.action === 'care' || undefined };
    }
    // A question the owner asks themselves, to answer as if someone had asked. It lands in their inbox like any other.
    async askSelf(u, b) {
      const text = ownText(line(b.text, 500, 'bad_text', { multiline: true }));
      await this.limit('self', u.id, 50, DAY);
      const r = await this.q("INSERT INTO messages(uid,body,sender,receipt,box,created,read) VALUES(?,?,'self',?,'inbox',?,1) RETURNING *", u.id, await this.keys.seal(text, 'msg:' + u.id), await this.keys.hash('receipt', randomToken()), now()).first();
      return this.message(r);
    }
    async receipt(raw) {
      const key = await this.keys.hash('receipt', raw), find = table => this.q(`SELECT m.*,u.name,u.handle,u.theme,u.avatar,u.verified,u.plus_until FROM ${table} m JOIN users u ON u.id=m.uid WHERE m.receipt=? AND u.status='active'`, key).first();
      const m = await find('messages') || await find('held');
      need(m, 404, 'no_message');
      return { text: await this.keys.open(m.body, 'msg:' + m.uid), reply: await this.keys.open(m.reply, 'reply:' + m.uid), at: m.created, repliedAt: m.replied, pic: picUrl(m.pic), name: m.name, handle: m.handle, theme: m.theme, ...marks(m) };
    }
    async unsend(raw) {
      const key = await this.keys.hash('receipt', raw), [r, h] = await this.env.DB.batch([this.q('DELETE FROM messages WHERE receipt=? RETURNING pic', key), this.q('DELETE FROM held WHERE receipt=? RETURNING id', key), this.q('DELETE FROM reply_watch WHERE receipt=?', key)]);
      need(r.results.length + h.results.length, 404, 'no_message'); await drop(this.env, r.results.map(x => x.pic)); return { ok: true };
    }
    async reportPage(handle, b) {
      const u = await this.page(handle); need(REASONS.includes(b.reason), 400, 'bad_reason');
      await this.limit('report', this.net(), 20, DAY);
      const shown = JSON.stringify({ name: u.name, prompt: u.prompt, avatar: u.avatar || undefined });
      await this.q("INSERT INTO reports(kind,uid,reason,body,created) VALUES('page',?,?,?,?)", u.id, b.reason, await this.keys.seal(shown, 'report:' + u.id), now()).run(); alertTeam(this, 'report');
      return { ok: true };
    }

    // --- following ---
    async follow(u, handle, on) {
      if (on) await this.feature('follows');
      const t = await this.page(handle); need(t.id !== u.id, 400, 'self');
      if (on) { await this.limit('follow', u.id, 300, DAY); const r = await this.q('INSERT OR IGNORE INTO follows VALUES(?,?,?)', u.id, t.id, now()).run(); if (r.meta.changes) this.ring(t.id); }
      else await this.q('DELETE FROM follows WHERE follower=? AND followee=?', u.id, t.id).run();
      return { following: on };
    }
    async followingList(u) {
      const { results } = await this.q("SELECT u.handle,u.name,u.prompt,u.theme,u.avatar,u.verified,u.plus_until FROM follows f JOIN users u ON u.id=f.followee AND u.status='active' WHERE f.follower=? ORDER BY f.created DESC LIMIT 500", u.id).all();
      return { items: results.map(({ avatar, verified, plus_until, ...r }) => ({ ...r, ...marks({ avatar, verified, plus_until }) })) };
    }
    async feed(u) {
      const before = Number(this.url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
      await this.feature('follows');
      const { results } = await this.q(`SELECT m.id,m.uid,m.body,m.reply,m.replied,m.pic,m.voice,m.voice_secs,m.likes,m.from_uid,u.handle,u.name,u.theme,u.avatar,u.verified,u.plus_until FROM follows f JOIN users u ON u.id=f.followee AND u.status='active'
        JOIN messages m ON m.uid=u.id AND m.reply_public=1 WHERE f.follower=? AND m.replied<? ORDER BY m.replied DESC LIMIT ?`, u.id, before, PAGE + 1).all();
      const rows = results.slice(0, PAGE);
      // Someone who follows few pages gets some to pick from, so Home is never a dead end.
      const first = !this.url.searchParams.get('before'), few = first && await this.q('SELECT count(*) AS n FROM follows WHERE follower=?', u.id).first('n') < 3;
      return { items: await this.answers(rows, u), people: few ? (await this.popular(u)).filter(p => !p.following) : undefined,
        next: results.length > PAGE ? rows.at(-1).replied : null };
    }

    // --- inbox ---
    async message(m, from, asked) {
      from ??= await this.askers([m]);
      asked ??= m.prompt ? await prompts.forMessages(this, m.uid, [m.prompt]) : new Map();
      return { id: m.id, text: await this.keys.open(m.body, 'msg:' + m.uid), read: !!m.read, at: m.created, reply: await this.keys.open(m.reply, 'reply:' + m.uid), public: !!m.reply_public, filtered: m.box === 'filtered' || undefined,
        star: !!m.star || undefined, self: m.sender === 'self' || undefined, from: from.get(m.from_uid), prompt: asked.get(m.prompt), ...(m.pic ? { pic: picUrl(m.pic) } : {}), ...voiceOf(m) };
    }
    async inbox(u) {
      const sp = this.url.searchParams, want = sp.get('box'), box = want === 'filtered' ? 'filtered' : 'inbox', old = sp.get('order') === 'old';
      // Filters: who wrote (anonymous or with a name), and newest or oldest first. The cursor is the last id shown.
      const cursor = Number(sp.get('before')) || (old ? 0 : Number.MAX_SAFE_INTEGER), who = { anon: " AND from_uid IS NULL AND sender<>'self'", named: ' AND from_uid IS NOT NULL' }[sp.get('from')] || '';
      // In the messages box: what still waits for a reply, or what was answered. Without it (older apps), both.
      const state = box === 'inbox' && want !== 'starred' ? { open: ' AND replied IS NULL', done: ' AND replied IS NOT NULL' }[sp.get('state')] || '' : '';
      const where = (want === 'starred' ? 'uid=? AND star=1' : 'uid=? AND box=?') + who + state + (old ? ' AND id>?' : ' AND id<?');
      const { results } = await this.q(`SELECT * FROM messages WHERE ${where} ORDER BY id ${old ? 'ASC' : 'DESC'} LIMIT ?`, ...(want === 'starred' ? [u.id] : [u.id, box]), cursor, PAGE + 1).all();
      const more = results.length > PAGE, rows = results.slice(0, PAGE), from = await this.askers(rows);
      const [filtered, starred, waiting] = await Promise.all(["box='filtered'", 'star=1', "box='inbox' AND replied IS NULL"].map(w => this.q(`SELECT count(*) AS n FROM (SELECT 1 FROM messages WHERE uid=? AND ${w} LIMIT 100)`, u.id).first('n')));
      const asked = await prompts.forMessages(this, u.id, rows.map(m => m.prompt));
      return { items: await Promise.all(rows.map(m => this.message(m, from, asked))), next: more ? rows.at(-1).id : null, filtered, starred, waiting };
    }
    async own(u, id) { const m = await this.q('SELECT * FROM messages WHERE id=? AND uid=?', Number(id), u.id).first(); need(m, 404, 'no_message'); return m; }
    async act(u, id, action, b) {
      const m = await this.own(u, id);
      if (action === 'star' || action === 'unstar') await this.q('UPDATE messages SET star=? WHERE id=?', +(action === 'star'), m.id).run();
      else if (action === 'read') await this.q('UPDATE messages SET read=1 WHERE id=?', m.id).run();
      else if (action === 'keep') await this.q("UPDATE messages SET box='inbox' WHERE id=?", m.id).run();
      else if (action === 'unpublish') await this.env.DB.batch([this.q('UPDATE messages SET reply_public=0 WHERE id=?', m.id), this.q('UPDATE users SET pinned=NULL WHERE id=? AND pinned=?', u.id, m.id)]);
      else if (action === 'reply') {
        need(typeof b.public === 'boolean', 400, 'bad_value');
        // A picture may stand alone or go with words; it is the owner's own, never the sender's.
        const pic = 'pic' in b ? b.pic : m.pic, voice = 'voice' in b ? b.voice : m.voice;
        const text = ownText(line(b.text ?? '', 500, 'bad_text', { multiline: true, empty: !!(pic || voice) }));
        if (pic && pic !== m.pic) await claim(this.env, u.id, pic, need);
        const secs = voice && voice !== m.voice ? await claimVoice(this.env, u.id, voice, need) : voice ? m.voice_secs : null;
        await this.q("UPDATE messages SET reply=?,reply_public=?,replied=?,read=1,box='inbox',pic=?,voice=?,voice_secs=? WHERE id=?", await this.keys.seal(text, 'reply:' + u.id), +b.public, now(), pic || null, voice || null, secs, m.id).run();
        if (pic && b.public) await looks.check(this, u.id, 'reply', [pic], m.id);
        await streak.answered(this, u).run(); await extras.settled(this, u);
        await watch.answered(this, m.id, this.url.origin);
        if (m.pic && m.pic !== pic) await drop(this.env, [m.pic]);
        if (m.voice && m.voice !== voice) await dropVoices(this.env, [m.voice]);
      } else if (action === 'delete') { await this.env.DB.batch([this.q('DELETE FROM likes WHERE mid=?', m.id), this.q('DELETE FROM messages WHERE id=?', m.id)]); await drop(this.env, [m.pic]); await dropVoices(this.env, [m.voice]); }
      else if (action === 'block') {
        const { results } = await this.q('SELECT pic,voice FROM messages WHERE uid=? AND sender=? AND (pic IS NOT NULL OR voice IS NOT NULL)', u.id, m.sender).all();
        await this.env.DB.batch([this.q('INSERT OR IGNORE INTO blocks VALUES(?,?,?)', u.id, m.sender, now()), this.q('DELETE FROM messages WHERE uid=? AND sender=?', u.id, m.sender), this.q('DELETE FROM held WHERE uid=? AND sender=?', u.id, m.sender)]);
        await drop(this.env, results.map(x => x.pic)); await dropVoices(this.env, results.map(x => x.voice));
      }
      else if (action === 'report') {
        need(REASONS.includes(b.reason), 400, 'bad_reason'); await this.limit('report', u.id, 50, DAY);
        const text = await this.keys.open(m.body, 'msg:' + u.id);
        await this.env.DB.batch([
          this.q("INSERT INTO reports(kind,uid,message_id,sender,reason,body,created,trace) VALUES('message',?,?,?,?,?,?,?)", u.id, m.id, m.sender, b.reason, await this.keys.seal(text, 'report:' + u.id), now(), m.trace ? new Uint8Array(m.trace) : null),
          this.q('INSERT OR IGNORE INTO blocks VALUES(?,?,?)', u.id, m.sender, now()), this.q('DELETE FROM messages WHERE id=?', m.id), this.q('DELETE FROM held WHERE uid=? AND sender=?', u.id, m.sender)]);
        await drop(this.env, [m.pic]); await manyReports(this, m.sender, (await settings(this.env)).autoReporters); alertTeam(this, 'report');
      }
      const after = await this.q('SELECT * FROM messages WHERE id=?', m.id).first(); return after ? this.message(after) : { ok: true };
    }

    // --- moderation ---
    async reports(u) {
      need(u.admin, 404, 'not_found');
      const { results } = await this.q("SELECT r.*,u.handle,u.status AS ustatus FROM reports r LEFT JOIN users u ON u.id=r.uid WHERE r.status='open' ORDER BY r.id DESC LIMIT 50").all();
      return { items: await Promise.all(results.map(async r => ({ id: r.id, kind: r.kind, reason: r.reason, at: r.created, handle: r.handle, text: await this.keys.open(r.body, 'report:' + r.uid) }))) };
    }
    async decide(u, id, b) { need(u.admin, 404, 'not_found'); return this.close(id, b); }
    async close(id, b) {
      need(['dismiss', 'ban', 'remove'].includes(b.decision), 400, 'bad_value');
      const r = await this.q("SELECT * FROM reports WHERE id=? AND status='open'", Number(id)).first(); need(r, 404, 'not_found');
      // A reported answer can come off the page without stopping the account.
      need(b.decision !== 'remove' || (r.kind === 'page' && r.message_id), 400, 'bad_value');
      const todo = [this.q("UPDATE reports SET status='closed',decision=?,closed=? WHERE id=?", b.decision, now(), r.id)];
      if (b.decision === 'ban' && r.kind === 'message') todo.push(ban(this, r.sender), ...(b.network === true && r.trace ? await pauseNetwork(this, r.trace, r.uid) : []));
      if (b.decision === 'remove') todo.push(this.q('UPDATE messages SET reply_public=0 WHERE id=? AND uid=?', r.message_id, r.uid), this.q('UPDATE users SET pinned=NULL WHERE id=? AND pinned=?', r.uid, r.message_id));
      if (b.decision === 'ban' && r.kind === 'page') {
        const t = await this.q('SELECT fuid FROM users WHERE id=?', r.uid).first();
        if (t) todo.push(this.q("INSERT INTO bans(key,created,kind) VALUES(?,?,'account') ON CONFLICT(key) DO UPDATE SET until=NULL", await this.keys.hash('fuid', t.fuid), now()),
          this.q("UPDATE users SET status='suspended',suspended_until=NULL WHERE id=?", r.uid), this.q('DELETE FROM sessions WHERE uid=?', r.uid));
      }
      if (this.staffId) todo.push(logDecision(this, r, b.decision, (await this.q('SELECT handle FROM users WHERE id=?', r.uid).first())?.handle));
      await this.env.DB.batch(todo); return { ok: true };
    }

    // --- the project dashboard ---
    async staff() {
      // One page of the dashboard asks for up to six things, and a team can share an office network,
      // so this only stops someone hammering it, never a busy afternoon of moderation.
      await this.limit('desk', this.net(), 3000, HOUR);
      const token = (this.req.headers.get('Authorization') || '').match(/^Bearer ([\w.-]+)$/)?.[1]; need(token, 401, 'sign_in');
      let who; try { who = await deskVerifier(this.env)(token); } catch (e) { throw new Fail(e.code === 'keys-unavailable' ? 503 : 401, e.code === 'keys-unavailable' ? 'try_later' : 'sign_in'); }
      // By account number, or by an address the sign-in provider has verified.
      this.staffId = who.uid; if (listed(this.env.DESK_UIDS).includes(who.uid) || (who.email && listed(this.env.DESK_EMAILS).includes(who.email.toLowerCase()))) return;
      // Everyone else has only the parts an owner gave them. `can` is missing for owners.
      const mod = await team.moderator(this, who); need(mod, 403, 'not_staff'); this.can = mod.can; this.staffName = mod.name;
    }
    async summary() {
      // The queue and the switches are always fresh. Counting every message reads the whole table, so that number is kept for a while.
      const t = now(), [a, r, stops, wait, asks, broken, looked] = await this.env.DB.batch([
        this.q("SELECT count(*) AS total, coalesce(sum(status='suspended'),0) AS suspended, coalesce(sum(created>?),0) AS week FROM users", t - 7 * DAY),
        this.q("SELECT count(*) AS open, min(created) AS oldest, coalesce(sum(reason='minor'),0) AS minor FROM reports WHERE status='open'"),
        this.q('SELECT count(*) AS n FROM bans WHERE until>? AND note IS NOT NULL', t), held.counts(this), support.counts(this), crashes.counts(this), looks.counts(this),
      ]);
      if (this.can) return { me: { name: this.staffName, can: this.can }, at: t, ...(this.can.includes('safety') ? { reports: { ...r.results[0], oldest: r.results[0].oldest ?? null }, held: wait.results[0], pics: looked.results[0] } : {}), ...(this.can.includes('support') ? { support: asks.results[0] } : {}), ...(this.can.includes('app') ? { crashes: broken.results[0] } : {}) };
      const { at: counted, ...messages } = await messageTotals(this), { signups, sending, pictures } = await settings(this.env, true);
      return { accounts: a.results[0], messages, reports: { ...r.results[0], oldest: r.results[0].oldest ?? null }, held: wait.results[0], support: asks.results[0], crashes: broken.results[0], pics: looked.results[0], me: { can: null }, paused: stops.results[0].n, switches: { signups, sending, pictures },
        // The free plan holds 500 MB in each database, and a full one stops the app, so staff see how full they are.
        space: { limit: 500e6, data: r.meta.size_after, pictures: (await this.env.PICS.prepare('SELECT 1').all()).meta.size_after }, at: t };
    }
    async deskReports() {
      const open = this.url.searchParams.get('status') !== 'closed', p = this.url.searchParams;
      const cursor = Number(p.get('cursor') || p.get('before')) || (open ? 0 : Number.MAX_SAFE_INTEGER), reason = p.get('reason'), uid = p.get('uid');
      need(!reason || REASONS.includes(reason), 400, 'bad_reason');
      // Open reports come oldest first, so the longest-waiting gets seen; closed ones newest first.
      const { results } = await this.q(`SELECT r.*,u.handle,u.status AS ustatus FROM reports r LEFT JOIN users u ON u.id=r.uid WHERE r.status=? AND r.id${open ? '>' : '<'}? AND (?3 IS NULL OR r.reason=?3) AND (?4 IS NULL OR r.uid=?4) ORDER BY r.id ${open ? 'ASC' : 'DESC'} LIMIT 51`,
        open ? 'open' : 'closed', cursor, reason || null, uid || null).all();
      const rows = results.slice(0, 50);
      const items = await Promise.all(rows.map(async r => {
        const shown = await this.keys.open(r.body, 'report:' + r.uid), page = r.kind === 'page' ? JSON.parse(shown || '{}') : null;
        return { id: r.id, kind: r.kind, reason: r.reason, at: r.created, handle: r.handle ?? null, suspended: r.ustatus === 'suspended',
          text: page ? null : shown, name: page?.name ?? null, prompt: page?.prompt ?? null, avatar: page?.avatar ? this.url.origin + picUrl(page.avatar) : null,
          answer: page?.answer ? { id: r.message_id, text: page.answer.text, reply: page.answer.reply, pic: page.answer.pic ? this.url.origin + picUrl(page.answer.pic) : null } : null, decision: r.decision ?? null, closed: r.closed ?? null, sender: page ? null : await about(this, r) };
      }));
      return { items, next: results.length > 50 ? rows.at(-1).id : null };
    }

    async publicSettings() {
      const { polls, notice, signups, sending, pictures, question, explore, likes, follows, daily, headline, themes, minAndroid, maxMessage, streak, streakAds, streakMaxDays, plusFreezes, voice, voiceSeconds, badges, visitors, invites, inviteFreezes, invitePlusDays, reactions, support, crashes, gifts, boosts, randomAsk, promptLinks, storyTemplates, birthdays, undo, undoSeconds, hiddenWords, selfAsk, cards, weekly, instagram, widget, appLock, ratePrompt, giftItems, boostHour, boostMaxHours, coinPacks, updateText, handleMin, handleMax, handleDays, ads, adBanner, adRewarded, plusSale, replyPush, sentBox, likesSort, notInterested, likers, appPrompt, appUrl, senderNote, reactionSet } = await settings(this.env);
      return { notice: notice && (!notice.until || notice.until > now()) ? { ar: notice.ar, en: notice.en, link: notice.link ?? null } : null, support, signups, sending, pictures, question, explore, likes, follows, daily, headline, themes, minAndroid, maxMessage, streak, streakAds, streakMaxDays, plusFreezes, voice, voiceSeconds, badges, visitors, invites, inviteFreezes, invitePlusDays, reactions, reactionSet: reactionSet.map(k => [k, REACTION_CATALOG[k]]), polls, crashes, gifts, boosts, randomAsk, promptLinks, storyTemplates, birthdays, undo, undoSeconds, hiddenWords, selfAsk, cards, weekly, instagram, widget, appLock, ratePrompt, giftItems, boostHour, boostMaxHours, coinPacks, updateText, ads, adBanner, adRewarded, plusSale, replyPush, sentBox, likesSort, notInterested, likers, appPrompt, appUrl, senderNote, handle: { min: handleMin, max: handleMax, dots: false, days: handleDays } };
    }
    async feature(name) { need((await settings(this.env))[name] !== false, 403, 'feature_off'); }

    async route() {
      const m = this.req.method, p = this.url.pathname.slice(4); let x;
      if (m === 'GET' && p === '/config') return { firebase: { projectId: this.env.FIREBASE_PROJECT_ID, apiKey: this.env.FIREBASE_API_KEY, appId: this.env.FIREBASE_APP_ID, authDomain: this.env.FIREBASE_PROJECT_ID + '.firebaseapp.com' }, push: this.env.VAPID_PUBLIC || null, contact: this.env.CONTACT_EMAIL || null, ...await this.publicSettings() };
      if (m === 'GET' && (x = p.match(/^\/handle\/([^/]+)$/))) { await this.limit('handle', this.net(), 200, HOUR); const h = await handles(this, x[1], need); return { free: !await taken(this, h) && await this.freeHandle(h) }; }
      if (m === 'GET' && (x = p.match(/^\/p\/([\w.]+)$/))) return this.publicPage(x[1]);
      if (m === 'GET' && (x = p.match(/^\/r\/([\w-]{43})$/))) return this.receipt(x[1]);
      if (m === 'POST' && (x = p.match(/^\/r\/([\w-]{43})\/notify$/))) { await this.feature('replyPush'); return watch.ask(this, x[1], await this.body(), { need }); }
      if (m === 'POST' && p === '/reply-news') return watch.news(this, await this.body(), { need });
      if (m === 'GET' && p === '/explore') return this.explore();
      if (m === 'GET' && p === '/random-person') return this.randomPerson();
      if (m === 'GET' && p === '/search') return this.search();
      if (m === 'GET' && (x = p.match(/^\/a\/(\d+)$/))) return this.answer(x[1]);
      if (m === 'GET' && (x = p.match(/^\/polls\/(\d+)$/))) return polls.one(this, x[1], await this.viewer(), need);
      if (m === 'POST' && (x = p.match(/^\/answers\/(\d+)\/report$/))) return this.reportAnswer(x[1], await this.body());
      // Google sends the owner's browser back here after they link the app's Gmail. It carries no dashboard sign-in.
      if (m === 'GET' && p === '/desk/mail/back') return mail.finish(this);
      if (p.startsWith('/desk/')) {
        await this.staff(); need(team.allowed(this, m, p), 403, 'not_allowed');
        if (m === 'GET' && p === '/desk/summary') return this.summary();
        if (m === 'GET' && p === '/desk/reports') return this.deskReports();
        if (m === 'POST' && (x = p.match(/^\/desk\/reports\/(\d+)$/))) return this.close(x[1], await this.body());
        return desk(this, m, p, { need, line, now, randomToken, ban, isOwner: email => listed(this.env.DESK_EMAILS).includes(email), notify: uid => this.ctx?.waitUntil?.(notify(this.env, uid, 'https://' + (this.env.PUBLIC_HOST || this.url.host), pushFetcher)) });
      }
      if (m === 'POST' && p === '/voices') { const u = await this.user(); return uploadVoice(this, u, await settings(this.env), { need, now, DAY, randomToken }); }
      if (m === 'POST' && (x = p.match(/^\/pics\/(avatar|reply)$/))) { const u = await this.user(); need((await settings(this.env)).pictures, 403, 'pictures_closed'); return upload(this, u, x[1], { need, now, DAY, randomToken }); }
      const b = m === 'GET' ? {} : await this.body();
      if (m === 'POST' && p === '/crash') return crashes.report(this, b, need);
      if (m === 'POST' && p === '/login') return this.login(b);
      if (m === 'POST' && p === '/signup') return this.signup(b);
      if (m === 'POST' && (x = p.match(/^\/p\/([\w.]+)$/))) return this.send(x[1], b);
      if (m === 'POST' && (x = p.match(/^\/p\/([\w.]+)\/report$/))) return this.reportPage(x[1], b);
      if (m === 'DELETE' && (x = p.match(/^\/r\/([\w-]{43})$/))) return this.unsend(x[1]);
      const u = await this.user();
      if (p === '/me') { if (m === 'GET') return this.me(u); if (m === 'PATCH') return this.updateMe(u, b); if (m === 'DELETE') return this.deleteMe(u, b); }
      if (m === 'POST' && (x = p.match(/^\/me\/warning\/(\d+)$/))) { await this.q("UPDATE notes SET seen=? WHERE id=? AND uid=? AND kind='warning' AND seen IS NULL", now(), Number(x[1]), u.id).run(); return this.me(u); }
      if (m === 'GET' && p === '/me/export') return this.exportMe(u);
      if (m === 'POST' && p === '/logout') {
        const token = (this.req.headers.get('Authorization') || '').slice(7) || cookies(this.req).tmt_s;
        await this.env.DB.batch([this.q('DELETE FROM sessions WHERE hash=?', await this.keys.hash('session', token)), this.q('DELETE FROM push WHERE uid=? AND endpoint=?', u.id, String(b.endpoint || ''))]);
        this.setCookies.push(cookie('tmt_s', '', 0, this.secure)); return { ok: true };
      }
      if (m === 'POST' && p === '/push' && b.fcm !== undefined) { need(validPhone(b.fcm), 400, 'bad_value'); await this.q('INSERT INTO push VALUES(?,?,?) ON CONFLICT(endpoint) DO UPDATE SET uid=excluded.uid,created=excluded.created', 'fcm:' + b.fcm, u.id, now()).run(); return { ok: true }; }
      if (m === 'DELETE' && p === '/push' && b.fcm !== undefined) { await this.q('DELETE FROM push WHERE uid=? AND endpoint=?', u.id, 'fcm:' + String(b.fcm)).run(); return { ok: true }; }
      if (m === 'POST' && p === '/push') { need(validEndpoint(b.endpoint), 400, 'bad_value'); await this.q('INSERT INTO push VALUES(?,?,?) ON CONFLICT(endpoint) DO UPDATE SET uid=excluded.uid,created=excluded.created', b.endpoint, u.id, now()).run(); return { ok: true }; }
      if (m === 'DELETE' && p === '/push') { await this.q('DELETE FROM push WHERE uid=? AND endpoint=?', u.id, String(b.endpoint || '')).run(); return { ok: true }; }
      if ((x = p.match(/^\/follow\/([\w.]+)$/)) && (m === 'POST' || m === 'DELETE')) return this.follow(u, x[1], m === 'POST');
      if (m === 'GET' && p === '/following') return this.followingList(u);
      if (m === 'POST' && (x = p.match(/^\/answers\/(\d+)\/pass$/))) return this.pass(u, x[1]);
      if (m === 'GET' && (x = p.match(/^\/answers\/(\d+)\/likes$/))) return this.likers(u, x[1]);
      if ((x = p.match(/^\/answers\/(\d+)\/like$/)) && (m === 'POST' || m === 'DELETE')) return this.like(u, x[1], m === 'POST');
      if (m === 'POST' && (x = p.match(/^\/answers\/(\d+)\/react$/))) return extras.react(this, u, Number(x[1]), b.kind ?? null, need);
      if (m === 'GET' && p === '/week') return extras.weekly(this, u, async row => (await this.answers([row], u, false))[0]);
      if (m === 'POST' && p === '/week/seen') return extras.weekSeen(this, u);
      if (m === 'GET' && p === '/visitors') return extras.visitors(this, u, need);
      if (m === 'GET' && p === '/invites') return extras.invites(this, u, need);
      if (m === 'GET' && p === '/feed') return this.feed(u);
      if (m === 'GET' && p === '/activity') return this.activity(u);
      if (m === 'GET' && p === '/streak') return streak.status(this, u);
      // After a rewarded ad in the app. An ad watched is taken on the app's word, so it mends at most one recent day at a time.
      if (m === 'POST' && p === '/streak/restore') {
        await this.feature('ads'); await this.feature('streakAds'); await this.limit('restore', u.id, 7, DAY);
        need((await streak.status(this, u)).lost, 409, 'nothing_lost');
        return streak.restore(this, u, 'ad');
      }
      if (m === 'POST' && p === '/plus/play') return plus.claim(this, u, b, { need, now });
      if (p === '/gifts' || p === '/gifts/seen' || /^\/answers\/\d+\/gift$/.test(p)) {
        await this.feature('gifts'); const s = await settings(this.env);
        if (m === 'GET' && p === '/gifts') return gifts.wallet(this, u, s);
        if (m === 'POST' && p === '/gifts/seen') return gifts.seen(this, u);
        if (m === 'POST' && (x = p.match(/^\/answers\/(\d+)\/gift$/))) return gifts.give(this, u, x[1], b, s, { need, now });
      }
      if (m === 'POST' && p === '/boosts') { await this.feature('boosts'); return gifts.boost(this, u, b, await settings(this.env), { need, now }); }
      if (p.startsWith('/polls')) {
        await this.feature('polls');
        if (m === 'POST' && p === '/polls') return polls.make(this, u, b, { need, line, ownText });
        if (m === 'POST' && (x = p.match(/^\/polls\/(\d+)\/(vote|close)$/))) return x[2] === 'vote' ? polls.vote(this, u, x[1], b, need) : polls.close(this, u, x[1], need);
        if (m === 'DELETE' && (x = p.match(/^\/polls\/(\d+)$/))) return polls.remove(this, u, x[1], need);
      }
      if (m === 'GET' && p === '/questions') return questions.list(this, u);
      if (m === 'POST' && p === '/questions/more') return questions.more(this, u, need);
      if (m === 'POST' && (x = p.match(/^\/questions\/(\d+)\/(skip|answer)$/))) return x[2] === 'skip' ? questions.skip(this, u, x[1], need) : questions.answer(this, u, x[1], b, need);
      if (m === 'GET' && p === '/support') return support.mine(this, u);
      if (m === 'POST' && p === '/support') return support.write(this, u, b, { need, line });
      if (m === 'GET' && p === '/notices') return notices.list(this, u);
      if (m === 'POST' && p === '/notices/seen') return notices.saw(this, u, b.id, need);
      if (m === 'POST' && p === '/notices/opened') return notices.opened(this, u, b.id, need);
      if (m === 'POST' && p === '/me/ask') { await this.feature('selfAsk'); return this.askSelf(u, b); }
      if (m === 'GET' && p === '/prompts') return prompts.list(this, u);
      if (m === 'POST' && p === '/prompts') { await this.feature('promptLinks'); return prompts.make(this, u, b, { need, line, ownText, now }); }
      if (m === 'DELETE' && (x = p.match(/^\/prompts\/(\d+)$/))) return prompts.remove(this, u, x[1], { need, now });
      if (m === 'POST' && p === '/activity/seen') { await this.q('UPDATE users SET activity_seen=? WHERE id=?', now(), u.id).run(); return { ok: true }; }
      if ((x = p.match(/^\/answers\/(\d+)\/pin$/)) && (m === 'POST' || m === 'DELETE')) return this.pin(u, x[1], m === 'POST');
      if (m === 'GET' && p === '/messages') return this.inbox(u);
      if (m === 'POST' && (x = p.match(/^\/messages\/(\d+)\/(read|keep|star|unstar|reply|unpublish|delete|block|report)$/))) return this.act(u, x[1], x[2], b);
      if (m === 'GET' && p === '/admin/reports') return this.reports(u);
      if (m === 'POST' && (x = p.match(/^\/admin\/reports\/(\d+)$/))) return this.decide(u, x[1], b);
      throw new Fail(404, 'not_found');
    }
  }

  async function shell(req, env, url) {
    const res = await env.ASSETS.fetch(new Request(new URL('/index.html', url)));
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(SECURITY)) headers.set(k, v);
    headers.set('Cache-Control', 'no-cache');
    headers.delete('ETag');
    // Google's sign-in popup needs these origins and nothing else does.
    headers.set('Content-Security-Policy', `default-src 'self'; script-src 'self' https://apis.google.com; connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; frame-src https://${env.FIREBASE_PROJECT_ID}.firebaseapp.com; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`);
    if (/^\/(r\/|admin|settings|following)/.test(url.pathname)) headers.set('X-Robots-Tag', 'noindex');
    if (url.pathname.startsWith('/r/')) headers.set('Referrer-Policy', 'no-referrer');
    let page = new Response(res.body, { status: 200, headers });
    const handle = url.pathname.match(/^\/([a-z0-9][a-z0-9_.]{1,22}[a-z0-9])\/?$/i)?.[1]?.toLowerCase();
    let title = 'TellMeToo', about = 'اعمل لينك، والناس تبعتلك رسايل من غير ما تقول هي مين.', status = 200;
    if (handle && !ROUTES.has(handle)) {
      const u = await env.DB.prepare("SELECT name,prompt FROM users WHERE handle=? AND status='active'").bind(handle).first();
      if (u) { title = u.prompt || `ابعت رسالة لـ ${u.name}`; about = `${u.name} مش هيعرف مين اللي بعت.`; } else status = 404;
    }
    const answer = url.pathname.match(/^\/a\/(\d+)\/?$/)?.[1];
    if (answer) {
      const u = await env.DB.prepare("SELECT u.name FROM messages m JOIN users u ON u.id=m.uid AND u.status='active' WHERE m.id=? AND m.reply_public=1").bind(Number(answer)).first();
      if (u) { title = `رد من ${u.name}`; about = `اقرا الرد، وابعت لـ ${u.name} رسالة من غير ما يعرف إنت مين.`; } else status = 404;
    }
    page = new HTMLRewriter()
      .on('title', { element(e) { e.setInnerContent(title === 'TellMeToo' ? title : `${title} | TellMeToo`); } })
      .on('meta[property="og:title"]', { element(e) { e.setAttribute('content', title); } })
      .on('meta[property="og:description"],meta[name="description"]', { element(e) { e.setAttribute('content', about); } })
      .on('meta[property="og:image"]', { element(e) { e.setAttribute('content', url.origin + '/og.png'); } })
      .transform(page);
    return status === 200 ? page : new Response(page.body, { status, headers: page.headers });
  }

  const handler = {
    async fetch(req, env, ctx) {
      const url = new URL(req.url), problems = configProblems(env); let x;
      if (url.pathname === '/api/health') return json(problems.length ? { ok: false, missing: problems } : { ok: true }, problems.length ? 503 : 200);
      if (problems.length) return json({ error: 'try_later' }, 503);
      if (url.pathname === '/.well-known/assetlinks.json') {
        const prints = (env.ANDROID_CERT_SHA256 || '').split(',').map(s => s.trim().toUpperCase()).filter(s => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
        return json(prints.length ? [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'com.tellmetoo.app', sha256_cert_fingerprints: prints } }] : [], 200, { 'Cache-Control': 'max-age=3600' });
      }
      // Pages move to the short public address; the API stays reachable on the old one for app builds that still use it.
      if (env.PUBLIC_HOST && url.hostname !== env.PUBLIC_HOST && url.hostname.endsWith('.workers.dev') && !url.pathname.startsWith('/api/') && ['GET', 'HEAD'].includes(req.method))
        return Response.redirect(`https://${env.PUBLIC_HOST}${url.pathname}${url.search}`, 301);
      if ((x = url.pathname.match(/^\/api\/pic\/([\w-]{22})$/)) && req.method === 'GET') return serve(env, x[1], SECURITY);
      if ((x = url.pathname.match(/^\/api\/voice\/([\w-]{22})$/)) && req.method === 'GET') return serveVoice(env, x[1], SECURITY);
      if (now() - cleaned > HOUR) { cleaned = now(); ctx?.waitUntil?.(handler.scheduled(null, env).catch(() => {})); }
      if (!url.pathname.startsWith('/api/')) {
        if (!['GET', 'HEAD'].includes(req.method)) return json({ error: 'not_found' }, 405);
        if (/^\/(assets|img)\/|\.(png|svg|js|webmanifest|ico|txt)$/.test(url.pathname)) return env.ASSETS.fetch(req);
        return shell(req, env, url);
      }
      // The dashboard is on another site, so it gets CORS for its exact address and nothing else.
      const desk = url.pathname.startsWith('/api/desk/'), origin = req.headers.get('Origin');
      const cors = desk && origin && (env.DESK_ORIGINS || '').split(',').map(s => s.trim()).includes(origin)
        ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '600', Vary: 'Origin' } : {};
      if (desk && req.method === 'OPTIONS') return new Response(null, { status: cors['Access-Control-Allow-Origin'] ? 204 : 403, headers: { ...SECURITY, ...cors } });
      // Planned notifications go out on the first request after their time, for the same reason. It never fails the request.
      if (now() - looked >= 60) { looked = now(); await notices.due(env, ctx, pushFetcher).catch(e => console.error('plan error', e?.name)); }
      const api = new Api(req, env, ctx, await keyring(env.APP_KEY));
      let out, status = 200;
      try {
        // Cookies ride along on cross-site requests; only our own pages may write.
        if (req.method !== 'GET' && !req.headers.get('Authorization')) { const o = req.headers.get('Origin'); need(!o || o === url.origin, 403, 'wrong_origin'); }
        out = await api.route();
        if (out instanceof Response) return out;
      } catch (e) {
        if (!(e instanceof Fail)) console.error('api error', e?.name, url.pathname.replace(/[\w-]{43}/, '*'));
        out = { error: e instanceof Fail ? e.code : 'try_later' }; status = e instanceof Fail ? e.status : 500;
      }
      const res = json(out, status, desk ? cors : {}); for (const c of api.setCookies) res.headers.append('Set-Cookie', c); return res;
    },
    async scheduled(_event, env) {
      if (configProblems(env).length) return;
      const t = now(), run = (s, ...p) => env.DB.prepare(s).bind(...p);
      await env.DB.batch([
        run('DELETE FROM hits WHERE expires<?', t), run('DELETE FROM sessions WHERE expires<?', t), run('DELETE FROM retired_handles WHERE until<?', t),
        run("DELETE FROM reports WHERE status='closed' AND closed<?", t - 90 * DAY),
        run('UPDATE messages SET trace=NULL WHERE trace IS NOT NULL AND created<?', t - 90 * DAY), run('DELETE FROM bans WHERE until<?', t),
        run('DELETE FROM desk_log WHERE at<?', t - 365 * DAY),
        ...cleanup(run, t), ...extras.cleanup(run, t), ...held.overdue(run, t), ...support.cleanup(run, t), ...mail.cleanup(run, t), ...crashes.cleanup(run, t), ...watch.cleanup(run, t),
        run("DELETE FROM messages WHERE box='filtered' AND created<?", t - 30 * DAY),
        // Likes left behind by messages removed in other ways (blocks, reports, unsend).
        run('DELETE FROM likes WHERE mid IN (SELECT l.mid FROM likes l LEFT JOIN messages m ON m.id=l.mid WHERE m.id IS NULL LIMIT 500)'),
      ]);
      await dropUnused(env, t - DAY); await dropUnusedVoices(env, t - DAY); await looks.again(env, looker);
    },
  };
  return handler;
}
