import { settings } from './desk.mjs';
import { RESERVED } from './reserved.mjs';
// The name in a page's address. ROUTES are addresses of the app itself, so nobody can have them, whatever staff want.
export const ROUTES = new Set(['api', 'assets', 'r', 'privacy', 'terms', 'delete-account', 'child-safety', 'settings', 'login', 'logout', 'signup', 'support', 'about', 'inbox', 'following', 'feed', 'activity', 'a', 'home', 'explore',
  'search', 'profile', 'messages', 'likes', 'me', 'follow', 'fonts', 'img', 'www', 'null', 'undefined', 'polls', 'notices', 'admin']);
// Names that would let someone pass for the app or its team. An owner can still give one.
const KEPT = ['official', 'staff', 'moderator', 'moderators', 'mod', 'mods', 'admins', 'administrator', 'security', 'app', 'help', 'helpdesk', 'team', 'root', 'system', 'owner', 'founder', 'ceo', 'press', 'news',
  'abuse', 'billing', 'payment', 'payments', 'contact', 'info', 'verified', 'verify', 'service', 'customer_service', 'tellme', 'tellmemore', 'tell_me_too_app', 'google', 'android', 'anonymous', 'everyone', 'plus', 'premium'];
// Read the way an eye reads it: adm1n, a_d_m_i_n and admin are one name.
const plain = h => h.replace(/[_.]/g, '').replace(/0/g, 'o').replace(/[1il]/g, 'l').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't');
const kept = new Set([...KEPT, ...ROUTES, ...RESERVED].map(plain)), OURS = plain('tellmetoo'), ROLES = new Set(['admin', 'support', 'official', 'staff', 'moderator'].map(plain));

export async function taken(api, h) {
  const p = plain(h);
  // As a word of its own too: support_team, ali_admin.
  return p.includes(OURS) || kept.has(p) || h.split(/[_.]/).some(w => ROLES.has(plain(w))) || (await settings(api.env)).reservedNames.some(name => plain(name) === p);
}
// What someone may choose for themselves. Names from before these rules keep working. Reserved names pass here and answer as taken: every caller asks taken() next.
export async function handles(api, v, need) {
  const h = String(v ?? '').toLowerCase(), { handleMin, handleMax } = await settings(api.env);
  need(/^[a-z0-9_]+$/.test(h) && /[a-z]/.test(h) && h.length >= handleMin && h.length <= handleMax, 400, 'bad_handle'); return h;
}
// What staff may give: shorter ones, and dots.
export function byStaff(v, need) {
  const h = String(v ?? '').toLowerCase(); need(/^[a-z0-9_](?:[a-z0-9_.]{0,22}[a-z0-9_])$/.test(h) && !/\.{2}/.test(h) && !ROUTES.has(h), 400, 'bad_handle'); return h;
}
