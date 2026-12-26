/** Firebase ID tokens only. WebCrypto + fetch; no Admin SDK or service-account secret. */
const GOOGLE_JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const ALG = {name:'RSASSA-PKCS1-v1_5', hash:'SHA-256'} as const;
const KID = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_TOKEN = 16384;
type Failure = 'invalid-token' | 'keys-unavailable';
export class FirebaseAuthError extends Error {
  readonly code: Failure;
  constructor(code: Failure) { super(code); this.code=code; this.name = 'FirebaseAuthError'; }
}
export interface FirebaseIdentity {
  uid: string; authTime: number; issuedAt: number; expiresAt: number; provider: string | null;
}
export interface FirebaseVerifierOptions {
  projectId: string;
  /** Dependency injection only: never sourced from HTTP request or token header. */
  fetcher?: typeof fetch;
  now?: () => number;
}
function invalid(): never { throw new FirebaseAuthError('invalid-token'); }
function unavailable(): never { throw new FirebaseAuthError('keys-unavailable'); }
function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}
function bytes(s: string): Uint8Array<ArrayBuffer> {
  if (!s || !/^[A-Za-z0-9_-]+$/.test(s) || s.length % 4 === 1) invalid();
  try {
    const raw = atob(s.replace(/-/g,'+').replace(/_/g,'/'));
    if (btoa(raw).replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_') !== s) invalid();
    const out = new Uint8Array(raw.length);
    for (let i=0;i<raw.length;i++) out[i]=raw.charCodeAt(i);
    return out;
  } catch { return invalid(); }
}
function json(s: string): Record<string, unknown> {
  try { return object(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes(s)))); }
  catch { return invalid(); }
}
function seconds(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) invalid();
  return value;
}
export function extractBearer(headers: Headers): string {
  const header=headers.get('Authorization');
  const match = header?.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i);
  if (!match || match[1].length > MAX_TOKEN) invalid();
  return match[1];
}
/** Respect authoritative cache lifetime minus HTTP Age. Never use expired cache on error. */
function maxAge(response: Response): number {
  const cache=response.headers.get('Cache-Control') || '';
  if (/(^|,)\s*(?:no-cache|no-store)\s*(?:,|$)/i.test(cache)) return 0;
  const match=cache.match(/(?:^|,)\s*max-age\s*=\s*(\d+)\s*(?:,|$)/i);
  const age=response.headers.get('Age');
  const ageSec=age === null ? 0 : /^\d+$/.test(age) ? Number(age) : Infinity;
  return match ? Math.max(0, Math.min(86400, Number(match[1])-ageSec))*1000 : 0;
}
export function createFirebaseVerifier(opts: FirebaseVerifierOptions) {
  if (!/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(opts.projectId)) throw new Error('Invalid configured project ID');
  const issuer=`https://securetoken.google.com/${opts.projectId}`;
  const fetcher=opts.fetcher ?? fetch;
  const now=opts.now ?? Date.now;
  let cache: {keys:Map<string,CryptoKey>; expires:number} | undefined;
  let inFlight: Promise<NonNullable<typeof cache>> | undefined;
  let nextUnknownRefresh=0;
  let retryAfterFailure=0;
  async function refresh(): Promise<NonNullable<typeof cache>> {
    if (inFlight) return inFlight;
    if(now()<retryAfterFailure) unavailable();
    inFlight=(async()=>{
      try {
        const start=now();
        const response=await fetcher(GOOGLE_JWKS,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(5000)});
        if(!response.ok) unavailable();
        const raw=await response.text();
        if(raw.length>65536) unavailable();
        const doc=object(JSON.parse(raw));
        if(!Array.isArray(doc.keys) || doc.keys.length===0 || doc.keys.length>32) unavailable();
        const keys=new Map<string,CryptoKey>();
        for(const val of doc.keys){
          const k=object(val);
          if(typeof k.kid!=='string' || !KID.test(k.kid) || keys.has(k.kid) || k.kty!=='RSA' || (k.alg!==undefined&&k.alg!=='RS256') || (k.use!==undefined&&k.use!=='sig') || typeof k.n!=='string' || typeof k.e!=='string') unavailable();
          const modulus=bytes(k.n);
          if(modulus.length<256 || modulus[0]===0 || (modulus.length===256 && modulus[0]<128) || modulus.length>1024) unavailable();
          const imported=await crypto.subtle.importKey('jwk',{kty:'RSA',n:k.n,e:k.e,alg:'RS256',ext:true,key_ops:['verify']},ALG,false,['verify']);
          keys.set(k.kid,imported);
        }
        const fresh={keys, expires:start+maxAge(response)};
        cache=fresh;
        retryAfterFailure=0;
        return fresh;
      }catch{retryAfterFailure=now()+5000; return unavailable();}
    })();
    try {return await inFlight;} finally {inFlight=undefined;}
  }
  async function key(kid: string):Promise<CryptoKey> {
    let current=cache;
    if(!current || now()>=current.expires){
      current=await refresh();
      // A cache miss directly after fetching keys should not cause a second network call.
      nextUnknownRefresh=now()+30000;
      const k=current.keys.get(kid); if(!k) invalid(); return k;
    }
    const existing=current.keys.get(kid); if(existing) return existing;
    // Unknown kid may reflect legitimate rotation; throttle unknown-key traffic per isolate.
    // Concurrent misses join the in-flight refresh rather than start extra requests.
    if(!inFlight && now()<nextUnknownRefresh) invalid();
    nextUnknownRefresh=now()+30000;
    current=await refresh();
    const k=current.keys.get(kid); if(!k) invalid(); return k;
  }
  return async function verify(token:string): Promise<FirebaseIdentity> {
    if(typeof token!=='string' || token.length>MAX_TOKEN) invalid();
    const p=token.split('.'); if(p.length!==3) invalid();
    const h=json(p[0]), c=json(p[1]);
    if(h.alg!=='RS256'||typeof h.kid!=='string'||!KID.test(h.kid)|| (h.typ!==undefined&&h.typ!=='JWT') || ['crit','jku','jwk','x5u','x5c','b64'].some(x=>Object.hasOwn(h,x))) invalid();
    // Untrusted claims are checked before outbound key retrieval only to reject cheaply.
    if(c.iss!==issuer || c.aud!==opts.projectId || typeof c.sub!=='string' || c.sub.length===0 || c.sub.length>128 || /[\u0000-\u001f\u007f]/.test(c.sub) || (c.user_id!==undefined&&c.user_id!==c.sub)) invalid();
    const issuedAt=seconds(c.iat),expiresAt=seconds(c.exp),authTime=seconds(c.auth_time);
    const temporal=()=>{const t=Math.floor(now()/1000); if(issuedAt>t||authTime>t||authTime>issuedAt||expiresAt<=t||expiresAt<=issuedAt)invalid();};
    temporal();
    const signature=bytes(p[2]);
    const publicKey=await key(h.kid);
    const rsa=publicKey.algorithm as RsaHashedKeyAlgorithm;
    if(signature.length!==Math.ceil(rsa.modulusLength/8)) invalid();
    let verified=false;
    try{verified=await crypto.subtle.verify(ALG,publicKey,signature,new TextEncoder().encode(p[0]+'.'+p[1]));}catch{return invalid();}
    if(!verified)invalid(); temporal();
    const firebase=c.firebase===undefined?null:object(c.firebase);
    if(firebase?.tenant!==undefined) invalid(); // this verifier is for the explicitly configured non-tenant project only
    const provider=typeof firebase?.sign_in_provider==='string'?firebase.sign_in_provider:null;
    return Object.freeze({uid:c.sub,authTime,issuedAt,expiresAt,provider});
  };
}
