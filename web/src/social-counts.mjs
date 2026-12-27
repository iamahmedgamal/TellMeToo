// Strictly validate the aggregate-only response. Unknown/missing is not zero.
export function parseSocialCounts(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='followers,following'||![value.followers,value.following].every(n=>Number.isSafeInteger(n)&&n>=0))return null;
 return {followers:value.followers,following:value.following};
}
