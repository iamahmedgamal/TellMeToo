import { knock, knockPhones, validEndpoint, validPhone } from './push.mjs';
// "Tell me when they reply", for whoever sent: a browser's push address, or the app's phone address. See migrations/0023.
// Either way it is tied to the message, never to an account, so asking does not say who sent it.
const DAY = 86400, now = () => Math.floor(Date.now() / 1000);
const address = (b, need) => {
  if (b.fcm !== undefined) { need(validPhone(b.fcm), 400, 'bad_value'); return 'fcm:' + b.fcm; }
  need(validEndpoint(b.endpoint), 400, 'bad_value'); return b.endpoint;
};

export async function ask(api, raw, b, { need }) {
  const to = address(b, need);
  await api.limit('watch', api.net(), 60, 3600);
  const receipt = await api.keys.hash('receipt', raw);
  const m = await api.q('SELECT replied FROM messages WHERE receipt=?1 UNION ALL SELECT NULL FROM held WHERE receipt=?1', receipt).first();
  need(m, 404, 'no_message');
  if (m.replied) return { ok: true }; // already answered: the page they are on shows it
  await api.q('INSERT INTO reply_watch(receipt,ehash,endpoint,link,created) VALUES(?,?,?,?,?) ON CONFLICT(receipt) DO UPDATE SET ehash=excluded.ehash,endpoint=excluded.endpoint',
    receipt, await api.keys.hash('watcher', to), await api.keys.seal(to, 'watch:' + receipt), await api.keys.seal(raw, 'watchlink:' + receipt), now()).run();
  return { ok: true };
}
// Called after an owner replies. One knock, with nothing in it.
export async function answered(api, messageId, origin) {
  const w = await api.q('UPDATE reply_watch SET answered=? WHERE answered IS NULL AND receipt=(SELECT receipt FROM messages WHERE id=?) RETURNING receipt,endpoint', now(), messageId).first();
  if (!w) return;
  const endpoint = await api.keys.open(w.endpoint, 'watch:' + w.receipt);
  api.ctx?.waitUntil?.((endpoint.startsWith('fcm:') ? knockPhones(api.env, [endpoint], api.pushFetcher) : knock(api.env, [endpoint], origin, api.pushFetcher, 'reply')).catch(e => console.error('push error', e?.name)));
}
// The woken browser asks what it was woken for, and is told once. Only that browser knows its own address.
export async function news(api, b, { need }) {
  const to = address(b, need);
  await api.limit('watch-news', api.net(), 300, 3600);
  const { results } = await api.q('DELETE FROM reply_watch WHERE ehash=? AND answered IS NOT NULL RETURNING receipt,link', await api.keys.hash('watcher', to)).all();
  return { items: await Promise.all(results.map(async w => ({ path: '/r/' + await api.keys.open(w.link, 'watchlink:' + w.receipt) }))) };
}
export const cleanup = (run, t) => [run('DELETE FROM reply_watch WHERE created<?', t - 30 * DAY)];
