import { dayOf, dayText, kept, realOnly } from './insight.mjs';
// Whether people come back, how far newcomers get, and when the app is busy.
const DAY = 86400, WEEKS = 8;
const now = () => Math.floor(Date.now() / 1000);
const hourIn = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false });

export const usage = api => kept(api, 'usage', 900, async () => {
  const today = dayOf(), t = now(), month = t - 30 * DAY, joinedOn = '((u.created+7200)/86400)';
  const [size, came, steps, sent, replied, used, streaks, bank, daily] = (await api.env.DB.batch([
    api.q(`SELECT (?1-${joinedOn})/7 AS w,count(*) AS n FROM users u WHERE ${joinedOn}>?1-${WEEKS * 7} AND ${realOnly('u.email')} GROUP BY w`, today),
    api.q(`SELECT (?1-${joinedOn})/7 AS w,(a.day-${joinedOn})/7 AS k,count(DISTINCT a.uid) AS n FROM active a JOIN users u ON u.id=a.uid WHERE ${joinedOn}>?1-${WEEKS * 7} AND ${realOnly('u.email')} AND a.day>=${joinedOn} GROUP BY w,k`, today),
    api.q(`SELECT count(*) AS joined,coalesce(sum(got),0) AS got,coalesce(sum(answered),0) AS answered,coalesce(sum(shared),0) AS shared FROM (SELECT
      EXISTS(SELECT 1 FROM messages m WHERE m.uid=u.id AND m.sender<>'self') AS got,EXISTS(SELECT 1 FROM messages m WHERE m.uid=u.id AND m.replied IS NOT NULL) AS answered,
      EXISTS(SELECT 1 FROM messages m WHERE m.uid=u.id AND m.reply_public=1) AS shared FROM users u WHERE u.created>? AND ${realOnly('u.email')})`, month),
    api.q('SELECT created/3600 AS h,count(*) AS n FROM messages WHERE created>? GROUP BY h', month), api.q('SELECT replied/3600 AS h,count(*) AS n FROM messages WHERE replied>? GROUP BY h', month),
    api.q('SELECT count(*) AS replies,coalesce(sum(reply_public),0) AS published,coalesce(sum(pic IS NOT NULL),0) AS pictures,coalesce(sum(voice IS NOT NULL),0) AS voices,coalesce(sum(from_uid IS NOT NULL),0) AS named FROM messages WHERE replied>?', month),
    api.q('SELECT count(DISTINCT uid) AS n FROM streak_days WHERE day>=?', today - 1),
    api.q('SELECT count(*) AS n FROM user_questions WHERE state=1 AND at>?', month),
    // Per day of signing up, in the last 30 days: who opened the app the next day, and who still did a week or more later.
    api.q(`SELECT ${joinedOn} AS d,count(*) AS joined,sum(EXISTS(SELECT 1 FROM active a WHERE a.uid=u.id AND a.day=${joinedOn}+1)) AS d1,
      sum(EXISTS(SELECT 1 FROM active a WHERE a.uid=u.id AND a.day>=${joinedOn}+7)) AS d7 FROM users u WHERE ${joinedOn}>?1-30 AND ${joinedOn}<?1 AND ${realOnly('u.email')} GROUP BY d`, today),
  ])).map(x => x.results);
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, messages: 0, replies: 0 }));
  // Turned into Cairo hours here, because SQLite does not know Egypt's summer time.
  for (const [rows, field] of [[sent, 'messages'], [replied, 'replies']]) for (const r of rows) hours[Number(hourIn.format(new Date(r.h * 36e5))) % 24][field] += r.n;
  // Week 0 is the last seven days. A cohort lists only the weeks it has had time for.
  const cohorts = Array.from({ length: WEEKS }, (_, w) => ({ from: dayText(today - w * 7 - 6), joined: size.find(r => r.w === w)?.n || 0, weeks: Array.from({ length: w + 1 }, (_, k) => came.find(r => r.w === w && r.k === k)?.n || 0) })).reverse();
  // A day counts for a number only once it is over: day 1 needs a day, day 7 a week.
  const days = daily.map(r => ({ day: dayText(r.d), joined: r.joined, d1: r.d < today - 1 ? r.d1 : null, d7: r.d < today - 7 ? r.d7 : null }));
  return { days, cohorts, steps: steps[0], hours, month: { ...used[0], bank: bank[0].n }, streaks: streaks[0].n };
});
