package lab.qnasocial.core;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;

/** In-memory synthetic transport only. No persistence, networking, auth or claims of server security.
 * All public views are separately projected. Real backend must enforce each invariant independently. */
public final class LabStore {
    public static final String RECEIVER = "studio", VISITOR = "reader", MODERATOR = "reviewer";
    public static final int MAX_TEXT = 1000;
    private static final Pattern CONTACT = Pattern.compile("(?iu)(https?://|www\\.|[\\w.+-]+@[\\w.-]+\\.[a-z]{2,}|(?:[+\\d][ .()\\-]*){8,})");
    public enum Kind { QUESTION, CONFESSION; public String wire() { return name().toLowerCase(Locale.ROOT); }}
    public enum Visibility { PUBLIC, PRIVATE; public String wire() { return name().toLowerCase(Locale.ROOT); }}
    public enum Status { PENDING, PUBLISHED, REJECTED, HIDDEN; public String wire() { return name().toLowerCase(Locale.ROOT); }}
    public enum Review { NONE, REQUESTED, APPROVED, REJECTED }
    public static final class Profile {
        public final String id, username, displayName, bio, avatar;
        public Profile(String id,String username,String displayName,String bio,String avatar) {
            this.id=id; this.username=username; this.displayName=displayName; this.bio=bio; this.avatar=avatar;
        }
    }
    /** Receiver view. Anonymous sender and private internal identifiers unavailable. */
    public static final class InboxItem {
        public final String id, text, displaySender, createdAt, eventId, answer;
        public final Kind kind; public final Visibility visibility; public final Status status; public final Review review;
        public final boolean anonymous, consentToPublic, screened;
        private InboxItem(Message m, Profile p) {
            id=m.id; text=m.screened?m.text:""; displaySender=m.anonymous||!m.screened?null:p.displayName; createdAt=m.createdAt;
            eventId=m.eventId; answer=m.answer; kind=m.kind; visibility=m.visibility; status=m.status;
            review=m.review; anonymous=m.anonymous; consentToPublic=m.consent; screened=m.screened;
        }
    }
    /** Public view cannot carry private draft, receipt, sender id or moderation state. */
    public static final class PublicItem {
        public final String id, text, answer, senderDisplayName, recipientUsername, recipientDisplayName, createdAt;
        public final int hearts, support;
        private PublicItem(Message m,Profile recipient,Profile sender) {
            id=m.id; text=m.text; answer=m.answer; senderDisplayName=m.anonymous?null:sender.displayName;
            recipientUsername=recipient.username; recipientDisplayName=recipient.displayName; createdAt=m.createdAt;
            hearts=(int)m.reactions.values().stream().filter("heart"::equals).count();
            support=(int)m.reactions.values().stream().filter("support"::equals).count();
        }
    }
    public static final class ReviewItem {
        public final String id, text, proposedAnswer; public final boolean intake;
        private ReviewItem(Message m) { id=m.id; text=m.text; proposedAnswer=m.answer; intake=!m.screened; }
    }
    public static final class Event {
        public final String id,title,owner; public final boolean open; public final String displayedId;
        Event(String id,String title,String owner,boolean open,String displayedId) {
            this.id=id;this.title=title;this.owner=owner;this.open=open;this.displayedId=displayedId;
        }
    }
    public static final class OverlayItem {
        public final String id,text;
        private OverlayItem(Message m){id=m.id;text=m.text;}
    }
    private static final class Message {
        String id,text,sender,recipient,createdAt,eventId,answer="";
        Kind kind; Visibility visibility; Status status=Status.PENDING; Review review=Review.NONE;
        boolean anonymous,consent,screened,liveApproved;
        Map<String,String> reactions=new HashMap<>();
    }
    private final Clock clock;
    private final Map<String,Profile> profiles=new LinkedHashMap<>();
    private final Map<String,Message> messages=new LinkedHashMap<>();
    private final Map<String,Set<String>> follows=new HashMap<>(), blocks=new HashMap<>();
    private final Map<String,Boolean> receiving=new HashMap<>();
    private final Map<String,Event> events=new LinkedHashMap<>();
    private final Map<String,String> receiptsByRequest=new HashMap<>(), requestFingerprints=new HashMap<>();
    private final Map<String,String> reports=new LinkedHashMap<>();
    private final Set<String> ageConfirmed=new HashSet<>();
    public LabStore(Clock clock) {
        this.clock=clock;
        profiles.put(RECEIVER,new Profile("fixture-creator",RECEIVER,"Studio","Synthetic profile","S"));
        profiles.put(VISITOR,new Profile("fixture-visitor",VISITOR,"Reader","Synthetic profile","R"));
        profiles.put(MODERATOR,new Profile("fixture-moderator",MODERATOR,"Reviewer","Synthetic staff","M"));
        profiles.keySet().forEach(u->receiving.put(u,true));
    }
    private void require(boolean b,String error){if(!b)throw new IllegalArgumentException(error);}
    private void actor(String u){require(profiles.containsKey(u)&&ageConfirmed.contains(u),"age_required");}
    public synchronized void confirmAdult(String u,boolean confirmed){require(profiles.containsKey(u),"not_found"); if(confirmed)ageConfirmed.add(u);else ageConfirmed.remove(u);}
    public synchronized Profile profile(String username){Profile p=profiles.get(username); require(p!=null,"not_found"); return p;}
    public synchronized void updateProfile(String actor,String name,String bio) {
        actor(actor); require(valid(name,64)&&bio!=null&&bio.length()<=160&&!CONTACT.matcher(name+" "+bio).find(),"invalid_profile");
        Profile p=profile(actor); profiles.put(actor,new Profile(p.id,p.username,name.trim(),bio.trim(),p.avatar));
    }
    public synchronized void receiving(String actor,boolean enabled){actor(actor);receiving.put(actor,enabled);}
    public synchronized boolean receiving(String actor){actor(actor);return receiving.get(actor);}
    public synchronized boolean following(String actor,String username){actor(actor);return follows.getOrDefault(actor,Collections.emptySet()).contains(username);}
    public static final class SocialCounts {
        public final int followers,following;
        public SocialCounts(int followers,int following){this.followers=followers;this.following=following;}
    }
    public synchronized SocialCounts socialCounts(String actor,String username){
        actor(actor);actor(username);require(!blocked(actor,username),"not_allowed");
        int incoming=0,outgoing=0;
        for(Map.Entry<String,Set<String>> link:follows.entrySet()){
            String source=link.getKey();
            if(!ageConfirmed.contains(source))continue;
            if(!source.equals(MODERATOR)&&link.getValue().contains(username)&&!blocked(source,username))incoming++;
            if(source.equals(username)) for(String target:link.getValue())
                if(ageConfirmed.contains(target)&&!target.equals(MODERATOR)&&!blocked(username,target))outgoing++;
        }
        return new SocialCounts(incoming,outgoing);
    }
    public synchronized void follow(String actor,String username,boolean enabled){actor(actor);profile(username);require(!actor.equals(username)&&!blocked(actor,username),"not_allowed"); Set<String>s=follows.computeIfAbsent(actor,k->new HashSet<>());if(enabled)s.add(username);else s.remove(username);}
    private boolean blocked(String a,String b){return blocks.getOrDefault(a,Collections.emptySet()).contains(b)||blocks.getOrDefault(b,Collections.emptySet()).contains(a);}
    public synchronized void block(String actor,String username){actor(actor); profile(username);require(!actor.equals(username),"not_allowed"); blocks.computeIfAbsent(actor,k->new HashSet<>()).add(username);follows.getOrDefault(actor,new HashSet<>()).remove(username);follows.getOrDefault(username,new HashSet<>()).remove(actor);clearBetween(actor,username);}
    private void clearBetween(String a,String b){for(Message m:messages.values())if((m.sender.equals(a)&&m.recipient.equals(b))||(m.sender.equals(b)&&m.recipient.equals(a))){m.status=Status.HIDDEN;m.liveApproved=false;clearDisplay(m.id);}}
    public synchronized void blockMessageSender(String actor,String id){Message m=owned(actor,id);block(actor,m.sender);}
    private static boolean valid(String s,int n){return s!=null&&!s.trim().isEmpty()&&s.length()<=n;}
    public synchronized String submit(String actor,String recipient,String text,Kind kind,Visibility visibility,boolean anonymous,boolean consent,String eventId,String requestId){
        actor(actor);profile(recipient);require(!actor.equals(recipient)&&!blocked(actor,recipient)&&receiving.get(recipient),"not_allowed");
        require(valid(text,MAX_TEXT)&&valid(requestId,100)&&kind!=null&&visibility!=null,"invalid_input");
        require(kind!=Kind.CONFESSION||visibility==Visibility.PRIVATE,"confession_private_only");
        require(visibility!=Visibility.PRIVATE||!consent,"private_no_public_consent");
        require(visibility!=Visibility.PUBLIC||consent,"public_requires_consent");
        require(eventId==null||(kind==Kind.QUESTION&&visibility==Visibility.PUBLIC&&consent),"event_public_only");
        if(eventId!=null){Event e=events.get(eventId);require(e!=null&&e.open&&e.owner.equals(recipient),"event_closed");}
        String key=actor+"|"+requestId, fp=recipient+"|"+text+"|"+kind+"|"+visibility+"|"+anonymous+"|"+consent+"|"+eventId;
        if(receiptsByRequest.containsKey(key)){require(requestFingerprints.get(key).equals(fp),"idempotency_conflict");return receiptsByRequest.get(key);}
        long count=messages.values().stream().filter(m->m.sender.equals(actor)&&Instant.parse(m.createdAt).isAfter(clock.instant().minusSeconds(3600))).count();
        require(count<5,"rate_limit");
        Message m=new Message();m.id=UUID.randomUUID().toString();m.sender=actor;m.recipient=recipient;m.text=text.trim();m.kind=kind;m.visibility=visibility;m.anonymous=anonymous;m.consent=consent;m.createdAt=clock.instant().toString();m.eventId=eventId;
        // Simulated local triage only; all private bodies held until explicitly reviewed if contact-like.
        m.screened=!CONTACT.matcher(text).find(); messages.put(m.id,m);
        receiptsByRequest.put(key,m.id);requestFingerprints.put(key,fp);return m.id;
    }
    private Message get(String id){Message m=messages.get(id);require(m!=null,"not_found");return m;}
    private Message owned(String actor,String id){actor(actor);Message m=get(id);require(m.recipient.equals(actor),"not_allowed");return m;}
    public synchronized List<InboxItem> inbox(String actor){actor(actor);List<InboxItem>x=new ArrayList<>();for(Message m:messages.values())if(m.recipient.equals(actor)&&m.status!=Status.HIDDEN&&!blocked(actor,m.sender))x.add(new InboxItem(m,profile(m.sender)));Collections.reverse(x);return Collections.unmodifiableList(x);}
    public synchronized void requestPublish(String actor,String id,String answer,boolean confirm){
        Message m=owned(actor,id);require(confirm&&m.kind==Kind.QUESTION&&m.visibility==Visibility.PUBLIC&&m.consent&&m.screened&&m.status==Status.PENDING&&!blocked(actor,m.sender),"publish_not_allowed");
        require(valid(answer,MAX_TEXT)&&!CONTACT.matcher(answer).find(),"invalid_answer"); m.answer=answer.trim();m.review=Review.REQUESTED;
    }
    public synchronized void reject(String actor,String id){Message m=owned(actor,id);m.status=Status.REJECTED;m.answer="";m.review=Review.REJECTED;m.liveApproved=false;clearDisplay(id);}
    public synchronized List<ReviewItem> reviewQueue(String actor){actor(actor);require(MODERATOR.equals(actor),"not_allowed");List<ReviewItem>x=new ArrayList<>();for(Message m:messages.values())if(m.status==Status.PENDING&&(!m.screened||m.review==Review.REQUESTED))x.add(new ReviewItem(m));return Collections.unmodifiableList(x);}
    public synchronized void review(String actor,String id,boolean approve){
        actor(actor);require(MODERATOR.equals(actor),"not_allowed");Message m=get(id);require(m.status==Status.PENDING&&(!m.screened||m.review==Review.REQUESTED),"not_pending");
        if(!approve){m.status=Status.REJECTED;m.review=Review.REJECTED;m.liveApproved=false;clearDisplay(id);return;}
        if(!m.screened){m.screened=true;return;}
        require(m.review==Review.REQUESTED&&m.kind==Kind.QUESTION&&m.visibility==Visibility.PUBLIC&&m.consent&&!blocked(m.sender,m.recipient),"publish_not_allowed");m.review=Review.APPROVED;m.status=Status.PUBLISHED;
    }
    private boolean isPublic(Message m){return m.kind==Kind.QUESTION&&m.visibility==Visibility.PUBLIC&&m.consent&&m.status==Status.PUBLISHED&&m.review==Review.APPROVED&&!blocked(m.sender,m.recipient);}
    public synchronized List<PublicItem> publicProfile(String username){profile(username);List<PublicItem>x=new ArrayList<>();for(Message m:messages.values())if(m.recipient.equals(username)&&isPublic(m))x.add(new PublicItem(m,profile(username),profile(m.sender)));Collections.reverse(x);return Collections.unmodifiableList(x);}
    public synchronized List<PublicItem> feed(String actor){actor(actor);List<PublicItem>x=new ArrayList<>();for(Message m:messages.values())if(following(actor,m.recipient)&&!blocked(actor,m.recipient)&&isPublic(m))x.add(new PublicItem(m,profile(m.recipient),profile(m.sender)));Collections.reverse(x);return Collections.unmodifiableList(x);}
    public synchronized void react(String actor,String id,String reaction){actor(actor);Message m=get(id);require(isPublic(m)&&!blocked(actor,m.recipient),"not_allowed");require(Arrays.asList("heart","support","none").contains(reaction),"invalid_reaction");if("none".equals(reaction))m.reactions.remove(actor);else m.reactions.put(actor,reaction);}
    public synchronized void report(String actor,String id,String reason){
        actor(actor);Message m=get(id);require((m.recipient.equals(actor)||isPublic(m))&&valid(reason,200),"not_allowed");reports.putIfAbsent(actor+"|"+id,reason);
        // Local user report hides display immediately; no claims about production policy.
        m.status=Status.HIDDEN; m.liveApproved=false;clearDisplay(id);
    }
    public synchronized Event createEvent(String actor,String title){actor(actor);require(!MODERATOR.equals(actor)&&valid(title,80),"invalid_input");String id=UUID.randomUUID().toString();Event e=new Event(id,title.trim(),actor,true,null);events.put(id,e);return e;}
    public synchronized List<Event> events(String actor){actor(actor);List<Event> x=new ArrayList<>();for(Event e:events.values())if(e.owner.equals(actor))x.add(e);return Collections.unmodifiableList(x);}
    public synchronized Event event(String id){Event e=events.get(id);require(e!=null,"not_found");return e;}
    public synchronized void approveLive(String actor,String id){actor(actor);require(MODERATOR.equals(actor),"not_allowed");Message m=get(id);require(m.status==Status.PENDING&&m.screened&&m.kind==Kind.QUESTION&&m.visibility==Visibility.PUBLIC&&m.consent&&m.eventId!=null&&event(m.eventId).open,"live_not_allowed");m.liveApproved=true;}
    public synchronized void rejectLive(String actor,String id){actor(actor);require(MODERATOR.equals(actor),"not_allowed");Message m=get(id);require(m.eventId!=null&&m.kind==Kind.QUESTION&&m.status==Status.PENDING,"live_not_allowed");m.status=Status.REJECTED;m.liveApproved=false;clearDisplay(id);}
    public synchronized List<InboxItem> liveQueue(String actor,String eventId){actor(actor);Event e=event(eventId);require(e.owner.equals(actor),"not_allowed");List<InboxItem>x=new ArrayList<>();for(Message m:messages.values())if(eventId.equals(m.eventId)&&m.kind==Kind.QUESTION&&m.visibility==Visibility.PUBLIC&&m.consent&&m.status==Status.PENDING&&m.liveApproved&&!blocked(m.sender,actor))x.add(new InboxItem(m,profile(m.sender)));return Collections.unmodifiableList(x);}
    public synchronized List<ReviewItem> liveReviewQueue(String actor){actor(actor);require(MODERATOR.equals(actor),"not_allowed");List<ReviewItem>x=new ArrayList<>();for(Message m:messages.values())if(m.eventId!=null&&m.status==Status.PENDING&&m.screened&&!m.liveApproved&&event(m.eventId).open)x.add(new ReviewItem(m));return Collections.unmodifiableList(x);}
    public synchronized void showLive(String actor,String eventId,String id){actor(actor);Event e=event(eventId);require(e.owner.equals(actor)&&e.open,"not_allowed");require(liveQueue(actor,eventId).stream().anyMatch(i->i.id.equals(id)),"live_not_allowed");events.put(eventId,new Event(e.id,e.title,e.owner,true,id));}
    public synchronized OverlayItem overlay(String eventId){Event e=event(eventId);if(!e.open||e.displayedId==null)return null;Message m=get(e.displayedId);return m.liveApproved&&m.kind==Kind.QUESTION&&m.visibility==Visibility.PUBLIC&&m.consent&&m.status==Status.PENDING?new OverlayItem(m):null;}
    public synchronized void hideLive(String actor,String eventId,boolean close){actor(actor);Event e=event(eventId);require(e.owner.equals(actor),"not_allowed");events.put(eventId,new Event(e.id,e.title,e.owner,e.open&&!close,null));}
    private void clearDisplay(String id){for(Event e:new ArrayList<>(events.values()))if(id.equals(e.displayedId))events.put(e.id,new Event(e.id,e.title,e.owner,e.open,null));}
}
