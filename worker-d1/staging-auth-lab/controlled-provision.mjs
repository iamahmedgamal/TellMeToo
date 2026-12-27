// Only a local synthetic fixture adapter; never import from src/index.mjs.
import { createHmac, randomUUID } from 'node:crypto';
const PROJECT='tellmetoo-controlled-test';
const UID=/^synthetic-qa-[a-z0-9-]{3,48}$/;
const NAME=/^qa_[a-z0-9_]{3,20}$/;
const fail=code=>{throw Object.assign(new Error(code),{code})};
const require=(condition,code)=>{if(!condition)fail(code)};
const digest=(secret,v)=>{
  const mac=createHmac('sha256',Buffer.from(secret,'hex')).update('qna-d1-digest-v1').digest();
  return createHmac('sha256',mac).update(JSON.stringify(v)).digest('hex');
};
/** Only trusted harness code can create this adapter. Approvals are immutable
 * synthetic QA records, never JWT claims, client JSON or actual age proof. */
export function createControlledProvisioner({db,secret,mode,projectId,verifyToken,approvals,now=()=>Date.now()}){
  require(mode==='explicit-local-test'&&projectId===PROJECT,'local_only');
  require(db&&typeof db.batch==='function'&&typeof verifyToken==='function'&&/^[a-f0-9]{64}$/.test(secret),'invalid_config');
  const byUid=new Map();
  require(Array.isArray(approvals)&&approvals.length<=20,'invalid_approval');
  for(const rec of approvals){
    require(rec&&Object.keys(rec).sort().join(',')==='adultFixture,termsFixture,uid,username'
      &&UID.test(rec.uid)&&NAME.test(rec.username)&&rec.adultFixture===true&&rec.termsFixture===true
      &&!byUid.has(rec.uid),'invalid_approval');
    byUid.set(rec.uid,Object.freeze({...rec}));
  }
  const s=(sql,...values)=>db.prepare(sql).bind(...values);
  const first=(sql,...values)=>s(sql,...values).first();
  return async function provision(token){
    // The verifier must be the exact pinned RS256 verifier, injected only
    // with generated local JWK. No auth token/claims/email ever persisted by adapter.
    let identity;try{identity=await verifyToken(token)}catch{fail('identity_invalid')}
    const sec=Math.floor(now()/1000);
    require(identity&&UID.test(identity.uid)&&identity.provider==='google.com'
      &&Number.isSafeInteger(identity.authTime)&&identity.authTime<=sec+30&&sec-identity.authTime<=300,'identity_invalid');
    const approval=byUid.get(identity.uid);require(approval,'approval_required');
    const uname=approval.username;
    const history=digest(secret,['username',uname]);
    for(let i=0;i<4;i++){
      const mapped=await first('SELECT a.id,a.role,a.active,a.adult_verified,a.terms_accepted,p.username,fi.tokens_valid_after_ms FROM firebase_identities fi JOIN accounts a ON a.id=fi.uid LEFT JOIN profiles p ON p.uid=a.id WHERE fi.firebase_uid=?',identity.uid);
      if(mapped){
        require(mapped.role==='user'&&mapped.active===1&&mapped.adult_verified===1&&mapped.terms_accepted===1
          &&mapped.username===uname&&identity.authTime*1000>=mapped.tokens_valid_after_ms
          &&!await first('SELECT 1 FROM blocked_principals WHERE principal=?','u:'+mapped.id),'mapping_ineligible');
        return Object.freeze({status:'existing',accountId:mapped.id});
      }
      // History tombstones prevent the same immutable approved handle from
      // being re-provisioned after deletion. This is NOT a production retention
      // policy nor a general provider-level suspension tombstone.
      if(await first('SELECT 1 FROM username_history WHERE username=?',history)
        ||await first('SELECT 1 FROM profiles WHERE username=?',uname)
        ||await first('SELECT 1 FROM profile_drafts WHERE username=?',uname))fail('username_unavailable');
      const count=await first('SELECT count(*) AS n FROM accounts');require(count.n<300,'capacity');
      const rev=await first('SELECT rev FROM revision WHERE id=1');
      require(rev&&Number.isSafeInteger(rev.rev),'schema_unavailable');
      const id=randomUUID();
      try{
        await db.batch([
          s('UPDATE revision SET rev=CASE WHEN rev=? THEN rev+1 ELSE -1 END WHERE id=1',rev.rev),
          // Check again IN the atomic batch so account creation cannot bypass
          // caps/profile draft reservation or overwrite a concurrent writer.
          s("INSERT INTO accounts(id,role,adult_verified,terms_accepted,active) SELECT ?,'user',1,1,1 WHERE (SELECT count(*) FROM accounts)<300 AND NOT EXISTS(SELECT 1 FROM profile_drafts WHERE username=?)",id,uname),
          s("INSERT INTO profiles(uid,username,display_name,avatar,allow_anonymous,allow_guest,accept_questions) VALUES(?,?,?,'initials',1,0,1)",id,uname,'Synthetic QA '+uname),
          s('INSERT INTO username_history(username,uid) VALUES(?,?)',history,id),
          s('INSERT INTO firebase_identities(firebase_uid,uid,tokens_valid_after_ms,created,updated) VALUES(?,?,0,?,?)',identity.uid,id,sec,sec)
        ]);
        return Object.freeze({status:'created',accountId:id});
      }catch{
        // Batch atomicity prevents orphan rows; retry only boundedly to
        // observe stable same-UID or competing username outcomes.
        if(i===3)fail('provision_conflict');
      }
    }
    fail('provision_conflict');
  }
}
