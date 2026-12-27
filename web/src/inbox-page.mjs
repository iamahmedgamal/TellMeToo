// Server owns cursor scope and privacy filtering; never guess identity or scan
// hidden rows. Client validates a bounded page and appends only unique IDs.
const cursorOK=x=>x===null||typeof x==='string'&&x.length>0&&x.length<=4096&&!/\s/.test(x);
export function parseInboxPage(value,{http=true}={}){
 if(!value||!Array.isArray(value.items)||value.items.length>(http?20:200)||!cursorOK(value.nextCursor)||(!value.items.length&&value.nextCursor!==null))throw Error('invalid_inbox_page');
 const ids=new Set();
 const items=value.items.map(q=>{
  if(!q||typeof q.id!=='string'||!q.id||q.id.length>128||ids.has(q.id)||typeof q.anonymous!=='boolean')throw Error('invalid_inbox_item');
  ids.add(q.id);
  // Defensive: anonymity is an explicit server fact. Never render a sender
  // for an anonymous question even if a malformed response carries one.
  return q.anonymous?{...q,sender:null}:q;
 });
 return {items,nextCursor:value.nextCursor};
}
export function appendInboxPage(existing,previousCursor,response){
 const page=parseInboxPage(response),ids=new Set(existing.map(q=>q.id));
 if(!previousCursor||page.nextCursor===previousCursor||page.items.some(q=>ids.has(q.id)))throw Error('invalid_inbox_cursor');
 return {items:[...existing,...page.items],nextCursor:page.nextCursor};
}
export const inboxPath=cursor=>'/v1/inbox?limit=20'+(cursor?'&cursor='+encodeURIComponent(cursor):'');
