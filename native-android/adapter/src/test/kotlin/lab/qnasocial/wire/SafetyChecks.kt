package lab.qnasocial.wire

import org.json.JSONObject

private var countSafety=0
private fun verified(ok:Boolean,label:String){check(ok){label};countSafety++;println("PASS $label")}
private fun deniedSafety(status:Int,label:String,action:()->Unit){
    try{action();error("Expected denial")}catch(e:ApiError){verified(e.status==status,label)}
}
private fun rejected(label:String,action:()->Unit){
    try{action();error("Expected protocol rejection")}catch(_:ProtocolError){verified(true,label)}
}
private val safetyFixture="""{"hiddenWords":["orange"],"matchingMode":"normalized_word_or_phrase","appliesTo":"future_incoming","advancedFilterAvailable":false,"acceptQuestions":true,"allowAnonymous":true,"allowGuest":false}"""
fun main(){
    // Strict shape guard rejects fields that could accidentally surface sender identity/unsupported features.
    fun fake(response:String)=WireApi(Transport{_,_,_,_,_,_->Response(200,response)}){"synthetic"}
    verified(fake(safetyFixture).recipientSafety().hiddenWords==listOf("orange"),"valid safety response")
    rejected("reject unsupported advanced filtering"){fake(safetyFixture.replace("false,\"acceptQuestions","true,\"acceptQuestions")).recipientSafety()}
    rejected("reject unexpected safety identity field"){fake(safetyFixture.dropLast(1)+",\"senderId\":\"test\"}").recipientSafety()}
    val token="a".repeat(64)
    val blockFixture="""{"items":[{"blockToken":"$token","labelKey":"blocked_sender"}],"nextCursor":null}"""
    verified(fake(blockFixture).blockedSenders().items.single().toString()=="BlockEntry(<opaque>)","opaque block token excluded from toString")
    rejected("reject identity field in block response"){fake(blockFixture.replace("\"labelKey\"","\"senderName\":\"unsafe\",\"labelKey\"")).blockedSenders()}
    rejected("reject nonopaque block token"){fake(blockFixture.replace(token,"visible-name")).blockedSenders()}
    rejected("reject unexpected unblock identity payload"){fake("""{"blocked":false,"sender":"unsafe"}""").unblockSender(token,WireApi.key())}
    verified(!validHiddenWord("bad\u202e")&&!validHiddenWord("x".repeat(41))&&validHiddenWord("سَيّء"),"input size and control guard")
    val fixture=JSONObject(readln())
    val transport=LoopbackTransport(fixture.getInt("port"))
    fun user(role:String)=WireApi(transport){fixture.getJSONObject(role).getString("token")}
    val owner=user("creator");val sender=user("sender");val other=user("viewer");val guest=WireApi(transport){null}
    val key=WireApi.Companion::key
    verified(owner.recipientSafety().hiddenWords.isEmpty(),"actual owner words empty")
    deniedSafety(401,"actual guest cannot load owner safety"){guest.recipientSafety()}
    val words=listOf("orange","سَيّء")
    verified(owner.updateHiddenWords(words,key()).hiddenWords==words,"actual bilingual words saved")
    verified(other.recipientSafety().hiddenWords.isEmpty(),"actual other owner remains isolated")
    deniedSafety(400,"actual normalized duplicate rejected"){owner.updateHiddenWords(listOf("Café","CAFE"),key())}
    val draft=QuestionDraft("creator","orange synthetic fixture",Kind.CONFESSION,Visibility.PRIVATE,true,false)
    val filtered=sender.submit(draft,key())
    verified(filtered.status=="pending"&&owner.inbox().items.isEmpty(),"actual filtered sender response pending not delivered")
    verified(owner.updateHiddenWords(emptyList(),key()).hiddenWords.isEmpty()&&owner.inbox().items.isEmpty(),"actual clearing does not restore filtered item")
    val normal=sender.submit(draft.copy(text="future fictional fixture"),key())
    verified(owner.inbox().items.single().id==normal.id,"actual eligible future message arrives")
    owner.blockSender(normal.id,key())
    owner.block("viewer",true,key())
    val first=owner.blockedSenders(limit=1)
    verified(first.items.size==1&&first.nextCursor!=null,"actual bounded opaque block page")
    val second=owner.blockedSenders(first.nextCursor,1)
    verified(second.items.size==1&&second.items.single()!=first.items.single(),"actual second block page")
    deniedSafety(404,"actual cross-owner unblock denied"){other.unblockSender(second.items.single().token,key())}
    val unblockKey=key()
    owner.unblockSender(second.items.single().token,unblockKey)
    owner.unblockSender(second.items.single().token,unblockKey)
    verified(owner.blockedSenders().items.size==1&&owner.inbox().items.isEmpty(),"actual unblock replay safe no restoration")
    deniedSafety(404,"actual stale token denied"){owner.unblockSender(second.items.single().token,key())}
    verified(sender.submit(draft.copy(text="new after unblock"),key()).status=="pending"&&owner.inbox().items.size==1,"actual unblocked sender future request")
    println("RESULT $countSafety native safety adapter checks passed")
}
