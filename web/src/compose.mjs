// Why a primary button is still disabled, as a stable key the UI localizes.
// Guest verify order follows the form: age, rules, proof, connection.
export function guestVerifyHint({adult,rules,proof,online=true}={}){
 if(!adult)return 'adult';
 if(!rules)return 'rules';
 if(!String(proof??'').trim())return 'proof';
 if(!online)return 'offline';
 return null;
}
// Lab gate order follows the form: age confirmation, then fixture token.
export function gateHint({checked,needsToken,token}={}){
 if(!checked)return 'adult';
 if(needsToken&&!String(token??'').trim())return 'token';
 return null;
}
// Why the send button is still disabled, as a stable key the UI localizes.
// Order follows the compose flow: identity, message, visibility, consent.
export function composeHint({text,kind,visibility,consent,anonymous,eventId}={}){
 if(anonymous===null||anonymous===undefined)return 'identity';
 if(!String(text??'').trim())return 'text';
 if(eventId&&visibility!=='public')return 'eventPublic';
 if(kind!=='confession'&&visibility==='public'&&consent!==true)return 'consent';
 return null;
}
