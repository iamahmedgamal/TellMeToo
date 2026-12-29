package lab.qnasocial.wire

import org.json.JSONObject
import org.json.JSONArray
import java.net.URLEncoder
import java.util.UUID

/** Shared REST adapter: no networking provider, no token storage, no fake success.
 * Transport is injected. Only the explicit host loopback test transport is supplied.
 * Android can provide an authorized TLS/credential transport later. */
fun interface Transport {
    fun exchange(method:String,path:String,body:String?,bearer:String?,idempotencyKey:String?,adultGuestProof:String?): Response
}
data class Response(val status:Int,val body:String)
class ApiError(val status:Int,val code:String):RuntimeException("HTTP $status: $code")
class ProtocolError:RuntimeException("Invalid API response")
data class Profile(val id:String,val username:String,val displayName:String,val avatar:String,val bio:String)
data class PublicAuthor(val username:String,val displayName:String)
data class Settings(val allowAnonymous:Boolean,val allowGuest:Boolean,val acceptQuestions:Boolean)
data class RecipientSafety(val hiddenWords:List<String>,val settings:Settings)
data class BlockEntry(val token:String){override fun toString()="BlockEntry(<opaque>)"}
const val MAX_HIDDEN_WORDS=20
internal fun validHiddenWord(word:String):Boolean =
    word.isNotBlank()&&word==word.trim()&&word.codePointCount(0,word.length) in 1..40&&word.toByteArray(Charsets.UTF_8).size<=160&&
        word.codePoints().allMatch{cp->Character.getType(cp) !in setOf(Character.CONTROL.toInt(),Character.FORMAT.toInt(),Character.SURROGATE.toInt(),Character.PRIVATE_USE.toInt())}
private val blockTokenPattern=Regex("[a-f0-9]{64}")
data class SocialCounts(val followers:Int,val following:Int)
private fun socialCounts(o:JSONObject):SocialCounts {
    if(o.keysSet()!=setOf("followers","following"))throw ProtocolError()
    fun count(key:String):Int {
        val raw=o.opt(key)
        if(raw !is Number || raw.toDouble()%1.0!=0.0 || raw.toDouble()<0.0 || raw.toDouble()>Int.MAX_VALUE)throw ProtocolError()
        return raw.toInt()
    }
    return SocialCounts(count("followers"),count("following"))
}
data class Session(val profile:Profile,val role:String,val settings:Settings,val profilePending:Boolean)
data class PublicIdentity(val username:String,val displayName:String,val avatar:String,val bio:String)
data class PublicProfile(val profile:PublicIdentity,val acceptQuestions:Boolean,val allowAnonymous:Boolean,val allowGuest:Boolean,val following:Boolean)
enum class Kind(val wire:String){ QUESTION("question"), CONFESSION("confession") }
enum class Visibility(val wire:String){ PUBLIC("public"), PRIVATE("private") }
data class QuestionDraft(val recipientUsername:String,val text:String,val kind:Kind,val visibility:Visibility,val anonymous:Boolean,val consentToPublic:Boolean,val eventId:String?=null)
data class Submission(val id:String,val status:String)
data class GuestSubmission(val id:String,val status:String,val receiptToken:String)
data class Page<T>(val items:List<T>,val nextCursor:String?)
data class InboxItem(val id:String,val kind:String,val text:String?,val anonymous:Boolean,val sender:PublicAuthor?,val recipient:PublicAuthor,val visibility:String,val status:String,val moderation:String,val createdAt:Long,val answer:String?,val consentToPublic:Boolean)
data class PublicAnswer(val id:String,val text:String,val sender:PublicAuthor?,val recipient:PublicAuthor,val createdAt:Long,val answer:String,val hearts:Int,val support:Int)
data class Event(val id:String,val title:String,val publicSlug:String,val active:Boolean,val selectedId:String?,val createdAt:Long)
data class QueueItem(val message:InboxItem,val eventState:String)
data class Queue(val event:Event,val page:Page<QueueItem>)
data class EventDecision(val id:String,val eventState:String)
data class EventState(val id:String,val selectedId:String?,val active:Boolean)
data class Overlay(val text:String,val eventTitle:String)
data class Receipt(val status:String,val published:PublicAnswer?)
data class ExportItem(val id:String,val direction:String,val kind:String,val visibility:String,val status:String,val text:String?,val answer:String?)
data class ExportPage(val account:Session,val messages:Page<ExportItem>)
data class AccountDeletion(val deleted:Boolean,val messagesDeleted:Int)
data class ReviewPreview(val text:String?,val kind:String?,val visibility:String?,val answer:String?,val eventTitle:String?,val username:String?,val displayName:String?,val avatar:String?,val bio:String?)
data class ReviewCase(val id:String,val kind:String,val targetId:String,val reason:String,val priority:String,val status:String,val preview:ReviewPreview?)
private fun JSONObject.stringOrNull(key:String):String?=if(!has(key)||isNull(key))null else getString(key)
private fun JSONObject.objectOrNull(key:String):JSONObject?=if(!has(key)||isNull(key))null else getJSONObject(key)
private fun JSONObject.keysSet():Set<String> = keys().asSequence().toSet()
private fun json(vararg pairs:Pair<String,Any?>)=JSONObject().apply{pairs.forEach{(k,v)->put(k,v?:JSONObject.NULL)}}
private fun segment(value:String):String {
    require(value.matches(Regex("[A-Za-z0-9_.~-]{1,200}"))&&value!="."&&value!="..")
    return value
}
private fun query(cursor:String?,limit:Int):String{
    require(limit in 1..20)
    return "?limit=$limit"+(cursor?.let{"&cursor="+URLEncoder.encode(it,"UTF-8")}?:"")
}
private fun session(o:JSONObject)=Session(profile(o.getJSONObject("profile")),o.getString("role"),settings(o.getJSONObject("settings")),o.getBoolean("profilePending"))
private fun profile(o:JSONObject)=Profile(o.getString("id"),o.getString("username"),o.getString("displayName"),o.getString("avatar"),o.getString("bio"))
private fun publicIdentity(o:JSONObject):PublicIdentity{
    if(o.keysSet()!=setOf("username","displayName","avatar","bio"))throw ProtocolError()
    return PublicIdentity(o.getString("username"),o.getString("displayName"),o.getString("avatar"),o.getString("bio"))
}
fun normalizeHandlePrefix(raw:String):String {
    val trimmed=raw.trim()
    require(trimmed!="@")
    val prefix=trimmed.removePrefix("@").lowercase(java.util.Locale.ROOT)
    require(prefix.isEmpty()||prefix.matches(Regex("[a-z0-9_]{2,24}")))
    return prefix
}
private fun author(o:JSONObject)=PublicAuthor(o.getString("username"),o.getString("displayName"))
private fun settings(o:JSONObject)=Settings(o.getBoolean("allowAnonymous"),o.getBoolean("allowGuest"),o.getBoolean("acceptQuestions"))
private fun recipientSafety(o:JSONObject):RecipientSafety {
    if(o.keysSet()!=setOf("hiddenWords","matchingMode","appliesTo","advancedFilterAvailable","acceptQuestions","allowAnonymous","allowGuest") ||
        o.opt("matchingMode")!="normalized_word_or_phrase" || o.opt("appliesTo")!="future_incoming" ||
        o.opt("advancedFilterAvailable")!=false || listOf("acceptQuestions","allowAnonymous","allowGuest").any{o.opt(it) !is Boolean})throw ProtocolError()
    val array=o.optJSONArray("hiddenWords")?:throw ProtocolError()
    if(array.length()>MAX_HIDDEN_WORDS)throw ProtocolError()
    val words=List(array.length()){array.opt(it) as? String?:throw ProtocolError()}
    if(words.any{!validHiddenWord(it)}||words.distinct().size!=words.size)throw ProtocolError()
    return RecipientSafety(words,settings(o))
}
private fun blockPage(o:JSONObject):Page<BlockEntry> {
    if(o.keysSet()!=setOf("items","nextCursor")||(!o.isNull("nextCursor")&&o.opt("nextCursor") !is String))throw ProtocolError()
    val result=page(o){row->
        if(row.keysSet()!=setOf("blockToken","labelKey")||row.opt("labelKey")!="blocked_sender")throw ProtocolError()
        val token=row.opt("blockToken") as? String?:throw ProtocolError()
        if(!blockTokenPattern.matches(token))throw ProtocolError()
        BlockEntry(token)
    }
    if(result.items.distinctBy{it.token}.size!=result.items.size)throw ProtocolError()
    return result
}
private fun inbox(o:JSONObject):InboxItem {
    val anonymous=o.getBoolean("anonymous"); val state=o.getString("status"); val sender=o.objectOrNull("sender")?.let(::author)
    val text=o.stringOrNull("text");val answer=o.stringOrNull("answer")
    if((anonymous&&sender!=null)||(state=="held"&&(text!=null||answer!=null||sender!=null)))throw ProtocolError()
    val kind=o.getString("kind");val visibility=o.getString("visibility");val consent=o.getBoolean("consentToPublic")
    if(kind !in setOf("question","confession")||visibility !in setOf("public","private")||
        (kind=="confession"&&visibility!="private")||(visibility=="private"&&consent)||(visibility=="public"&&!consent))throw ProtocolError()
    return InboxItem(o.getString("id"),kind,text,anonymous,sender,author(o.getJSONObject("recipient")),visibility,state,
        o.getString("moderation"),o.getLong("createdAt"),answer,consent)
}
private fun publicAnswer(o:JSONObject):PublicAnswer {
    val m=inbox(o)
    // Local vals: no smart-cast reliance on another object's nullable properties.
    val text=m.text; val answer=m.answer
    if(m.kind!="question"||m.visibility!="public"||m.status!="published"||m.moderation!="approved"||!m.consentToPublic||text==null||answer==null)throw ProtocolError()
    val counts=o.getJSONObject("reactionCounts")
    // Deliberately project no internal fields (review, consent, identifier, receipt) into public view.
    return PublicAnswer(m.id,text,m.sender,m.recipient,m.createdAt,answer,counts.getInt("heart"),counts.getInt("support"))
}
private fun event(o:JSONObject)=Event(o.getString("id"),o.getString("title"),o.getString("publicSlug"),o.getBoolean("active"),o.stringOrNull("selectedId"),o.getLong("createdAt"))
private fun <T> page(o:JSONObject,parse:(JSONObject)->T):Page<T>{
    val a=o.getJSONArray("items")
    if(a.length()>20)throw ProtocolError()
    return Page(List(a.length()){parse(a.getJSONObject(it))},o.stringOrNull("nextCursor"))
}
private fun draft(d:QuestionDraft):JSONObject{
    // Mirror the server invariants so a caller bug cannot even send a private
    // confession as public (or with publication consent). Server still decides.
    require(d.kind!=Kind.CONFESSION||d.visibility==Visibility.PRIVATE)
    require(d.visibility!=Visibility.PRIVATE||!d.consentToPublic)
    require(d.visibility!=Visibility.PUBLIC||d.consentToPublic)
    require(d.eventId==null||(d.kind==Kind.QUESTION&&d.visibility==Visibility.PUBLIC&&d.consentToPublic))
    return json("text" to d.text,"kind" to d.kind.wire,"visibility" to d.visibility.wire,"anonymous" to d.anonymous,"consentToPublic" to d.consentToPublic).apply{d.eventId?.let{put("eventId",segment(it))}}
}
private fun review(o:JSONObject):ReviewCase{
    val p=o.objectOrNull("preview")?.let{ReviewPreview(it.stringOrNull("text"),it.stringOrNull("kind"),it.stringOrNull("visibility"),it.stringOrNull("answer"),it.stringOrNull("eventTitle"),it.stringOrNull("username"),it.stringOrNull("displayName"),it.stringOrNull("avatar"),it.stringOrNull("bio"))}
    return ReviewCase(o.getString("id"),o.getString("kind"),o.getString("targetId"),o.getString("reason"),o.getString("priority"),o.getString("status"),p)
}
class WireApi(private val transport:Transport,private val getToken:()->String?){
    companion object{fun key():String=UUID.randomUUID().toString()}
    private fun call(method:String,path:String,body:JSONObject?=null,key:String?=null,auth:Boolean=true,adultGuestProof:String?=null):JSONObject{
        if(method!="GET")require(!key.isNullOrBlank()) // caller retains key if result uncertain
        val token=if(auth)getToken()?.takeIf{it.isNotBlank()}?:throw ApiError(401,"no_session") else null
        val r=transport.exchange(method,"/v1/$path",body?.toString(),token,key,adultGuestProof)
        if(r.body.length>1_000_000)throw ProtocolError()
        val data=try{JSONObject(r.body)}catch(_:Exception){throw ProtocolError()}
        if(r.status !in 200..299)throw ApiError(r.status,data.optString("error","request_failed").takeIf{it.matches(Regex("[a-z0-9_]{1,64}"))}?:"request_failed")
        return data
    }
    fun me():Session=session(call("GET","me"))
    fun mySocialCounts():SocialCounts=socialCounts(call("GET","me/social-counts"))
    fun profileSocialCounts(username:String):SocialCounts=socialCounts(call("GET","profiles/"+segment(username)+"/social-counts"))
    fun exportAccount(cursor:String?=null,limit:Int=20):ExportPage=call("GET","me/export"+query(cursor,limit)).let{
        ExportPage(session(it.getJSONObject("account")),page(it){o->
            val direction=o.getString("direction");val status=o.getString("status");val text=o.stringOrNull("text");val answer=o.stringOrNull("answer")
            if(direction !in setOf("received","sent")||(direction=="received"&&status=="held"&&(text!=null||answer!=null)))throw ProtocolError()
            ExportItem(o.getString("id"),direction,o.getString("kind"),o.getString("visibility"),status,text,answer)
        })
    }
    fun deleteAccount(confirmation:String,key:String):AccountDeletion=call("POST","me/delete",json("confirmation" to confirmation),key).let{AccountDeletion(it.getBoolean("deleted"),it.getInt("messagesDeleted"))}
    fun profile(username:String,authenticated:Boolean=true):PublicProfile=call("GET","profiles/"+segment(username),auth=authenticated).let{
        PublicProfile(publicIdentity(it.getJSONObject("profile")),it.getBoolean("acceptQuestions"),it.getBoolean("allowAnonymous"),it.getBoolean("allowGuest"),it.getBoolean("following"))
    }
    fun updateProfile(value:Profile,key:String):String=call("PATCH","me/profile",json("username" to value.username,"displayName" to value.displayName,"avatar" to value.avatar,"bio" to value.bio),key).getString("status")
    fun updateSettings(value:Settings,key:String):Settings=settings(call("PATCH","me/settings",json("allowAnonymous" to value.allowAnonymous,"allowGuest" to value.allowGuest,"acceptQuestions" to value.acceptQuestions),key))
    fun recipientSafety():RecipientSafety=lab.qnasocial.wire.recipientSafety(call("GET","me/safety"))
    fun updateHiddenWords(words:List<String>,key:String):RecipientSafety {
        require(words.size<=MAX_HIDDEN_WORDS&&words.all(::validHiddenWord)&&words.distinct().size==words.size)
        return lab.qnasocial.wire.recipientSafety(call("PATCH","me/safety",json("hiddenWords" to JSONArray(words)),key))
    }
    fun blockedSenders(cursor:String?=null,limit:Int=20):Page<BlockEntry> = blockPage(call("GET","me/blocks"+query(cursor,limit)))
    fun unblockSender(token:String,key:String) {
        require(blockTokenPattern.matches(token))
        val response=call("POST","me/blocks/"+segment(token)+"/unblock",JSONObject(),key)
        if(response.keysSet()!=setOf("blocked")||response.opt("blocked")!=false)throw ProtocolError()
    }
    fun follow(username:String,follow:Boolean,key:String):Boolean=call("POST","profiles/"+segment(username)+"/follow",json("follow" to follow),key).getBoolean("following")
    fun submit(d:QuestionDraft,key:String):Submission=call("POST","questions",draft(d).put("recipientUsername",segment(d.recipientUsername)),key).let{Submission(it.getString("id"),it.getString("status"))}
    fun inbox(cursor:String?=null,limit:Int=20):Page<InboxItem> = page(call("GET","inbox"+query(cursor,limit))){lab.qnasocial.wire.inbox(it)}
    fun feed(cursor:String?=null,limit:Int=20):Page<PublicAnswer> = page(call("GET","feed"+query(cursor,limit)),::publicAnswer)
    fun answers(username:String,cursor:String?=null,limit:Int=20):Page<PublicAnswer> = page(call("GET","profiles/"+segment(username)+"/answers"+query(cursor,limit)),::publicAnswer)
    fun guestAnswers(username:String,adultProof:String,cursor:String?=null,limit:Int=20):Page<PublicAnswer> = page(call("GET","profiles/"+segment(username)+"/answers"+query(cursor,limit),auth=false,adultGuestProof=adultProof),::publicAnswer)
    fun discover(prefix:String,cursor:String?=null,limit:Int=20):Page<PublicIdentity> = page(call("GET","discover"+query(cursor,limit)+"&prefix="+URLEncoder.encode(normalizeHandlePrefix(prefix),"UTF-8")),::publicIdentity)
    fun publish(id:String,answer:String,confirmPublic:Boolean,key:String):Submission=call("POST","questions/"+segment(id)+"/publish",json("answer" to answer,"confirmPublic" to confirmPublic),key).let{Submission(it.getString("id"),it.getString("status"))}
    fun reject(id:String,key:String){call("POST","questions/"+segment(id)+"/reject",JSONObject(),key)}
    fun react(id:String,reaction:String,key:String){call("POST","questions/"+segment(id)+"/react",json("reaction" to reaction),key)}
    fun report(id:String,reason:String,key:String){call("POST","reports",json("targetId" to segment(id),"reason" to reason),key)}
    fun block(username:String,blocked:Boolean,key:String){call("POST","profiles/"+segment(username)+"/block",json("blocked" to blocked),key)}
    fun blockSender(id:String,key:String){call("POST","questions/"+segment(id)+"/block-sender",JSONObject(),key)}
    fun guestChallenge(username:String,adultProof:String,key:String):String=call("POST","guest/"+segment(username)+"/challenge",json("adultProof" to adultProof),key,false).getString("guestToken")
    fun guestSubmit(d:QuestionDraft,guestToken:String,key:String):GuestSubmission=call("POST","guest/"+segment(d.recipientUsername),draft(d).put("guestToken",guestToken),key,false).let{GuestSubmission(it.getString("id"),it.getString("status"),it.getString("receiptToken"))}
    fun deleteMessage(id:String,confirmation:String,key:String):Boolean=call("POST","questions/"+segment(id)+"/delete",json("confirmation" to confirmation),key).getBoolean("deleted")
    fun deleteGuestReceipt(receiptToken:String,confirmation:String,key:String):Boolean=call("POST","receipts/"+segment(receiptToken)+"/delete",json("confirmation" to confirmation),key,false).getBoolean("deleted")
    fun receipt(receiptToken:String):Receipt=call("GET","receipts/"+segment(receiptToken),auth=false).let{Receipt(it.getString("status"),it.objectOrNull("published")?.let(::publicAnswer))}
    fun createEvent(title:String,key:String):Event=event(call("POST","creator/events",json("title" to title),key))
    fun events(cursor:String?=null,limit:Int=20):Page<Event> = page(call("GET","creator/events"+query(cursor,limit)),::event)
    fun queue(id:String,cursor:String?=null,limit:Int=20):Queue=call("GET","creator/events/"+segment(id)+"/queue"+query(cursor,limit)).let{
        Queue(event(it.getJSONObject("event")),page(it){row->val m=lab.qnasocial.wire.inbox(row);if(m.kind!="question"||m.visibility!="public"||!m.consentToPublic||m.text==null)throw ProtocolError();QueueItem(m,row.getString("eventState"))})
    }
    fun eventDecision(eventId:String,questionId:String,decision:String,confirmPublic:Boolean,key:String):EventDecision =
        call("POST","creator/events/"+segment(eventId)+"/questions/"+segment(questionId)+"/decision",json("decision" to decision,"confirmPublic" to confirmPublic),key).let{EventDecision(it.getString("id"),it.getString("eventState"))}
    fun hideEvent(id:String,close:Boolean,key:String):EventState=call("POST","creator/events/"+segment(id)+if(close)"/close" else "/hide",JSONObject(),key).let{
        EventState(it.getString("id"),it.stringOrNull("selectedId"),it.getBoolean("active"))
    }
    /** Errors, expired capabilities or disconnected transport must be rendered blank by caller. */
    fun overlay(slug:String,authenticated:Boolean=false):Overlay?=call("GET","obs/"+segment(slug),auth=authenticated).let{
        val q=it.objectOrNull("question")
        if(q==null){if(it.keysSet()!=setOf("question"))throw ProtocolError();null}
        else {if(it.keysSet()!=setOf("question","eventTitle")||q.keysSet()!=setOf("text"))throw ProtocolError();Overlay(q.getString("text"),it.getString("eventTitle"))}
    }
    fun moderation(cursor:String?=null,limit:Int=20):Page<ReviewCase> = page(call("GET","admin/reports"+query(cursor,limit)),::review)
    fun moderate(id:String,decision:String,key:String){call("POST","admin/reports/"+segment(id)+"/decision",json("decision" to decision),key)}
}
