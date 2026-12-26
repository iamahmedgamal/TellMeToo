// Why a primary button is still disabled, as a stable key the UI localizes.
// Guest verify order follows the form: age, rules, proof, connection.
// Hints fail closed on type-confused input: only boolean true counts as a
// confirmation, only a real string counts as proof/token/text, and a
// null/non-object argument is treated as "nothing filled in", never thrown.
const fields=input=>input&&typeof input==='object'&&!Array.isArray(input)?input:{};
const blank=value=>typeof value!=='string'||!value.trim();
export function guestVerifyHint(input={}){
 const {adult,rules,proof,online=true}=fields(input);
 if(adult!==true)return 'adult';
 if(rules!==true)return 'rules';
 if(blank(proof))return 'proof';
 if(online!==true)return 'offline';
 return null;
}
// Lab gate order follows the form: age confirmation, then fixture token.
export function gateHint(input={}){
 const {checked,needsToken,token}=fields(input);
 if(checked!==true)return 'adult';
 if(needsToken&&blank(token))return 'token';
 return null;
}
// Why the send button is still disabled, as a stable key the UI localizes.
// Order follows the compose flow: message first (as in guest compose),
// then identity, visibility, consent.
export function composeHint(input={}){
 const {text,kind,visibility,consent,anonymous,eventId}=fields(input);
 if(blank(text))return 'text';
 if(anonymous!==true&&anonymous!==false)return 'identity';
 if(eventId&&visibility!=='public')return 'eventPublic';
 if(kind!=='confession'&&visibility==='public'&&consent!==true)return 'consent';
 return null;
}
