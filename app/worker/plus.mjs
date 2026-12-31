// TellMeToo Plus, bought inside the Android app through Google Play. The app only hands over Play's purchase token;
// this server asks Google what it is worth. PLAY_KEY is a service account JSON with access to the Play Console,
// set as a Cloudflare secret by the owner; until it exists nothing can be claimed.
import { serviceToken } from './push.mjs';

export const PRODUCT = 'plus_monthly';
const APP = 'com.tellmetoo.app';
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${APP}/purchases`;
// A cancelled subscription is still paid for until it runs out.
const PAID = ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED'];

export async function claim(api, u, b, { need, now }) {
  const token = b.token;
  need(typeof token === 'string' && /^[\w.\-]{20,1000}$/.test(token), 400, 'bad_value');
  need(api.env.PLAY_KEY, 503, 'not_ready');
  await api.limit('plus', u.id, 20, 3600);
  const key = await api.keys.hash('play', token);
  const owner = await api.q('SELECT uid FROM plus_purchases WHERE token=?', key).first('uid');
  need(!owner || owner === u.id, 409, 'purchase_used');
  let auth, res;
  try {
    auth = 'Bearer ' + (await serviceToken(api.env.PLAY_KEY, 'androidpublisher', api.pushFetcher)).token;
    res = await api.pushFetcher(`${API}/subscriptionsv2/tokens/${token}`, { headers: { authorization: auth } });
  } catch { need(false, 503, 'try_later'); }
  need(res.status !== 400 && res.status !== 404 && res.status !== 410, 400, 'bad_purchase');
  need(res.ok, 503, 'try_later');
  const bought = await res.json();
  const until = Math.max(0, ...(bought.lineItems || []).filter(l => l.productId === PRODUCT).map(l => Math.floor(Date.parse(l.expiryTime) / 1000) || 0));
  need(PAID.includes(bought.subscriptionState) && until > now(), 400, 'bad_purchase');
  await api.env.DB.batch([
    api.q('INSERT INTO plus_purchases(token,uid,expires,created) VALUES(?,?,?,?) ON CONFLICT(token) DO UPDATE SET expires=excluded.expires', key, u.id, until, now()),
    // Plus given by staff for longer stays.
    api.q('UPDATE users SET plus_until=max(coalesce(plus_until,0),?) WHERE id=? AND EXISTS(SELECT 1 FROM plus_purchases WHERE token=? AND uid=?)', until, u.id, key, u.id),
  ]);
  // Google refunds a purchase nobody confirms within three days.
  if (bought.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING')
    await api.pushFetcher(`${API}/subscriptions/${PRODUCT}/tokens/${token}:acknowledge`, { method: 'POST', headers: { authorization: auth, 'content-type': 'application/json' }, body: '{}' }).catch(() => {});
  return { plusUntil: until };
}

export const forget = (api, uid) => [api.q('DELETE FROM plus_purchases WHERE uid=?', uid)];
