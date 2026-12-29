// Minimal sender-owned DTO. No other-account metadata or receipt inference.
const fields=['anonymous','createdAt','id','kind','status','text','visibility'];
function date(v){
 if(Number.isSafeInteger(v)&&v>0&&Number.isFinite(new Date(v*1000).getTime()))return new Date(v*1000).toISOString();
 if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v)&&Number.isFinite(Date.parse(v)))return new Date(v).toISOString();
 throw Error('invalid_sent_date');
}
export function parseSentHistory(value){
 if(!value||Object.keys(value).sort().join(',')!=='items,nextCursor'||!Array.isArray(value.items)||value.items.length>20||!(value.nextCursor===null||typeof value.nextCursor==='string'&&value.nextCursor.length>0&&value.nextCursor.length<=4096&&!/\s/.test(value.nextCursor))||(!value.items.length&&value.nextCursor!==null))throw Error('invalid_sent_history');
 const seen=new Set();
 const items=value.items.map(v=>{
  if(!v||Object.keys(v).sort().join(',')!==fields.join(',')||typeof v.id!=='string'||!v.id||v.id.length>128||seen.has(v.id)||!['question','confession'].includes(v.kind)||!['private','public'].includes(v.visibility)||v.kind==='confession'&&v.visibility!=='private'||typeof v.anonymous!=='boolean'||v.status!=='submitted'||typeof v.text!=='string'||!v.text.trim()||[...v.text].length>500)throw Error('invalid_sent_item');
  seen.add(v.id);return {id:v.id,kind:v.kind,visibility:v.visibility,anonymous:v.anonymous,createdAt:date(v.createdAt),text:v.text,status:'submitted'};
 });
 return {items,nextCursor:value.nextCursor};
}
export function appendSentHistory(existing,cursor,value){
 const page=parseSentHistory(value),seen=new Set(existing.map(x=>x.id));
 if(!cursor||page.nextCursor===cursor||page.items.some(x=>seen.has(x.id)))throw Error('invalid_sent_cursor');
 return {items:[...existing,...page.items],nextCursor:page.nextCursor};
}
export const sentHistoryPath=cursor=>'/v1/me/sent?limit=20'+(cursor?'&cursor='+encodeURIComponent(cursor):'');
