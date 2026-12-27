import {BRAND_NAME,BRAND_PALETTE} from './brand.mjs';
import {PROMPT_PACKS} from './prompts.mjs';
// Local canvas composition. Exported PNG contains only the displayed prompt/approved Q&A.
// URLs are copied separately; this canvas intentionally never sends content or calls a service.
export const CARD_SIZES = {
  story: [1080,1920],
  portrait: [1080,1350],
  square: [1080,1080],
};
// Kept for compatibility; the UI now offers the labelled prompt packs.
export const INVITATION_IDEAS = {
  ar:PROMPT_PACKS[0].prompts.ar.slice(0,3),
  en:PROMPT_PACKS[0].prompts.en.slice(0,3),
};
// Share through the OS sheet when available (PNG file first, link-only
// second). Returns 'shared', 'cancelled' (the person backed out — never
// punish that with a surprise download), or 'fallback' so the caller can
// download the PNG and leave the link to copy.
export async function shareCard(nav,{file=null,link='',title='TellMeToo',text=''}={}){
  if(!nav||typeof nav.share!=='function')return 'fallback';
  try{
    if(file&&typeof nav.canShare==='function'&&nav.canShare({files:[file]})){
      await nav.share({files:[file],title,text:text||link});
    }else if(link){
      await nav.share({title,text,url:link});
    }else return 'fallback';
    return 'shared';
  }catch(e){
    return e&&e.name==='AbortError'?'cancelled':'fallback';
  }
}
export function canExportAnswer(q) {
  return q?.kind === 'question' && q.visibility === 'public' && q.consentToPublic === true &&
    q.status === 'published' && q.moderation === 'approved' && typeof q.text === 'string' &&
    typeof q.answer === 'string' && q.text.trim().length > 0 && q.answer.trim().length > 0;
}
export const isPublicPermitted = q => q?.kind === 'question' && q.visibility === 'public' && q.consentToPublic === true;
export function splitInbox(items) {
  return {private:items.filter(q=>!isPublicPermitted(q)),public:items.filter(isPublicPermitted)};
}
export function creatorState(q,event) {
  if (q?.eventState) return q.eventState;
  if (event?.selected === q?.id || event?.selectedId === q?.id) return 'published';
  return q?.creatorApproved ? 'approved' : 'pending';
}
export function fitLines(ctx,input,maxWidth){
  const seg=typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined,{granularity:'grapheme'}) : null;
  const out=[];
  for(const paragraph of String(input).replace(/\r\n/g,'\n').split('\n')){
    const words=paragraph.trim().split(/\s+/).filter(Boolean);
    let line='';
    for(const word of words){
      if(ctx.measureText(line?line+' '+word:word).width<=maxWidth){line=line?line+' '+word:word;continue;}
      if(line){out.push(line);line='';}
      if(ctx.measureText(word).width<=maxWidth){line=word;continue;}
      for(const part of seg?Array.from(seg.segment(word),s=>s.segment):Array.from(word)){
        if(line&&ctx.measureText(line+part).width>maxWidth){out.push(line);line='';}
        line+=part;
      }
    }
    out.push(line);
  }
  return out;
}
const font=(ctx,size,weight=600)=>ctx.font=weight+' '+size+'px Arial, sans-serif';
function directionFor(text){
  // First strong letter; do not force RTL on a Latin handle or vice versa.
  for(const ch of String(text)){
    if(/\p{Script=Arabic}|\p{Script=Hebrew}/u.test(ch))return 'rtl';
    if(/\p{L}/u.test(ch))return 'ltr';
  }
  return 'ltr';
}
function textLines(ctx,lines,x,y,size,color,weight=600){
  font(ctx,size,weight);ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='middle';
  for(const line of lines){ctx.direction=directionFor(line);ctx.fillText(line,x,y);y+=Math.ceil(size*1.38);}
  return y;
}
export function renderCard(canvas,{type,format='story',lang,brand,handle,prompt,question,answer,allowAnonymous=true,brandAsset=null}){
  if(!Object.hasOwn(CARD_SIZES,format))throw Error('invalid_format');
  if(type!=='invitation'&&type!=='answer')throw Error('invalid_type');
  const [w,h]=CARD_SIZES[format];canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');
  const ar=lang==='ar',t=(a,b)=>ar?a:b;
  const paper=BRAND_PALETTE.warm,ink=BRAND_PALETTE.ink,muted='#4B5263',accent=BRAND_PALETTE.cobalt;
  ctx.fillStyle=paper;ctx.fillRect(0,0,w,h);
  ctx.fillStyle=accent;ctx.fillRect(0,0,w,22);
  const y0=format==='story'?246:format==='square'?168:140;
  const bottom=format==='story'?h-310:h-142;
  if(brandAsset){const width=380,height=width*brandAsset.naturalHeight/brandAsset.naturalWidth;ctx.drawImage(brandAsset,w/2-width/2,y0-118,width,height);}
  else{textLines(ctx,[BRAND_NAME],w/2,y0,44,ink,700);}
  textLines(ctx,[String(handle||'')],w/2,y0+62,34,muted,600);
  ctx.fillStyle=accent;ctx.fillRect(440,y0+106,200,3);
  const start=y0+180;
  let groups=type==='invitation'
    ?[{label:t('سؤال ليك','A question for you'),text:prompt,color:ink,weight:700}]
    :[{label:t('السؤال','QUESTION'),text:question,color:muted,weight:600},{label:t('الرد','ANSWER'),text:answer,color:ink,weight:700}];
  const maxWidth=880;
  const contentBottom=type==='invitation'?bottom-185:bottom-60;
  let selected=null;
  // Size the actual drawn text; never silently ellipsize a published answer.
  for(let size=type==='invitation'?78:58;size>=24;size-=2){
    let total=0;
    const fitted=groups.map(g=>{font(ctx,size,g.weight);const lines=fitLines(ctx,g.text,maxWidth);total+=44+lines.length*Math.ceil(size*1.38)+35;return {...g,lines};});
    if(total<=contentBottom-start){selected={fitted,size,total};break;}
  }
  if(!selected)throw Error('Text cannot fit this format. Try Story or use a shorter invitation.');
  let y=start+Math.round(Math.max(0,contentBottom-start-selected.total)*0.44);
  for(const g of selected.fitted){
    y=textLines(ctx,[g.label],w/2,y,28,accent,700)+12;
    y=textLines(ctx,g.lines,w/2,y,selected.size,g.color,g.weight)+35;
  }
  if(type==='invitation'){
    textLines(ctx,[allowAnonymous?t('اسمك مش هيظهر لي لو اخترت مجهول','Choose anonymous to hide your name from me.'):t('الحساب ده بيستقبل رسائل بالاسم فقط','This account accepts named messages only.')],w/2,bottom-127,26,muted,600);
    // The Story sticker area is intentionally empty. The user adds a real link sticker in their app.
    if(format==='story'){ctx.strokeStyle='#7F899D';ctx.lineWidth=2;ctx.setLineDash([10,10]);ctx.strokeRect(235,bottom-80,610,132);ctx.setLineDash([]);textLines(ctx,[t('مساحة لملصق الرابط','SPACE FOR LINK STICKER')],w/2,bottom-13,25,muted,600);}
  }
  textLines(ctx,[t('الرابط بيتبعت لوحده','Link shared separately')],w/2,h-107,25,muted,500);
  return canvas;
}
