package lab.qnasocial.core;
import static lab.qnasocial.core.LabStore.*;
import java.time.*;
import java.lang.reflect.*;
import java.util.*;
public final class ContractChecks {
    static int checks=0;
    static void ok(boolean b,String label){if(!b)throw new AssertionError(label);checks++;System.out.println("PASS "+label);}
    static void deny(Runnable r,String label){try{r.run();throw new AssertionError("allowed "+label);}catch(IllegalArgumentException expected){ok(true,label);}}
    static LabStore ready(){LabStore s=new LabStore(Clock.fixed(Instant.parse("2026-12-26T11:00:00Z"),ZoneOffset.UTC));for(String u:Arrays.asList(RECEIVER,VISITOR,MODERATOR))s.confirmAdult(u,true);return s;}
    static String q(LabStore s,String key){return s.submit(VISITOR,RECEIVER,"Synthetic question?",Kind.QUESTION,Visibility.PUBLIC,true,true,null,key);}
    public static void main(String[] args){
        ok(ProductNavigation.tabsFor(RECEIVER).equals(ProductNavigation.tabsFor(VISITOR)),"stable member navigation order");
        ok(ProductNavigation.initialTab(RECEIVER)==ProductNavigation.Tab.INBOX&&ProductNavigation.initialTab(VISITOR)==ProductNavigation.Tab.FEED,"role-specific initial tab unchanged");
        ok(ProductNavigation.tabsFor(MODERATOR).equals(List.of(ProductNavigation.Tab.INBOX,ProductNavigation.Tab.PROFILE)),"moderator navigation remains scoped");
        ok(ProductNavigation.tabsFor("unknown").isEmpty(),"unknown role has no navigation");
        ok(ProductNavigation.settingsVisible(ProductNavigation.Tab.PROFILE,true)&&!ProductNavigation.settingsVisible(ProductNavigation.Tab.INBOX,true)&&!ProductNavigation.settingsVisible(ProductNavigation.Tab.PROFILE,false),"settings belongs only to profile");
        String kp="AIza"+"A".repeat(35),ap="1:123456789:android:abcd1234abcd1234",wp="12345-fixture.apps.googleusercontent.com",sp="tellmetoo-staging",op="https://tellmetoo-staging.fixture-account.workers.dev";
        ok(StageConfig.parse(true,sp,kp,ap,wp,op)!=null,"exact named staging config");
        ok(StageConfig.parse(false,sp,kp,ap,wp,op)==null&&StageConfig.parse(true,sp,"",ap,wp,op)==null,"stage config disabled or absent");
        ok(StageConfig.parse(true,"production",kp,ap,wp,op)==null&&StageConfig.parse(true,sp,kp,ap,wp,"https://evil.test")==null,"production or foreign origin rejected");
        ok(StageConfig.parse(true,sp,kp,ap,wp,op+"/v1")==null&&StageConfig.parse(true,sp,kp,ap,wp,"http://tellmetoo-staging.fixture-account.workers.dev")==null,"redirectable paths/cleartext invalid");
        StageSessionGuard guard=new StageSessionGuard("synthetic-1");
        ok(guard.accepts("synthetic-1")&&!guard.accepts("synthetic-2")&&!guard.accepts(null),"bound identity only");
        guard.close();ok(!guard.accepts("synthetic-1"),"closed session never resumes");
        // Recovery classification runs on the same pure core used by native staging UI.
        var credential=StageAuthRecovery.Phase.CREDENTIAL;
        var firebase=StageAuthRecovery.Phase.FIREBASE;
        var admission=StageAuthRecovery.Phase.ADMISSION;
        ok(StageAuthRecovery.classify(credential,StageAuthRecovery.Signal.PROVIDER_CANCELLED,0,null).code().equals("provider_cancelled"),"credential cancellation is not provider failure");
        ok(StageAuthRecovery.classify(credential,StageAuthRecovery.Signal.NO_CREDENTIAL,0,null).code().equals("provider_no_account"),"no account actionable recovery");
        ok(StageAuthRecovery.classify(firebase,StageAuthRecovery.Signal.NETWORK,0,null).code().equals("provider_network_unavailable"),"provider offline failure");
        ok(StageAuthRecovery.classify(firebase,StageAuthRecovery.Signal.TIMEOUT,0,null).code().equals("provider_network_unavailable"),"provider timeout failure");
        ok(StageAuthRecovery.classify(admission,StageAuthRecovery.Signal.NETWORK,0,null).code().equals("staging_unavailable"),"backend offline not mislabelled provider failure");
        ok(StageAuthRecovery.classify(admission,StageAuthRecovery.Signal.TIMEOUT,0,null).code().equals("staging_unavailable"),"backend timeout not mislabelled provider failure");
        ok(StageAuthRecovery.classify(admission,StageAuthRecovery.Signal.API,503,"identity_keys_unavailable").code().equals("staging_unavailable"),"unavailable identity verifier explicitly staging outage");
        ok(StageAuthRecovery.classify(admission,StageAuthRecovery.Signal.API,403,"adult_and_rules_required").code().equals("approval_required"),"server eligibility remains denied");
        ok(StageAuthRecovery.classify(admission,StageAuthRecovery.Signal.API,401,"no_session").code().equals("no_session"),"lost identity remains denied");
        ok(StageAuthRecovery.classify(admission,StageAuthRecovery.Signal.PROTOCOL,0,null).code().equals("staging_response_invalid"),"malformed backend response fails closed");
        ok(StageAuthRecovery.classify(admission,StageAuthRecovery.Signal.API,400,"arbitrary_external_text").code().equals("staging_response_invalid"),"untrusted backend text not exposed");
        ok(StageAuthRecovery.classify(admission,StageAuthRecovery.Signal.API,429,"rate_limited").code().equals("staging_rate_limited"),"admission rate limit asks user to wait");
        ok(StageAuthRecovery.classify(firebase,StageAuthRecovery.Signal.OTHER,0,null).code().equals("provider_sign_in_failed"),"unknown provider exception stays safe");
        for(String code:List.of("provider_cancelled","provider_no_account","provider_network_unavailable","provider_sign_in_failed","approval_required","staging_unavailable","staging_rate_limited","staging_response_invalid","no_session","reauthentication_cancelled","reauthentication_failed","provider_clear_failed")){
            String ar=StageAuthRecovery.message(code,true),en=StageAuthRecovery.message(code,false);
            ok(ar!=null&&!ar.isBlank()&&en!=null&&!en.isBlank()&&ar.matches(".*[\\p{IsArabic}].*"),"localized recovery "+code);
        }
        ok(StageAuthRecovery.message("untrusted_input",true)==null,"unknown recovery message not invented");
        ok(StageAuthRecovery.message("staging_unavailable",false).contains("no app session")&&StageAuthRecovery.message("approval_required",false).contains("not age or terms"),"provider success never implies admission");
        LabStore locked=new LabStore(Clock.systemUTC());
        deny(()->locked.inbox(RECEIVER),"age gate inbox");
        deny(()->q(locked,"age"),"age gate submission");
        LabStore s=ready();
        ok(s.inbox(RECEIVER).isEmpty()&&s.publicProfile(RECEIVER).isEmpty(),"no fake messages seeded");
        String privateId=s.submit(VISITOR,RECEIVER,"Synthetic private note",Kind.CONFESSION,Visibility.PRIVATE,true,false,null,"p");
        ok(s.inbox(RECEIVER).size()==1&&s.inbox(RECEIVER).get(0).displaySender==null,"anonymous receiver view");
        ok(s.inbox(VISITOR).isEmpty(),"other inbox separated");
        deny(()->s.requestPublish(RECEIVER,privateId,"No",true),"private confession cannot publish");
        deny(()->s.submit(VISITOR,RECEIVER,"x",Kind.CONFESSION,Visibility.PUBLIC,true,true,null,"bad"),"confession immutable private");
        deny(()->s.submit(VISITOR,RECEIVER,"x",Kind.QUESTION,Visibility.PRIVATE,true,true,null,"bad2"),"private consent forbidden");
        deny(()->s.submit(VISITOR,RECEIVER,"x",Kind.QUESTION,Visibility.PUBLIC,true,false,null,"bad3"),"public requires consent");
        String question=q(s,"q");
        ok(question.equals(q(s,"q"))&&s.inbox(RECEIVER).size()==2,"idempotent same request");
        deny(()->s.submit(VISITOR,RECEIVER,"different",Kind.QUESTION,Visibility.PUBLIC,true,true,null,"q"),"idempotency changed payload");
        deny(()->s.requestPublish(VISITOR,question,"No",true),"IDOR publish blocked");
        deny(()->s.requestPublish(RECEIVER,question,"No",false),"explicit confirmation required");
        s.requestPublish(RECEIVER,question,"Synthetic answer",true);
        ok(s.publicProfile(RECEIVER).isEmpty(),"no publication before platform review");
        deny(()->s.review(RECEIVER,question,true),"owner cannot self-approve platform review");
        s.review(MODERATOR,question,true);
        ok(s.publicProfile(RECEIVER).size()==1,"approved public answer");
        PublicItem pub=s.publicProfile(RECEIVER).get(0);
        ok(pub.senderDisplayName==null&&pub.text.equals("Synthetic question?"),"public anonymous projection");
        Set<String> fieldNames=new HashSet<>();for(Field f:PublicItem.class.getFields())fieldNames.add(f.getName());
        ok(Collections.disjoint(fieldNames,Arrays.asList("sender","senderId","receipt","eventId","review","consent","visibility","privateText")),"public data projection field boundary");
        ok(s.feed(VISITOR).isEmpty(),"no unfollowed feed content");
        s.follow(VISITOR,RECEIVER,true);
        ok(s.socialCounts(RECEIVER,RECEIVER).followers==1&&s.socialCounts(VISITOR,VISITOR).following==1,"actual lab social counts");
        s.follow(VISITOR,RECEIVER,true);
        ok(s.socialCounts(VISITOR,RECEIVER).followers==1,"follow duplicate does not inflate count");
        LabStore counter=ready();counter.follow(VISITOR,RECEIVER,true);counter.block(RECEIVER,VISITOR);
        deny(()->counter.socialCounts(VISITOR,RECEIVER),"blocked profile counts inaccessible");
        ok(counter.socialCounts(RECEIVER,RECEIVER).followers==0,"block removes counted edge");
        deny(()->locked.socialCounts(RECEIVER,RECEIVER),"age gate social counts");
        ok(s.feed(VISITOR).size()==1,"followed-only feed");
        s.react(VISITOR,question,"heart");s.react(VISITOR,question,"heart");
        ok(s.publicProfile(RECEIVER).get(0).hearts==1,"reaction idempotent");
        s.react(VISITOR,question,"support");
        ok(s.publicProfile(RECEIVER).get(0).hearts==0&&s.publicProfile(RECEIVER).get(0).support==1,"reaction replace");
        String held=s.submit(VISITOR,RECEIVER,"Synthetic contact fake@example.test",Kind.CONFESSION,Visibility.PRIVATE,true,false,null,"held");
        ok(s.inbox(RECEIVER).get(0).text.isEmpty()&&!s.inbox(RECEIVER).get(0).screened,"held text withheld");
        deny(()->s.reviewQueue(RECEIVER),"moderator queue restricted");
        s.review(MODERATOR,held,false);ok(s.publicProfile(RECEIVER).size()==1,"rejected private cannot surface publicly");
        LabStore live=ready();Event e=live.createEvent(RECEIVER,"Synthetic Friday");
        deny(()->live.submit(VISITOR,RECEIVER,"secret",Kind.CONFESSION,Visibility.PRIVATE,true,false,e.id,"secret"),"event rejects private confession");
        String ev=live.submit(VISITOR,RECEIVER,"Game question?",Kind.QUESTION,Visibility.PUBLIC,true,true,e.id,"event");
        deny(()->live.showLive(RECEIVER,e.id,ev),"creator cannot skip moderation");
        deny(()->live.approveLive(RECEIVER,ev),"creator cannot platform approve");
        live.approveLive(MODERATOR,ev);
        deny(()->live.showLive(VISITOR,e.id,ev),"event owner only");
        live.showLive(RECEIVER,e.id,ev);ok(live.overlay(e.id)!=null&&live.overlay(e.id).text.equals("Game question?"),"approved overlay");
        live.hideLive(RECEIVER,e.id,false);ok(live.overlay(e.id)==null,"panic hide immediate");
        live.showLive(RECEIVER,e.id,ev);live.hideLive(RECEIVER,e.id,true);
        ok(live.overlay(e.id)==null,"closed overlay empty");
        deny(()->live.showLive(RECEIVER,e.id,ev),"closed event cannot display");
        deny(()->live.submit(VISITOR,RECEIVER,"late",Kind.QUESTION,Visibility.PUBLIC,true,true,e.id,"late"),"closed event cannot receive");
        s.blockMessageSender(RECEIVER,privateId);ok(s.inbox(RECEIVER).isEmpty()&&s.publicProfile(RECEIVER).isEmpty()&&s.feed(VISITOR).isEmpty(),"anonymous block hides prior material");
        deny(()->q(s,"blocked"),"blocked sender prevented");
        LabStore rate=ready();for(int i=0;i<5;i++)q(rate,"rate"+i);deny(()->q(rate,"rate5"),"bounded local rate");
        LabStore liveReject=ready();Event re=liveReject.createEvent(RECEIVER,"Reject test");String rej=liveReject.submit(VISITOR,RECEIVER,"Question",Kind.QUESTION,Visibility.PUBLIC,true,true,re.id,"rej");liveReject.approveLive(MODERATOR,rej);liveReject.showLive(RECEIVER,re.id,rej);liveReject.rejectLive(MODERATOR,rej);ok(liveReject.overlay(re.id)==null&&liveReject.liveQueue(RECEIVER,re.id).isEmpty(),"moderation rejection clears overlay");
        LabStore report=ready();String rid=q(report,"r");report.requestPublish(RECEIVER,rid,"answer",true);report.review(MODERATOR,rid,true);report.report(VISITOR,rid,"synthetic abuse reason");
        ok(report.publicProfile(RECEIVER).isEmpty(),"report quarantine");
        LabStore pause=ready();pause.receiving(RECEIVER,false);deny(()->q(pause,"paused"),"pause reception");
        System.out.println("RESULT "+checks+" checks passed");
    }
}
