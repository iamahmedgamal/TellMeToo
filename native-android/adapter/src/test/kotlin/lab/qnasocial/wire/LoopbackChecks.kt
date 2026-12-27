package lab.qnasocial.wire

import org.json.JSONObject
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

private var count=0
private fun checkThat(v:Boolean,label:String){check(v){label};count++;println("PASS $label")}
private fun denied(label:String,code:Int,action:()->Unit){
    try{action();error("Unexpected success: $label")}catch(e:ApiError){checkThat(e.status==code,label)}
}
/** This transport is HOST TEST ONLY, not Android and not shipped with production code.
 * Refuses non-loopback origin, redirects disabled; no response or fixture token logging. */
internal class LoopbackTransport(port:Int):Transport {
    init{require(port in 1024..65535)}
    private val base="http://127.0.0.1:$port"
    private val client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build()
    override fun exchange(method:String,path:String,body:String?,bearer:String?,idempotencyKey:String?,adultGuestProof:String?):Response{
        require(path.startsWith("/v1/")&&!path.contains("\n")&&!path.contains("\r")&&!path.startsWith("//"))
        val req=HttpRequest.newBuilder(URI.create(base+path)).timeout(Duration.ofSeconds(5)).header("Accept","application/json")
        bearer?.let{req.header("Authorization","Bearer $it")};idempotencyKey?.let{req.header("Idempotency-Key",it)};adultGuestProof?.let{req.header("X-Adult-Guest-Proof",it)}
        val publisher=if(body!=null){req.header("Content-Type","application/json");HttpRequest.BodyPublishers.ofString(body)}else HttpRequest.BodyPublishers.noBody()
        val response=client.send(req.method(method,publisher).build(),HttpResponse.BodyHandlers.ofString())
        check(response.headers().firstValue("Cache-Control").orElse("")=="no-store")
        return Response(response.statusCode(),response.body())
    }
}
fun main(){
    // Dedicated ephemeral backend emits fixtures directly to stdin, never to console/files.
    val fixture=JSONObject(readln())
    val transport=LoopbackTransport(fixture.getInt("port"))
    fun user(key:String)=WireApi(transport){fixture.getJSONObject(key).getString("token")}
    val creator=user("creator");val sender=user("sender");val viewer=user("viewer");val admin=user("admin");val eventSender=user("eventSender")
    val guest=WireApi(transport){null};val key=WireApi.Companion::key
    checkThat(creator.me().profile.username=="creator","actual GET /me")
    checkThat(admin.me().role=="admin","actual role from server")
    denied("no guest session for owner inbox",401){guest.inbox()}
    denied("non-admin forbidden moderation",403){creator.moderation()}
    checkThat(creator.inbox().items.isEmpty()&&viewer.feed().items.isEmpty(),"empty inbox/feed from actual server")
    checkThat(creator.mySocialCounts()==SocialCounts(0,0),"actual empty social count")
    denied("guest cannot view social counts",401){guest.mySocialCounts()}
    checkThat(viewer.follow("creator",true,key()),"follow mutation")
    checkThat(viewer.profileSocialCounts("creator")==SocialCounts(1,0)&&viewer.mySocialCounts()==SocialCounts(0,1),"actual profile and own social counts")

    val privateDraft=QuestionDraft("creator","Synthetic private confession",Kind.CONFESSION,Visibility.PRIVATE,true,false)
    val privateId=sender.submit(privateDraft,key()).id
    val p=creator.inbox().items.single()
    checkThat(p.id==privateId&&p.kind=="confession"&&p.text==privateDraft.text&&p.sender==null,"actual private inbox anonymous projection")
    denied("private immutable at server",409){creator.publish(privateId,"no",true,key())}
    checkThat(viewer.feed().items.isEmpty(),"private not in follower feed")
    denied("other inbox unavailable by ID",404){viewer.publish(privateId,"no",true,key())}
    val q=QuestionDraft("creator","Synthetic public question",Kind.QUESTION,Visibility.PUBLIC,true,true)
    val requestKey=key();val qid=sender.submit(q,requestKey).id
    checkThat(sender.submit(q,requestKey).id==qid,"idempotent server replay")
    denied("public confirmation required",400){creator.publish(qid,"Synthetic answer",false,key())}
    checkThat(creator.publish(qid,"Synthetic answer",true,key()).status=="review","publication explicit pending review")
    checkThat(viewer.feed().items.isEmpty(),"review not in feed")
    val case=admin.moderation().items.single{it.kind=="publication"&&it.targetId==qid}
    admin.moderate(case.id,"approve",key())
    val published=viewer.feed().items.single()
    checkThat(published.id==qid&&published.sender==null&&published.answer=="Synthetic answer","real backend moderation then feed typed public DTO")
    checkThat(viewer.answers("creator").items.single().id==qid,"public profile approved answers route")
    checkThat(guest.guestAnswers("creator",fixture.getString("adultGuestProof")).items.single().id==qid,"guest adult-proof public answer route")
    checkThat(viewer.discover("cre").items.any{it.username=="creator"},"username discovery")
    checkThat(viewer.discover(" @CRE ").items.any{it.username=="creator"},"normalized username discovery")
    checkThat(viewer.profile("creator").profile.username=="creator","public identity does not require internal uid")
    checkThat(runCatching { normalizeHandlePrefix("a%") }.isFailure,"invalid prefix rejected before transport")
    viewer.react(qid,"heart",key());checkThat(viewer.feed().items.single().hearts==1,"real reaction persisted")
    val event=creator.createEvent("Synthetic Friday",key())
    checkThat(guest.overlay(event.publicSlug)==null,"blank actual OBS endpoint")
    val live=eventSender.submit(QuestionDraft("creator","Synthetic stream question",Kind.QUESTION,Visibility.PUBLIC,true,true,event.id),key()).id
    checkThat(creator.queue(event.id).page.items.single().message.id==live,"actual event queue")
    checkThat(creator.eventDecision(event.id,live,"approve",false,key()).eventState=="approved","creator approves queue")
    checkThat(creator.eventDecision(event.id,live,"publish",true,key()).eventState=="review","live requests platform review")
    checkThat(guest.overlay(event.publicSlug)==null,"overlay before review remains blank")
    val liveCase=admin.moderation().items.single{it.kind=="event_publication"&&it.targetId==live}
    admin.moderate(liveCase.id,"approve",key())
    checkThat(guest.overlay(event.publicSlug)?.text=="Synthetic stream question","actual approved public OBS minimal text")
    creator.hideEvent(event.id,false,key());checkThat(guest.overlay(event.publicSlug)==null,"actual OBS hide")
    creator.hideEvent(event.id,true,key());denied("closed OBS unavailable",404){guest.overlay(event.publicSlug)}
    val updated=creator.updateSettings(creator.me().settings.copy(allowGuest=true),key())
    checkThat(updated.allowGuest,"actual settings toggle")
    val gtoken=guest.guestChallenge("creator",fixture.getString("adultGuestProof"),key())
    val g=guest.guestSubmit(privateDraft,gtoken,key())
    checkThat(g.status=="pending"&&guest.receipt(g.receiptToken).published==null,"guest capability and private receipt no text")
    checkThat(guest.deleteGuestReceipt(g.receiptToken,"DELETE_MESSAGE",key()),"guest explicitly deletes message")
    denied("deleted guest receipt gone",404){guest.receipt(g.receiptToken)}
    viewer.report(qid,"spam",key())
    checkThat(viewer.feed().items.isEmpty(),"report user-level hide")
    creator.blockSender(privateId,key())
    checkThat(creator.inbox().items.none{it.id==privateId},"anonymous block without sender lookup")
    checkThat(eventSender.exportAccount().messages.items.any{it.id==live&&it.direction=="sent"},"authenticated owner export")
    checkThat(eventSender.deleteAccount("DELETE_ACCOUNT",key()).deleted,"synthetic account deletion")
    denied("deleted session invalidated",401){eventSender.me()}
    println("RESULT $count actual HTTP Kotlin adapter checks passed")
}
