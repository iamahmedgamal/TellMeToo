import * as mail from './mail.mjs';
import { search } from './search.mjs';
import { BUILTIN } from './filter.mjs';
import { RESERVED } from './reserved.mjs';
import { cancel, groups, inside, send, sent, takeBack } from './notices.mjs';
import * as held from './held.mjs';
import * as support from './support.mjs';
import * as crashes from './crashes.mjs';
import * as team from './team.mjs';
import * as looks from './looks.mjs';
import { byStaff as givenHandle, taken } from './handles.mjs';
import * as polls from './polls-desk.mjs';
import { usage } from './usage.mjs';
import * as shop from './shop.mjs';
import * as questions from './questions.mjs';
import * as streak from './streak.mjs';
import { byStaff as staffPicture, drop as dropPics, picUrl } from './pics.mjs';
import { activity, answers, devices, face, heard, overview, waiting, realOnly, googleTest, maybeTest } from './insight.mjs';
// What the project dashboard can do beyond reports. Every route here has already passed Api.staff().
// `api` is the request's Api object; `kit` holds app.mjs's own checks, so both sides refuse the same things.
const DAY = 86400, PAGE = 50;
const now = () => Math.floor(Date.now() / 1000);

// Features staff can switch off, texts they can set, and limits. Every client reads these from /api/config.
const DEFAULTS = { signups: true, sending: true, pictures: true, notice: null, question: null, blockWords: [], filterWords: [],
  explore: true, likes: true, follows: true, daily: true, headline: null, themes: ['yellow', 'red', 'green', 'blue', 'pink'], minAndroid: 0, maxMessage: 500, voice: true, voiceSeconds: 30, polls: true, support: true, crashes: true, gifts: false, boosts: false, photoCheck: true, handleMin: 5, handleMax: 20, handleDays: 30, reservedNames: [], updateText: null,
  // Money: both stay closed until the accounts behind them exist. The ad units are Google's public test ones.
  ads: false, adBanner: 'ca-app-pub-5861917371724466/9428658528', adRewarded: 'ca-app-pub-5861917371724466/8768458175', plusSale: false,
  randomAsk: true, promptLinks: true, storyTemplates: true, birthdays: true, ...shop.SHOP,
  // How long a sender can take a message back from the page that says it was sent. The owner's push waits for the same time.
  undo: true, undoSeconds: 5, hiddenWords: true, selfAsk: true, cards: true, weekly: true, instagram: true,
  // What someone sending from the website is offered: a browser notification when answered, and the app.
  // The app button starts closed: during closed testing the store page opens only for testers.
  // Who on the team hears about new support messages and reports on their phone: TellMeToo usernames.
  alertSupport: true, alertReports: true, alertTo: [],
  // Google Play's closed test: when it started (null until staff set it), how many testers and days it asks for.
  testStart: null, testGoal: 12, testDays: 14,
  sentBox: true, likesSort: true, notInterested: true, likers: true, replyPush: true, appPrompt: false, appUrl: 'https://play.google.com/store/apps/details?id=com.tellmetoo.app', senderNote: null,
  // Only the Android app has these.
  widget: true, appLock: true, ratePrompt: true,
  // An ad can bring back a missed day only once the app has ads, so that starts closed.
  streak: true, streakAds: false, streakMaxDays: 3, plusFreezes: 2,
  holdFlagged: true, badges: true, visitors: true, reactions: true,
  // The ones on offer, in order. Laughing starts off: under an answer it can read as laughing at someone.
  reactionSet: ['heart', 'fire', 'clap', 'touched', 'wow'], invites: true, inviteFreezes: 1, invitePlusDays: 0,
  // Built-in words staff have switched off, and whether links and phone numbers are set aside.
  allowWords: [], filterLinks: true, filterNumbers: true,
  // Limits only the server knows: refused messages in a day, and different reporters in a month, before a sender is paused.
  autoStrikes: 5, autoReporters: 3, sendsPerDay: 60, sendsPerHour: 20,
  // Gmail lets the app's free account send about 500 a day.
  mailPerDay: 300 };
const saved = new WeakMap();
// Every reaction staff can choose from. All of them are kind: nothing that can be used to mock the person answering.
export const REACTION_CATALOG = { heart: '❤️', fire: '🔥', clap: '👏', touched: '🥹', wow: '😮', smile: '😊', hug: '🤗', strong: '💪', hundred: '💯', sparkle: '✨', rose: '🌹', thumbs: '👍', pray: '🤲', laugh: '😂' };
// Read on every send, so it is kept for a minute. A change reaches every server within that minute.
export async function settings(env, fresh = false) {
  const had = saved.get(env.DB);
  if (had && !fresh && now() - had.at < 60) return had.value;
  const { results } = await env.DB.prepare('SELECT key,value FROM settings').all();
  const value = { ...DEFAULTS, ...Object.fromEntries(results.map(r => [r.key, JSON.parse(r.value)])) };
  saved.set(env.DB, { at: now(), value }); return value;
}

const log = (api, action, handle = null, detail = null, uid = null) => api.q('INSERT INTO desk_log(at,staff,action,handle,detail,uid) VALUES(?,?,?,?,?,?)', now(), api.staffId, action, handle, detail, uid);
export const logDecision = (api, report, decision, handle) => log(api, 'report_' + decision, handle, report.reason, report.uid);

const cut = (rows, cursor) => ({ rows: rows.slice(0, PAGE), next: rows.length > PAGE ? cursor(rows[PAGE - 1]) : null });
const before = api => Number(api.url.searchParams.get('cursor')) || Number.MAX_SAFE_INTEGER;

async function person(api, id, need) { const u = await api.q('SELECT * FROM users WHERE id=?', id).first(); need(u, 404, 'not_found'); return u; }

const SORTS = { new: null, seen: 'coalesce(u.seen,0)', followers: 'followers', messages: 'messages', reports: 'reports' };
const FILTERS = { '': '1', active: "u.status='active'", suspended: "u.status='suspended'", verified: 'u.verified=1', team: 'u.verified>1', plus: 'u.plus_until>?4', featured: 'u.explore=1', hidden: 'u.explore=-1',
  reported: "EXISTS(SELECT 1 FROM reports r WHERE r.uid=u.id AND r.kind='page')", googleTest: "coalesce(u.test,CASE WHEN coalesce(u.email,'') LIKE '%@cloudtestlabaccounts.com' THEN 1 ELSE 0 END)=1",
  maybeTest: "u.test IS NULL AND coalesce(u.email,'') GLOB '*[a-z].[0-9][0-9][0-9][0-9][0-9]@gmail.com' AND coalesce(u.email,'') NOT LIKE '%@cloudtestlabaccounts.com'" };
// Who has opened the Android app since the closed test started, without Google's own test accounts. Google counts
// testers who joined on Play; this counts the ones who really signed in, which is what the 14 days need anyway.
async function testing(api) {
  const s = await settings(api.env);
  if (!s.testStart) return { start: null, goal: s.testGoal, days: s.testDays, testers: [] };
  const { results } = await api.q(`SELECT u.id,u.handle,u.name,u.avatar,u.verified,u.plus_until,min(x.created) AS first,max(x.seen) AS last FROM sessions x JOIN users u ON u.id=x.uid
    WHERE x.client='android' AND x.seen>=? AND ${realOnly('u.email')} GROUP BY u.id ORDER BY first LIMIT 200`, s.testStart).all();
  return { start: s.testStart, goal: s.testGoal, days: s.testDays, testers: results.map(u => ({ ...face(api, u), first: u.first, last: u.last })) };
}
async function people(api, need) {
  const p = api.url.searchParams, q = (p.get('q') || '').trim().slice(0, 40).replace(/[\\%_]/g, '\\$&'), status = p.get('status') || '', sort = p.get('sort') || 'new';
  need(Object.hasOwn(FILTERS, status) && Object.hasOwn(SORTS, sort), 400, 'bad_value');
  // Newest first pages by row number, which stays right while people join. The other orders count from the top.
  const by = SORTS[sort], at = by ? Number(p.get('cursor')) || 0 : before(api);
  const { results } = await api.q(`SELECT u.rowid AS n,u.id,u.handle,u.name,u.email,u.test,u.status,u.paused,u.avatar,u.verified,u.plus_until,u.created,u.seen,u.explore,(SELECT count(*) FROM messages m WHERE m.uid=u.id) AS messages,
    (SELECT count(*) FROM follows f WHERE f.followee=u.id) AS followers,(SELECT count(*) FROM reports r WHERE r.uid=u.id AND r.kind='page') AS reports FROM users u
    WHERE ${by ? '?1=?1' : 'u.rowid<?1'} AND ?4=?4 AND (?2='' OR u.handle LIKE ?2||'%' ESCAPE '\\' OR u.name LIKE '%'||?2||'%' ESCAPE '\\' OR u.email LIKE ?2||'%' ESCAPE '\\') AND ${FILTERS[status]} ORDER BY ${by ? by + ' DESC,' : ''}u.rowid DESC LIMIT ?3 ${by ? 'OFFSET ?1' : ''}`,
  at, q, PAGE + 1, now()).all();
  const { rows, next } = cut(results, r => by ? at + PAGE : r.n);
  return { items: rows.map(u => ({ ...face(api, u), status: u.status, paused: !!u.paused, created: u.created, seen: u.seen, explore: u.explore, messages: u.messages, followers: u.followers, reports: u.reports })), next };
}

async function detail(api, u) {
  const one = r => r.results[0], count = (table, more = '') => api.q(`SELECT count(*) AS n FROM ${table} WHERE uid=?${more}`, u.id);
  const [m, blocks, sessions, devices, about, made, followers, following, visits, notes, others] = await api.env.DB.batch([
    api.q("SELECT count(*) AS total, coalesce(sum(created>?),0) AS week, coalesce(sum(read=0 AND box='inbox'),0) AS unread, coalesce(sum(box='filtered'),0) AS filtered, count(replied) AS replied, coalesce(sum(likes),0) AS likes, max(replied) AS lastReply, coalesce(sum(reply_public),0) AS published, max(created) AS last FROM messages WHERE uid=?", now() - 7 * DAY, u.id),
    count('blocks'), count('sessions', ` AND expires>${now()}`), count('push'), count('reports', " AND kind='page'"), count('reports', " AND kind='message'"),
    api.q('SELECT count(*) AS n FROM follows WHERE followee=?', u.id), api.q('SELECT count(*) AS n FROM follows WHERE follower=?', u.id),
    api.q('SELECT coalesce(sum(n),0) AS n FROM visits WHERE uid=? AND day>?', u.id, Math.floor(now() / DAY) - 30), api.q("SELECT coalesce(sum(kind='note'),0) AS notes, coalesce(sum(kind='warning'),0) AS warnings FROM notes WHERE uid=?", u.id),
    api.q('SELECT count(DISTINCT o.uid) AS n FROM owner_devices d JOIN owner_devices o ON o.dev=d.dev AND o.uid<>d.uid WHERE d.uid=?', u.id),
  ]);
  return { id: u.id, handle: u.handle, name: u.name, email: u.email ?? null, googleTest: googleTest(u), maybeTest: maybeTest(u), testSet: u.test ?? null, prompt: u.prompt, bio: u.bio ?? '', explore: u.explore ?? 0, seen: u.seen ?? null, visits: one(visits).n, ...one(notes), sameDevice: one(others).n, theme: u.theme, paused: !!u.paused, status: u.status, suspendedUntil: u.suspended_until ?? null, namedOnly: !!u.named_only, streak: await streak.forStaff(api, u),
    verified: u.verified === 1, mark: MARKS[u.verified || 0], actAs: !!u.acts, plusUntil: u.plus_until ?? null, avatar: u.avatar ? api.url.origin + picUrl(u.avatar) : null, created: u.created, messages: one(m),
    hiddenWords: (await api.words(u)).length, blocks: one(blocks).n, sessions: one(sessions).n, devices: one(devices).n, followers: one(followers).n, following: one(following).n, reports: { about: one(about).n, made: one(made).n } };
}

const MARKS = [null, 'verified', 'official', 'staff'];
async function edit(api, u, b, { need, line, randomToken }) {
  // The verified mark and Plus are the owner's to give.
  need(!api.can || !['verified', 'plusUntil', 'mark', 'actAs', 'take'].some(k => k in b), 403, 'owner_only');
  const next = { ...u }, todo = [], fields = []; let free;
  if ('name' in b) next.name = line(b.name, 40, 'bad_name');
  if ('prompt' in b) next.prompt = line(b.prompt, 100, 'bad_prompt', { empty: true });
  if ('bio' in b) next.bio = line(b.bio, 160, 'bad_bio', { empty: true });
  // 1 puts the page among the suggested ones in Explore, -1 keeps it and its answers out of it.
  if ('explore' in b) { need([-1, 0, 1].includes(b.explore), 400, 'bad_value'); next.explore = b.explore; }
  if ('paused' in b) { need(typeof b.paused === 'boolean', 400, 'bad_value'); next.paused = +b.paused; }
  if ('namedOnly' in b) { need(typeof b.namedOnly === 'boolean', 400, 'bad_value'); next.named_only = +b.namedOnly; }
  if ('handle' in b && b.handle !== u.handle) next.handle = givenHandle(b.handle, need);
  if ('status' in b) { need(['active', 'suspended'].includes(b.status), 400, 'bad_value'); next.status = b.status; }
  if ('days' in b) need(b.status === 'suspended' && Number.isInteger(b.days) && b.days >= 1 && b.days <= 365, 400, 'bad_value');
  if ('phones' in b) need(b.status === 'suspended' && typeof b.phones === 'boolean', 400, 'bad_value');
  // Verified is a mark staff give by hand. Plus is shown on the page; until payments exist staff set it, with an end date or none.
  if ('verified' in b) { need(typeof b.verified === 'boolean', 400, 'bad_value'); next.verified = +b.verified; }
  if ('mark' in b) {
    need(MARKS.includes(b.mark), 400, 'bad_value'); next.verified = MARKS.indexOf(b.mark);
    need(next.verified !== 2 || u.verified === 2 || !await api.q('SELECT 1 FROM users WHERE verified=2').first(), 409, 'official_exists');
  }
  if ('actAs' in b) { need(typeof b.actAs === 'boolean', 400, 'bad_value'); next.acts = +b.actAs; }
  if ('plusUntil' in b) { need(b.plusUntil === null || (Number.isInteger(b.plusUntil) && b.plusUntil > 0), 400, 'bad_value'); next.plus_until = b.plusUntil; }
  if (b.avatar === null && u.avatar) { next.avatar = null; todo.push(log(api, 'avatar_remove', next.handle, null, u.id)); }
  if (next.handle !== u.handle) {
    need(!api.can || !await taken(api, next.handle), 403, 'owner_only');
    const holder = await api.q('SELECT id,handle FROM users WHERE handle=?', next.handle).first(); need(!holder || b.take === true, 409, 'handle_taken');
    // Taken from whoever has it: they get a new name at once and a notification, and keep everything else.
    if (holder) {
      const other = `${holder.handle.replace(/\W/g, '_').slice(0, 14)}_${parseInt(randomToken().replace(/\W|_/g, '').slice(0, 8), 36) % 9000 + 1000}`;
      free = api.q('UPDATE users SET handle=? WHERE id=?', other, holder.id);
      todo.push(free, log(api, 'handle_take', other, holder.handle, holder.id),
        api.q("INSERT INTO notices(uid,at,staff,title,text,link,reach) VALUES(?,?,?,?,?,'/settings',1)", holder.id, now(), api.staffId, 'اسم صفحتك اتغيّر · New username', `اسم صفحتك بقى ${other}، ولينكك القديم بقى مع حد تاني.\nYour username is now ${other}. Your old link belongs to someone else.`));
    }
    todo.push(api.q('INSERT OR REPLACE INTO retired_handles VALUES(?,?)', await api.keys.hash('handle', u.handle), now() + 180 * DAY));
  }
  for (const k of ['name', 'prompt', 'bio', 'paused', 'handle', 'verified', 'plus_until', 'named_only', 'acts']) if ((next[k] ?? null) !== (u[k] ?? null)) fields.push(k);
  if (fields.length) todo.push(log(api, 'user_edit', next.handle, fields.join(', '), u.id));
  if (next.explore !== u.explore) todo.push(log(api, 'explore', next.handle, String(next.explore), u.id));
  if (next.status !== u.status) {
    const key = await api.keys.hash('fuid', u.fuid);
    const until = next.suspended_until = next.status === 'suspended' && b.days ? now() + b.days * DAY : null;
    if (next.status === 'suspended') todo.push(api.q("INSERT INTO bans(key,created,kind,until) VALUES(?,?,'account',?) ON CONFLICT(key) DO UPDATE SET until=excluded.until", key, now(), until),
      ...(b.phones ? [api.q("INSERT OR IGNORE INTO bans(key,created,kind,until,note) SELECT dev,?,'owner-device',?,uid FROM owner_devices WHERE uid=?", now(), until, u.id)] : []), api.q('DELETE FROM sessions WHERE uid=?', u.id), log(api, 'user_suspend', next.handle, b.reason ? line(b.reason, 200, 'bad_note') : null, u.id));
    else todo.push(api.q('DELETE FROM bans WHERE key=?', key), api.q("DELETE FROM bans WHERE kind='owner-device' AND note=?", u.id), log(api, 'user_restore', next.handle, null, u.id));
  }
  if (todo.length) {
    // The name is freed before it is given.
    const freed = todo.findIndex(s => s === free); todo.splice(freed < 0 ? 0 : freed + 1, 0, api.q('UPDATE users SET name=?,prompt=?,bio=?,explore=?,paused=?,named_only=?,handle=?,status=?,suspended_until=?,verified=?,plus_until=?,avatar=?,acts=? WHERE id=?', next.name, next.prompt, next.bio, next.explore, next.paused, next.named_only ?? 0, next.handle, next.status, next.suspended_until ?? null, next.verified ?? 0, next.plus_until ?? null, next.avatar ?? null, next.acts ?? 0, u.id));
    try { await api.env.DB.batch(todo); } catch (e) { need(!/UNIQUE/.test(String(e?.message)), 409, 'handle_taken'); throw e; }
    if (u.avatar && !next.avatar) await dropPics(api.env, [u.avatar]);
  }
  return detail(api, next);
}

// The app's own account. Nobody signs in to it: people the owner chose act as it from their own accounts.
async function official(api, b, { need, line }) {
  need(!await api.q('SELECT 1 FROM users WHERE verified=2').first(), 409, 'official_exists');
  const handle = givenHandle(b.handle, need), name = line(b.name, 40, 'bad_name'), id = crypto.randomUUID();
  need(!await api.q('SELECT 1 FROM users WHERE handle=?', handle).first(), 409, 'handle_taken');
  await api.env.DB.batch([api.q("INSERT INTO users(id,fuid,handle,name,created,verified,welcomed) VALUES(?,'official',?,?,?,2,1)", id, handle, name, now()), log(api, 'official_make', handle, null, id)]);
  return detail(api, await person(api, id, need));
}

// Who follows whom. Only staff see names; the app shows an owner a number and nobody else anything.
async function follows(api, u, side) {
  const [mine, other] = side === 'followers' ? ['followee', 'follower'] : ['follower', 'followee'];
  const [at, id] = (api.url.searchParams.get('cursor') || '').split('~'), created = Number(at) || Number.MAX_SAFE_INTEGER;
  const { results } = await api.q(`SELECT u.id,u.handle,u.name,u.status,u.avatar,u.verified,u.plus_until,f.created FROM follows f JOIN users u ON u.id=f.${other} WHERE f.${mine}=?1 AND (f.created<?2 OR (f.created=?2 AND u.id>?3)) ORDER BY f.created DESC,u.id LIMIT ?4`, u.id, created, id || '', PAGE + 1).all();
  const { rows, next } = cut(results, r => `${r.created}~${r.id}`); return { items: rows.map(r => ({ ...face(api, r), status: r.status, created: r.created })), next };
}

// What the person already shows on their own page. A private message is never returned by the dashboard:
// the privacy page promises only its owner and its sender see it, unless someone reports it.
async function published(api, u) {
  const { results } = await api.q('SELECT id,body,reply,replied,pic,voice,voice_secs,likes FROM messages WHERE uid=? AND reply_public=1 AND id<? ORDER BY id DESC LIMIT ?', u.id, before(api), PAGE + 1).all();
  const { rows, next } = cut(results, r => r.id);
  return { next, items: await Promise.all(rows.map(async m => ({ id: m.id, at: m.replied, likes: m.likes, text: await api.keys.open(m.body, 'msg:' + u.id), reply: await api.keys.open(m.reply, 'reply:' + u.id), pic: m.pic ? api.url.origin + picUrl(m.pic) : null, ...heard(api, m) }))) };
}

async function bans(api) {
  const [at, key] = (api.url.searchParams.get('cursor') || '').split('~'), created = Number(at) || Number.MAX_SAFE_INTEGER;
  const { results } = await api.q(`SELECT b.key AS id,b.created,b.kind,b.until,b.note,(SELECT r.reason FROM reports r WHERE r.sender=b.key AND r.decision='ban' ORDER BY r.id DESC LIMIT 1) AS reason,
    (SELECT u.handle FROM reports r JOIN users u ON u.id=r.uid WHERE r.sender=b.key AND r.decision='ban' ORDER BY r.id DESC LIMIT 1) AS handle
    FROM bans b WHERE b.kind<>'account' AND (b.until IS NULL OR b.until>?4) AND (b.created<?1 OR (b.created=?1 AND b.key>?2)) ORDER BY b.created DESC,b.key LIMIT ?3`, created, key || '', PAGE + 1, now()).all();
  const { rows, next } = cut(results, r => `${r.created}~${r.id}`); return { items: rows, next };
}

async function saveSettings(api, b, { need, line }) {
  const put = {};
  for (const k of ['signups', 'sending', 'pictures', 'explore', 'likes', 'follows', 'daily', 'streak', 'streakAds', 'voice', 'holdFlagged', 'badges', 'visitors', 'reactions', 'invites', 'polls', 'support', 'crashes', 'gifts', 'boosts', 'photoCheck', 'randomAsk', 'promptLinks', 'storyTemplates', 'birthdays', 'undo', 'hiddenWords', 'selfAsk', 'cards', 'weekly', 'instagram', 'widget', 'appLock', 'ratePrompt', 'ads', 'plusSale', 'sentBox', 'likesSort', 'notInterested', 'likers', 'replyPush', 'alertSupport', 'alertReports', 'appPrompt', 'filterLinks', 'filterNumbers']) if (k in b) { need(typeof b[k] === 'boolean', 400, 'bad_value'); put[k] = b[k]; }
  for (const [k, low, high] of [['minAndroid', 0, 1e6], ['testGoal', 1, 100], ['testDays', 1, 60], ['maxMessage', 50, 500], ['voiceSeconds', 5, 60], ['undoSeconds', 3, 15], ['autoStrikes', 2, 50], ['autoReporters', 2, 50], ['sendsPerDay', 5, 500], ['sendsPerHour', 1, 200], ['mailPerDay', 1, 450], ['streakMaxDays', 0, 7], ['plusFreezes', 0, 10], ['inviteFreezes', 0, 5], ['invitePlusDays', 0, 30], ['handleMin', 3, 10], ['handleMax', 12, 24], ['handleDays', 0, 365]]) if (k in b) { need(Number.isInteger(b[k]) && b[k] >= low && b[k] <= high, 400, 'bad_number'); put[k] = b[k]; }
  for (const k of ['adBanner', 'adRewarded']) if (k in b) { need(typeof b[k] === 'string' && /^ca-app-pub-\d{16}\/\d{10}$/.test(b[k]), 400, 'bad_value'); put[k] = b[k]; }
  if ('reactionSet' in b) { need(Array.isArray(b.reactionSet) && b.reactionSet.length >= 1 && b.reactionSet.length <= 6 && b.reactionSet.every(k => Object.hasOwn(REACTION_CATALOG, k)), 400, 'bad_value'); put.reactionSet = [...new Set(b.reactionSet)]; }
  if ('themes' in b) { need(Array.isArray(b.themes) && b.themes.length && b.themes.every(t => DEFAULTS.themes.includes(t)), 400, 'bad_themes'); put.themes = DEFAULTS.themes.filter(t => b.themes.includes(t)); }
  // A minimum above every version anyone has would lock everybody out with nothing to update to.
  if (put.minAndroid) need(put.minAndroid <= ((await crashes.versions(api))[0]?.version || 0), 400, 'no_such_version');
  if ('updateText' in b) put.updateText = b.updateText === null ? null : { ar: line(b.updateText?.ar, 200, 'bad_notice'), en: line(b.updateText?.en, 200, 'bad_notice') };
  // Only our own page on Google Play, or our own site: senders must never be sent anywhere else.
  if ('appUrl' in b) { need(typeof b.appUrl === 'string' && b.appUrl.length <= 200 && /^https:\/\/(play\.google\.com\/|tellmetoo\.pages\.dev\/)/.test(b.appUrl), 400, 'bad_link'); put.appUrl = b.appUrl; }
  if ('senderNote' in b) put.senderNote = b.senderNote === null ? null : { ar: line(b.senderNote?.ar, 200, 'bad_notice'), en: line(b.senderNote?.en, 200, 'bad_notice') };
  if ('headline' in b) put.headline = b.headline === null ? null : { ar: line(b.headline?.ar, 60, 'bad_headline'), en: line(b.headline?.en, 60, 'bad_headline') };
  if ('notice' in b) {
    const n = b.notice, link = n?.link ?? null, until = n?.until ?? null;
    if (n !== null) { need(link === null || inside(link), 400, 'bad_link'); need(until === null || (Number.isInteger(until) && until > now()), 400, 'bad_time'); }
    put.notice = n === null ? null : { ar: line(n?.ar, 200, 'bad_notice'), en: line(n?.en, 200, 'bad_notice'), link, until };
  }
  // Stands in for the app's own question of the day until it is cleared. 100 is the most a page's question can hold.
  if ('question' in b) put.question = b.question === null ? null : { ar: line(b.question?.ar, 100, 'bad_question'), en: line(b.question?.en, 100, 'bad_question') };
  if ((put.handleMin ?? 0) > 0 || put.handleMax) { const s = { ...await settings(api.env), ...put }; need(s.handleMin <= s.handleMax, 400, 'bad_number'); }
  if ('testStart' in b) { need(b.testStart === null || (Number.isInteger(b.testStart) && b.testStart > 1.7e9 && b.testStart <= now() + DAY), 400, 'bad_time'); put.testStart = b.testStart; }
  if ('alertTo' in b) {
    need(Array.isArray(b.alertTo) && b.alertTo.length <= 10, 400, 'bad_words');
    const want = [...new Set(b.alertTo.map(w => line(w, 40, 'bad_words').replace(/^[@/]/, '').toLowerCase()))];
    const found = want.length ? (await api.q(`SELECT handle FROM users WHERE handle IN (${want.map(() => '?').join(',')})`, ...want).all()).results.map(r => r.handle) : [];
    need(found.length === want.length, 400, 'no_such_user'); put.alertTo = want;
  }
  for (const k of ['blockWords', 'filterWords', 'reservedNames', 'allowWords']) if (k in b) {
    need(Array.isArray(b[k]) && b[k].length <= 300, 400, 'bad_words'); put[k] = [...new Set(b[k].map(w => line(w, 40, 'bad_words')))];
  }
  need(!api.can || !shop.MONEY.some(k => k in b), 403, 'owner_only'); Object.assign(put, shop.prices(b, need));
  const keys = Object.keys(put);
  if (keys.length) await api.env.DB.batch([...keys.map(k => api.q('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, JSON.stringify(put[k]))),
    log(api, 'settings', null, keys.map(k => typeof put[k] === 'boolean' ? `${k}: ${put[k] ? 'on' : 'off'}` : typeof put[k] === 'number' ? `${k}: ${put[k]}` : k).join(', '))]);
  return settings(api.env, true);
}

const cairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' });
const kept = new Map();
async function daily(api, need) {
  const span = Number(api.url.searchParams.get('days') || 30); need(Number.isInteger(span) && span >= 7 && span <= 90, 400, 'bad_value');
  const had = kept.get(span); if (had && now() - had.at < 600) return had.value;
  // Counted by the hour and put into Cairo days here, because SQLite does not know Egypt's summer time.
  const from = now() - (span + 1) * DAY, today = cairo.format(new Date()), days = new Map();
  for (let i = span - 1, noon = Date.parse(today + 'T12:00:00Z'); i >= 0; i--) days.set(new Date(noon - i * DAY * 1000).toISOString().slice(0, 10), { accounts: 0, messages: 0, replies: 0, follows: 0, reports: 0 });
  const kinds = [['accounts', 'users', 'created'], ['messages', 'messages', 'created'], ['replies', 'messages', 'replied'], ['follows', 'follows', 'created'], ['reports', 'reports', 'created']];
  const [top, ...sets] = await api.env.DB.batch([
    api.q('SELECT u.id,u.handle,u.name,count(*) AS messages FROM messages m JOIN users u ON u.id=m.uid WHERE m.created>? GROUP BY u.id ORDER BY messages DESC,u.handle LIMIT 10', now() - span * DAY),
    ...kinds.map(([, t, at]) => api.q(`SELECT ${at}/3600 AS h,count(*) AS n FROM ${t} WHERE ${at}>? GROUP BY h`, from))]);
  sets.forEach((set, i) => { for (const r of set.results) { const d = days.get(cairo.format(new Date(r.h * 3600000))); if (d) d[kinds[i][0]] += r.n; } });
  const value = { days: [...days].map(([day, n]) => ({ day, ...n })), top: top.results };
  kept.set(span, { at: now(), value }); return value;
}

// Notes stay between staff. A warning reaches the person inside the app and waits until they confirm it.
async function notes(api, u) { return { items: (await api.q('SELECT id,at,staff,kind,text,seen FROM notes WHERE uid=? ORDER BY id DESC LIMIT 100', u.id).all()).results }; }
async function addNote(api, u, b, { need, line }) {
  need(['note', 'warning'].includes(b.kind), 400, 'bad_value'); const text = line(b.text, 500, 'bad_note', { multiline: true });
  await api.env.DB.batch([api.q('INSERT INTO notes(uid,at,staff,kind,text) VALUES(?,?,?,?,?)', u.id, now(), api.staffId, b.kind, text), log(api, b.kind === 'warning' ? 'warn' : 'note_add', u.handle, null, u.id)]);
  return notes(api, u);
}

export async function desk(api, m, p, kit) {
  const { need } = kit; let x;
  if (m === 'GET') {
    if (p === '/desk/users') return people(api, need);
    // Each part of the results shows only to staff allowed to see that part.
    if (p === '/desk/search') return search(api, need, part => !api.can || api.can.includes(part));
    if (p === '/desk/overview') { const span = Number(api.url.searchParams.get('days') || 30); need([7, 30, 90].includes(span), 400, 'bad_value'); return overview(api, span); }
    // Who liked one published answer, newest first. Staff see this; the owner sees it in the app.
    if ((x = p.match(/^\/desk\/answers\/(\d+)\/likes$/))) {
      const { results } = await api.q('SELECT u.id,u.handle,u.name,u.avatar,u.verified,u.plus_until,u.email,l.created AS at FROM likes l JOIN users u ON u.id=l.uid WHERE l.mid=? ORDER BY l.created DESC LIMIT 200', Number(x[1])).all();
      return { items: results.map(u => ({ ...face(api, u), at: u.at })) };
    }
    if (p === '/desk/answers') { const f = api.url.searchParams; return answers(api, { sort: f.get('sort'), pics: f.get('pics') === '1', cursor: f.get('cursor') }); }
    if (p === '/desk/bans') return bans(api);
    if (p === '/desk/questions') return questions.bank(api, need);
    if (p === '/desk/notices') return sent(api);
    if (p === '/desk/notices/groups') return groups(api);
    if (p === '/desk/crashes') return crashes.list(api);
    if (p === '/desk/versions') return { items: await crashes.versions(api) };
    if (p === '/desk/team') return team.list(api);
    if (p === '/desk/held') return held.list(api);
    if (p === '/desk/polls') return polls.list(api);
    if (p === '/desk/support') return support.talks(api, need);
    if (p === '/desk/usage') return usage(api);
    if (p === '/desk/testing') return testing(api);
    if (p === '/desk/mail') return mail.state(api);
    if (p === '/desk/coins') return shop.overview(api);
    if (p === '/desk/coins/moves') return shop.more(api);
    if (p === '/desk/settings') return { ...await settings(api.env, true), reactionCatalog: REACTION_CATALOG, builtinWords: BUILTIN, builtinNames: RESERVED };
    if (p === '/desk/daily') return daily(api, need);
    if (p === '/desk/log') {
      const f = api.url.searchParams, uid = f.get('uid'), staff = f.get('staff'), action = f.get('action');
      const { results } = await api.q('SELECT l.*,(SELECT name FROM moderators m WHERE m.uid=l.staff) AS name FROM desk_log l WHERE l.id<?1 AND (?3 IS NULL OR l.uid=?3) AND (?4 IS NULL OR l.staff=?4) AND (?5 IS NULL OR l.action=?5) ORDER BY l.id DESC LIMIT ?2', before(api), PAGE + 1, uid || null, staff || null, action || null).all();
      const { rows, next } = cut(results, r => r.id); return { items: rows, next };
    }
  }
  if (p === '/desk/team' && m === 'POST') return team.save(api, await api.body(), kit, log, kit.isOwner);
  if (p === '/desk/team' && m === 'DELETE') return team.remove(api, await api.body(), need, log);
  if (m === 'PATCH' && (x = p.match(/^\/desk\/crashes\/([\w-]{22})$/))) return crashes.mark(api, x[1], await api.body(), need, log);
  if (m === 'GET' && p === '/desk/pics') return looks.list(api);
  if (m === 'POST' && (x = p.match(/^\/desk\/pics\/([\w-]{22})$/))) return looks.decide(api, x[1], await api.body(), kit, log);
  if (m === 'DELETE' && (x = p.match(/^\/desk\/messages\/(\d+)\/pic$/))) return looks.dropFromAnswer(api, Number(x[1]), need, log);
  if (m === 'POST' && p === '/desk/official') return official(api, await api.body(), kit);
  if (m === 'POST' && (x = p.match(/^\/desk\/users\/([\w-]{1,64})\/avatar$/))) { const u = await person(api, x[1], need), next = await staffPicture(api, u, kit); await log(api, 'avatar_set', u.handle, null, u.id).run(); return detail(api, next); }
  if (m === 'POST' && p === '/desk/questions') return questions.add(api, await api.body(), kit, log);
  if ((x = p.match(/^\/desk\/questions\/(\d+)$/)) && m === 'PATCH') return questions.change(api, Number(x[1]), await api.body(), kit, log);
  if (x && m === 'DELETE') return questions.remove(api, Number(x[1]), need, log);
  if (m === 'POST' && (x = p.match(/^\/desk\/held\/(\d+)$/))) return held.decide(api, Number(x[1]), await api.body(), kit, log);
  if (m === 'DELETE' && (x = p.match(/^\/desk\/planned\/(\d+)$/))) return cancel(api, Number(x[1]), need, log);
  if (m === 'POST' && (x = p.match(/^\/desk\/polls\/(\d+)\/close$/))) return polls.close(api, Number(x[1]), need, log);
  if (m === 'DELETE' && (x = p.match(/^\/desk\/polls\/(\d+)$/))) return polls.remove(api, Number(x[1]), need, log);
  if (m === 'POST' && (x = p.match(/^\/desk\/boosts\/(\d+)\/stop$/))) return shop.stopBoost(api, Number(x[1]), await api.body(), need, log);
  if (m === 'POST' && p === '/desk/notices') return send(api, await api.body(), kit, log);
  if (m === 'POST' && p === '/desk/mail/client') return mail.setClient(api, await api.body(), kit, log);
  if (m === 'POST' && p === '/desk/mail/start') return mail.start(api, kit);
  if (m === 'POST' && p === '/desk/mail/send') return mail.send(api, await api.body(), kit, log);
  if (m === 'DELETE' && p === '/desk/mail') return mail.unlink(api, log);
  if (m === 'DELETE' && (x = p.match(/^\/desk\/notices\/(\d+)$/))) return takeBack(api, Number(x[1]), need, log);
  if (m === 'DELETE' && (x = p.match(/^\/desk\/notes\/(\d+)$/))) { const gone = await api.q('DELETE FROM notes WHERE id=? RETURNING uid,kind', Number(x[1])).first(); need(gone, 404, 'not_found'); await log(api, 'note_remove', null, gone.kind, gone.uid).run(); return { ok: true }; }
  // Staff settle whether an account is one of Google's test accounts: true, false (a real person), or null (let the server decide).
  if (m === 'POST' && (x = p.match(/^\/desk\/users\/([\w-]{1,64})\/test$/))) {
    const u = await person(api, x[1], need), b = await api.body(); need([true, false, null].includes(b.test), 400, 'bad_value');
    await api.env.DB.batch([api.q('UPDATE users SET test=? WHERE id=?', b.test === null ? null : b.test ? 1 : 0, u.id), log(api, 'test_mark', u.handle, b.test === null ? 'auto' : b.test ? 'test' : 'real', u.id)]);
    return detail(api, await person(api, u.id, need));
  }
  if (m === 'DELETE' && (x = p.match(/^\/desk\/users\/([\w-]{1,64})\/devices\/(\d+)$/))) {
    const u = await person(api, x[1], need), gone = await api.q('DELETE FROM sessions WHERE rowid=? AND uid=?', Number(x[2]), u.id).run(); need(gone.meta.changes, 404, 'not_found');
    await log(api, 'device_signout', u.handle, null, u.id).run(); return devices(api, u);
  }
  if ((x = p.match(/^\/desk\/users\/([\w-]{1,64})(?:\/(signout|published|followers|following|activity|devices|notes|waiting|streak|support|coins))?$/))) {
    const u = await person(api, x[1], need);
    if (m === 'GET') { 
      const more = { published, activity: () => activity(api, u, 30), devices, notes, waiting, support: support.read, coins: shop.wallet }[x[2]]; need(!['signout', 'streak'].includes(x[2]), 404, 'not_found');
      // Which accounts a moderator opened is part of the log, once an hour for each.
      if (!x[2] && api.can && !await api.q("SELECT 1 FROM desk_log WHERE uid=? AND staff=? AND action='user_view' AND at>?", u.id, api.staffId, now() - 3600).first()) await log(api, 'user_view', u.handle, null, u.id).run();
      return !x[2] ? detail(api, u) : more ? more(api, u) : follows(api, u, x[2]);
    }
    const b = await api.body();
    if (m === 'PATCH' && !x[2]) return edit(api, u, b, kit);
    if (m === 'POST' && x[2] === 'notes') return addNote(api, u, b, kit);
    if (m === 'POST' && x[2] === 'support') return support.answer(api, u, b, kit, log);
    if (m === 'POST' && x[2] === 'coins') return shop.give(api, u, b, need, log);
    if (m === 'POST' && x[2] === 'streak') { await streak.setByStaff(api, u, b, need, log); return detail(api, u); }
    if (m === 'POST' && x[2] === 'signout') { await api.env.DB.batch([api.q('DELETE FROM sessions WHERE uid=?', u.id), log(api, 'user_signout', u.handle, null, u.id)]); return { ok: true }; }
    if (m === 'DELETE' && !x[2]) { const done = await api.deleteMe(u, b); api.setCookies = []; await log(api, 'user_delete', u.handle).run(); return done; }
  }
  // Takes an answer off the public page. The owner keeps the message and the reply in their inbox.
  if (m === 'POST' && (x = p.match(/^\/desk\/messages\/(\d+)\/unpublish$/))) {
    const t = await api.q('SELECT m.id,m.uid,u.handle FROM messages m JOIN users u ON u.id=m.uid WHERE m.id=? AND m.reply_public=1', Number(x[1])).first(); need(t, 404, 'not_found');
    await api.env.DB.batch([api.q('UPDATE messages SET reply_public=0 WHERE id=?', t.id), log(api, 'unpublish', t.handle, null, t.uid)]); return { ok: true };
  }
  if (m === 'DELETE' && (x = p.match(/^\/desk\/bans\/([\w-]{43})$/))) {
    const gone = await api.q("DELETE FROM bans WHERE key=? AND kind<>'account'", x[1]).run(); need(gone.meta.changes, 404, 'not_found');
    await log(api, 'sender_unban').run(); return { ok: true };
  }
  if (m === 'PATCH' && p === '/desk/settings') return { ...await saveSettings(api, await api.body(), kit), reactionCatalog: REACTION_CATALOG, builtinWords: BUILTIN, builtinNames: RESERVED };
  need(false, 404, 'not_found');
}
