// Why the send button is still disabled, as a stable key the UI localizes.
// Order follows the compose flow: identity, message, visibility, consent.
export function composeHint({text,kind,visibility,consent,anonymous,eventId}={}){
 if(anonymous===null||anonymous===undefined)return 'identity';
 if(!String(text??'').trim())return 'text';
 if(eventId&&visibility!=='public')return 'eventPublic';
 if(kind!=='confession'&&visibility==='public'&&consent!==true)return 'consent';
 return null;
}
