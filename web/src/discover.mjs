export function normalizePrefix(raw){
 if(typeof raw!=='string')throw Error('invalid_prefix');
 if(raw.trim()==='@')throw Error('invalid_prefix');
 const value=raw.trim().replace(/^@/,'').toLowerCase();
 if(value!==''&&!/^[a-z0-9_]{2,24}$/.test(value))throw Error('invalid_prefix');
 return value;
}
export function discoverPath(prefix='',cursor=null,limit=20){
 prefix=normalizePrefix(prefix);
 if(!Number.isInteger(limit)||limit<1||limit>20||cursor!==null&&typeof cursor!=='string')throw Error('invalid_page');
 const q=new URLSearchParams({limit:String(limit),prefix});
 if(cursor)q.set('cursor',cursor);
 return '/v1/discover?'+q.toString();
}
export function discoverPage(data,priorCursor=null){
 if(!data||!Array.isArray(data.items)||data.items.length>20||data.nextCursor!==null&&typeof data.nextCursor!=='string'||data.nextCursor!==null&&data.nextCursor===priorCursor)throw Error('invalid_page');
 const items=data.items.map(p=>{
  if(!p||typeof p.username!=='string'||typeof p.displayName!=='string'||typeof p.bio!=='string')throw Error('invalid_profile');
  // Explicit public projection: no persistent internal account ID, email, phone or token.
  return {username:p.username,displayName:p.displayName,bio:p.bio,avatar:typeof p.avatar==='string'?p.avatar:null};
 });
 return {items,nextCursor:data.nextCursor};
}
