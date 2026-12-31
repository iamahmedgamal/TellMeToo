const enc = new TextEncoder(), dec = new TextDecoder();
export const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const randomToken = () => b64u(crypto.getRandomValues(new Uint8Array(32)));

const cache = new Map();
export function keyring(secret) {
  if (!cache.has(secret)) cache.set(secret, make(secret));
  return cache.get(secret);
}
async function make(secret) {
  const root = await crypto.subtle.importKey('raw', Uint8Array.from(secret.match(/../g), x => parseInt(x, 16)), 'HKDF', false, ['deriveKey']);
  const derive = (info, alg, uses) => crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode(info) }, root, alg, false, uses);
  const mac = await derive('tellmetoo hash', { name: 'HMAC', hash: 'SHA-256', length: 256 }, ['sign']);
  const aes = await derive('tellmetoo box', { name: 'AES-GCM', length: 256 }, ['encrypt', 'decrypt']);
  return {
    hash: async (purpose, value) => b64u(await crypto.subtle.sign('HMAC', mac, enc.encode(purpose + '\0' + value))),
    // `where` ties a box to its owner, so rows cannot be swapped between accounts.
    seal: async (text, where) => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(where) }, aes, enc.encode(text));
      const out = new Uint8Array(12 + body.byteLength); out.set(iv); out.set(new Uint8Array(body), 12); return out;
    },
    open: async (box, where) => {
      if (!box) return null;
      const all = new Uint8Array(box);
      return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12), additionalData: enc.encode(where) }, aes, all.slice(12)));
    },
  };
}
