package lab.qnasocial.nativeapp

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import lab.qnasocial.wire.*
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.MediaType.Companion.toMediaType
import java.net.Proxy
import java.util.concurrent.TimeUnit

/** Debug source set ONLY; exact loopback origin. Use adb reverse tcp:8182 tcp:8182 when authorized.
 * No production auth provider. Fixture bearer tokens stay in composition memory, never logs/preferences.
 */
private class AndroidLoopbackTransport:Transport {
    private val client=OkHttpClient.Builder().proxy(Proxy.NO_PROXY)
        .followRedirects(false).followSslRedirects(false)
        .connectTimeout(4,TimeUnit.SECONDS).readTimeout(5,TimeUnit.SECONDS).callTimeout(8,TimeUnit.SECONDS).build()
    override fun exchange(method:String,path:String,body:String?,bearer:String?,idempotencyKey:String?,adultGuestProof:String?):Response {
        require(path.startsWith("/v1/")&&!path.contains('\r')&&!path.contains('\n')&&!path.startsWith("//"))
        val req=Request.Builder().url("http://127.0.0.1:8182"+path).header("Accept","application/json")
        bearer?.let{req.header("Authorization","Bearer $it")}
        idempotencyKey?.let{req.header("Idempotency-Key",it)}
        adultGuestProof?.let{req.header("X-Adult-Guest-Proof",it)}
        val payload=body?.toRequestBody("application/json; charset=utf-8".toMediaType())
        client.newCall(req.method(method,payload).build()).execute().use{r->
            val b=r.body?:throw ProtocolError()
            if(b.contentLength()>1_000_000 || r.header("Cache-Control")!="no-store")throw ProtocolError()
            val src=b.source()
            src.request(1_000_001L)
            if(src.buffer.size>1_000_000L)throw ProtocolError()
            return Response(r.code,src.readUtf8())
        }
    }
}
class DebugWireActivity:ComponentActivity(){
    private var stageIdentity:StageIdentity?=null
    override fun onCreate(savedInstanceState:Bundle?){
        super.onCreate(savedInstanceState)
        if(BuildConfig.QNA_STAGE_AUTH)stageIdentity=createStageIdentity(this)
        setContent { WireLabScreen(stageIdentity){ finish() } }
    }
    override fun onDestroy(){stageIdentity?.close();super.onDestroy()}
}
private enum class WireTab { PROFILE, FEED, INBOX, SEND, EVENTS, SAFETY, REVIEW }
@Composable private fun WireLabScreen(stageIdentity:StageIdentity?,back:()->Unit){
    val stage=BuildConfig.QNA_STAGE_AUTH
    var arabic by remember{mutableStateOf(true)}
    var themeMode by rememberSaveable { mutableStateOf(BrandThemeMode.SYSTEM) }
    var adult by remember{mutableStateOf(false)}
    var tokenInput by remember{mutableStateOf("")}
    var session by remember{mutableStateOf<Session?>(null)}
    var api by remember{mutableStateOf<WireApi?>(null)}
    var busy by remember{mutableStateOf(false)}
    var error by remember{mutableStateOf<String?>(null)}
    var notice by remember{mutableStateOf<String?>(null)}
    var tab by remember{mutableStateOf(WireTab.PROFILE)}
    var epoch by remember{mutableIntStateOf(0)}
    val scope=rememberCoroutineScope()
    DisposableEffect(stageIdentity){
        val stop=stageIdentity?.observeIdentityLoss{
            api=null;session=null;epoch++;notice=null
            error=if(arabic)"الجلسة انتهت. سجّل دخول من جديد." else "Session ended. Sign in again."
        }
        onDispose{stop?.invoke()}
    }
    fun tr(a:String,b:String)=if(arabic)a else b
    fun statusText(code:String)=when(code){
        "pending"->tr("قيد الانتظار","Pending");"review"->tr("قيد المراجعة","Under review")
        "published"->tr("منشور","Published");"approved"->tr("موافق عليه","Approved")
        "rejected"->tr("مرفوض","Rejected");"held"->tr("محجوز للمراجعة","Held for review")
        "hidden"->tr("مخفي","Hidden");else->code
    }
    fun caseText(kind:String)=when(kind){
        "publication"->tr("مراجعة نشر","Publication review")
        "event_publication"->tr("مراجعة عرض لايف","Live display review")
        "profile"->tr("مراجعة بروفايل","Profile review")
        "report"->tr("بلاغ","Report");else->kind
    }
    // All network work on IO; no optimistic fake mutation. Only update views after authoritative reply.
    fun request(task:suspend ()->Unit){
        if(busy)return
        busy=true;error=null;notice=null
        scope.launch{
            try{task()}catch(e:ApiError){
                if(stage&&session!=null&&(e.status==401&&e.code in listOf("no_session","sign_in_required")||e.status==403&&e.code in listOf("adult_and_rules_required","account_suspended"))){
                    api=null;session=null;epoch++;try{stageIdentity?.signOut()}catch(_:Exception){}
                }
                error=when(e.code){
                "approval_required"->tr("الحساب لسه مش معتمد للتجربة. تسجيل جوجل مش دليل السن أو الموافقة.","Account not approved for staging. Google sign-in is not age or terms evidence.")
                "provider_sign_in_failed"->tr("تسجيل جوجل ما تمش.","Google sign-in did not complete.")
                "reauthentication_failed"->tr("تأكيد تسجيل الدخول ما تمش.","Reauthentication did not complete.")
                "provider_clear_failed"->tr("جلسة التطبيق اتقفلت، لكن مسح اختيار المزوّد ما تمش.","Local session closed, provider credential choice was not cleared.")
                "duplicate_hidden_word"->tr("في كلمة أو عبارة مكررة بعد التوحيد. حمّل القائمة وحاول بتعديل مختلف.","Duplicate normalized word or phrase. Reload and try a different change.")
                "invalid_hidden_words","invalid_hidden_word"->tr("راجع الكلمات: 20 عبارة كحد أقصى، كل واحدة 1–40 حرف بدون رموز تحكم.","Check words: up to 20 phrases, 1–40 characters each, no control characters.")
                "fresh_auth_required"->tr("لحماية حسابك، سجّل دخولك من جديد وبعدين جرّب تاني.","For your account safety, sign in again, then try again.")
                "block_not_found"->tr("الحظر ده مش موجود دلوقتي. حدّث القائمة.","This block is no longer available. Refresh the list.")
                else->tr("الخادم رفض الطلب: ","Server rejected: ")+e.code
            }}
            catch(e:kotlinx.coroutines.CancellationException){throw e}
            catch(_:Exception){error=tr("تعذر التحقق من النتيجة؛ حدّث الصفحة قبل إعادة أي إرسال.","Result not verified; refresh before repeating a mutation.")}
            finally{busy=false}
        }
    }
    CompositionLocalProvider(LocalLayoutDirection provides if(arabic)LayoutDirection.Rtl else LayoutDirection.Ltr){
        BrandTheme(themeMode){
            Surface(Modifier.fillMaxSize()){
                Column(Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(6.dp)){
                        BrandLockup(if(stage)tr("تجربة خاصة","Private staging") else tr("مختبر محلي","Local lab"),Modifier.weight(1f))
                        TextButton(onClick=back,enabled=!busy,modifier=Modifier.heightIn(min=48.dp)){Text(tr("رجوع","Back"))}
                    }
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
                        if(session==null)TextButton(onClick={arabic=!arabic;notice=null;error=null},enabled=!busy,modifier=Modifier.heightIn(min=48.dp).widthIn(min=48.dp).semantics { contentDescription=tr("Switch to English","التبديل للعربية") }){Text(tr("English","العربية"))}
                    }
                    LocalStatus(if(stage)tr("تجربة خاصة للحسابات المعتمدة فقط، 18+. لا تستخدم بيانات شخصية حقيقية في الاختبار.","Private staging for approved accounts only, 18+. No real personal test data.") else tr("مختبر داخلي - الخادم 127.0.0.1:8182 فقط. استخدم رموز الحسابات الاصطناعية، ولا تدخل بيانات حقيقية.","Internal lab - 127.0.0.1:8182 only. Synthetic fixture tokens only; no real data."),false)
                    if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
                    error?.let{LocalStatus(it,true)}
                    notice?.let{LocalStatus(it,false)}
                    val client=api; val me=session
                    if(me==null||client==null){
                        if(stage){
                            Column(Modifier.fillMaxWidth().padding(vertical=10.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(10.dp)){
                                StudioIllustration(R.drawable.studio_envelope,Modifier.size(132.dp))
                                Text(tr("كلام يستاهل يتسمع","A conversation worth hearing"),style=MaterialTheme.typography.headlineSmall,fontWeight=FontWeight.Bold,textAlign=TextAlign.Center)
                                Text(tr("ادخل بحسابك المعتمد للتجربة الخاصة.","Sign in with your approved account for this private test."),color=MaterialTheme.colorScheme.onSurfaceVariant,style=MaterialTheme.typography.bodyMedium,textAlign=TextAlign.Center)
                            }
                            if(stageIdentity==null)LocalStatus(tr("التسجيل للتجربة لسه مش متظبط. مفيش دخول اصطناعي بديل.","Staging sign-in is not configured. No fixture fallback."),true)
                            else Button(colors=brandActionColors(),enabled=!busy,onClick={request{
                                val admitted=stageIdentity.signIn();api=admitted.api;session=admitted.session
                                tab=if(admitted.session.role=="admin")WireTab.REVIEW else WireTab.INBOX;epoch++
                            }},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("الدخول بجوجل","Continue with Google"))}
                        }else{
                        ConsentRow(adult,{adult=it},tr("18+ وموافق على اختبار اصطناعي","18+ and agree to synthetic testing"),!busy)
                        OutlinedTextField(tokenInput,{if(it.length<=2048)tokenInput=it},label={Text(tr("رمز حساب الاختبار","Synthetic bearer token"))},modifier=Modifier.fillMaxWidth(),visualTransformation=PasswordVisualTransformation(),singleLine=true,enabled=!busy)
                        Button(colors=brandActionColors(),onClick={
                            // Capture token in a local immutable closure before clearing input.
                            val bearer=tokenInput.trim()
                            val candidateApi=WireApi(AndroidLoopbackTransport()){bearer}
                            request{val serverSession=withContext(Dispatchers.IO){candidateApi.me()};api=candidateApi;session=serverSession;tokenInput="";tab=if(serverSession.role=="admin")WireTab.REVIEW else WireTab.INBOX;epoch++}
                        },enabled=adult&&tokenInput.isNotBlank()&&!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("تحقق من الحساب الاصطناعي","Verify fixture account"))}
                        }
                    }else{
                        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
                            InitialAvatar(me.profile.displayName.ifBlank{me.profile.username})
                            Column(Modifier.weight(1f)){
                                Text(me.profile.displayName,style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.Bold)
                                Text("@"+me.profile.username,style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                                Text(tr("الدور من الخادم: ","Server role: ")+if(me.role=="admin")tr("مشرف","Admin") else me.role,style=MaterialTheme.typography.labelSmall)
                            }
                        }
                        Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                        }
                        val visibleTabs=if(me.role=="admin")listOf(WireTab.PROFILE,WireTab.REVIEW) else listOf(WireTab.PROFILE,WireTab.FEED,WireTab.INBOX,WireTab.SEND,WireTab.EVENTS,WireTab.SAFETY)
                        // Compact section navigation: 320dp and larger-font users can scroll the strip.
                        // Every choice retains the same authorized destination and full 48dp touch target.
                        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)){
                            visibleTabs.forEach{t->
                                val label=when(t){
                                    WireTab.PROFILE->tr("حسابي","Profile");WireTab.FEED->tr("اللي بتتابعهم","Following");WireTab.INBOX->tr("صندوق","Inbox")
                                    WireTab.SEND->tr("إرسال","Send");WireTab.EVENTS->tr("لايف","Events");WireTab.SAFETY->tr("الأمان","Safety");WireTab.REVIEW->tr("مراجعة","Review")
                                }
                                val glyph=when(t){WireTab.PROFILE->ConversationIcon.PROFILE;WireTab.FEED->ConversationIcon.FEED;WireTab.INBOX->ConversationIcon.INBOX;WireTab.SEND->ConversationIcon.SEND;WireTab.EVENTS->ConversationIcon.LIVE;WireTab.SAFETY->ConversationIcon.SAFETY;WireTab.REVIEW->ConversationIcon.REVIEW}
                                Surface(modifier=Modifier.widthIn(min=68.dp).heightIn(min=56.dp).selectable(selected=tab==t,onClick={tab=t;notice=null;error=null},enabled=!busy,role=Role.Tab),
                                    shape=RoundedCornerShape(6.dp),color=if(tab==t)MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                                    contentColor=if(tab==t)MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant){
                                    Column(Modifier.padding(horizontal=8.dp,vertical=6.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(3.dp)){
                                        ConversationGlyph(glyph);Text(label,style=MaterialTheme.typography.labelMedium,textAlign=TextAlign.Center)
                                    }
                                }
                            }
                        }
                        HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
                        key(me.profile.id,tab){
                            when(tab){
                                WireTab.PROFILE->{
                                    var counts by remember(me.profile.id,epoch){mutableStateOf<SocialCounts?>(null)}
                                    LaunchedEffect(me.profile.id,epoch){
                                        counts=try{withContext(Dispatchers.IO){client.mySocialCounts()}}
                                        catch(e:kotlinx.coroutines.CancellationException){throw e}
                                        catch(e:Exception){null}
                                    }
                                    counts?.let{Text("${it.followers} "+tr("متابع","Followers")+" · ${it.following} "+tr("بيتابع","Following"),style=MaterialTheme.typography.bodyMedium)}
                                    var preferences by rememberSaveable { mutableStateOf(false) }
                                    TextButton(onClick={preferences=!preferences},modifier=Modifier.heightIn(min=48.dp)){Text(if(preferences)tr("إخفاء الإعدادات","Hide settings") else tr("الإعدادات","Settings"))}
                                    if(preferences){
                                        BrandPreferences(themeMode,arabic,{themeMode=themeMode.next()},{arabic=!arabic;notice=null;error=null})
                                        if(stage&&stageIdentity!=null)TextButton(onClick={request{stageIdentity.reauthenticate();notice=tr("تم تأكيد الدخول. جرّب الإجراء تاني.","Sign-in confirmed. Retry the action.")}},enabled=!busy,modifier=Modifier.heightIn(min=48.dp)){Text(tr("تأكيد تسجيل الدخول","Confirm sign-in"))}
                                        TextButton(onClick={api=null;session=null;adult=false;tokenInput="";notice=null;error=null;epoch++;if(stage&&stageIdentity!=null)request{stageIdentity.signOut()}},enabled=!busy,modifier=Modifier.heightIn(min=48.dp)){Text(tr("تبديل/خروج","Switch/sign out"))}
                                        TextButton(onClick={request{session=withContext(Dispatchers.IO){client.me()};epoch++}},enabled=!busy,modifier=Modifier.heightIn(min=48.dp)){Text(tr("تحديث","Refresh"))}
                                        HorizontalDivider()
                                    }
                                    SectionHeading(tr("تعديل الصفحة","Edit profile"),tr("تغييرات الصفحة تتراجع على الخادم المحلي.","Profile changes are reviewed by the local server."))
                                    var name by remember(me.profile.displayName){mutableStateOf(me.profile.displayName)}
                                    var bio by remember(me.profile.bio){mutableStateOf(me.profile.bio)}
                                    var username by remember(me.profile.username){mutableStateOf(me.profile.username)}
                                    OutlinedTextField(name,{if(it.length<=48)name=it},label={Text(tr("اسم العرض","Display name"))},modifier=Modifier.fillMaxWidth(),enabled=!busy)
                                    OutlinedTextField(username,{if(it.length<=24)username=it},label={Text(tr("اسم الحساب","Username"))},modifier=Modifier.fillMaxWidth(),enabled=!busy)
                                    OutlinedTextField(bio,{if(it.length<=160)bio=it},label={Text(tr("نبذة","Bio"))},modifier=Modifier.fillMaxWidth(),enabled=!busy)
                                    Button(colors=brandActionColors(),onClick={request{val value=withContext(Dispatchers.IO){client.updateProfile(me.profile.copy(displayName=name,username=username,bio=bio),WireApi.key())};session=withContext(Dispatchers.IO){client.me()};notice=tr("حالة التعديل: ","Update status: ")+statusText(value)}},enabled=!busy&&name.isNotBlank()&&!me.profilePending,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("طلب مراجعة البروفايل","Request profile review"))}
                                    if(me.profilePending)StateLabel(tr("التعديل قيد المراجعة","Profile change pending review"))
                                    HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
                                    SectionHeading(tr("خصوصية الرسائل","Message privacy"))
                                    Row(horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically,
                                        modifier=Modifier.fillMaxWidth().heightIn(min=48.dp).toggleable(value=me.settings.acceptQuestions,enabled=!busy,role=Role.Switch,
                                            onValueChange={v->request{val result=withContext(Dispatchers.IO){client.updateSettings(me.settings.copy(acceptQuestions=v),WireApi.key())};session=me.copy(settings=result)}})){
                                        Text(tr("استقبال الرسائل","Accept messages"),modifier=Modifier.weight(1f));Switch(me.settings.acceptQuestions,null,enabled=!busy)
                                    }
                                    Row(horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically,
                                        modifier=Modifier.fillMaxWidth().heightIn(min=48.dp).toggleable(value=me.settings.allowAnonymous,enabled=!busy,role=Role.Switch,
                                            onValueChange={v->request{val result=withContext(Dispatchers.IO){client.updateSettings(me.settings.copy(allowAnonymous=v),WireApi.key())};session=me.copy(settings=result)}})){
                                        Text(tr("الأسئلة المجهولة","Anonymous questions"),modifier=Modifier.weight(1f));Switch(me.settings.allowAnonymous,null,enabled=!busy)
                                    }
                                    Row(horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically,
                                        modifier=Modifier.fillMaxWidth().heightIn(min=48.dp).toggleable(value=me.settings.allowGuest&&!stage,enabled=!busy&&!stage,role=Role.Switch,
                                            onValueChange={v->request{val result=withContext(Dispatchers.IO){client.updateSettings(me.settings.copy(allowGuest=v),WireApi.key())};session=me.copy(settings=result)}})){
                                        Text(if(stage)tr("إرسال الضيف غير متاح في التجربة الخاصة","Guest sending unavailable in private staging") else tr("إرسال من المتصفح","Guest browser sending"),modifier=Modifier.weight(1f));Switch(me.settings.allowGuest&&!stage,null,enabled=!busy&&!stage)
                                    }
                                }
                                WireTab.FEED->{
                                    EditorialIntro(tr("من الناس اللي بتتابعهم","From people you follow"),tr("الإجابات العامة المراجعة بس.","Reviewed public answers only."))
                                    var username by remember{mutableStateOf("creator")}
                                    var items by remember{mutableStateOf<Page<PublicAnswer>?>(null)}
                                    OutlinedTextField(username,{if(it.length<=24)username=it},label={Text(tr("اسم حساب للمتابعة","Username to follow"))},modifier=Modifier.fillMaxWidth(),enabled=!busy)
                                    Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                                        Button(colors=brandActionColors(),onClick={request{withContext(Dispatchers.IO){client.follow(username,true,WireApi.key())};items=withContext(Dispatchers.IO){client.feed()}}},enabled=!busy&&username.isNotBlank(),modifier=Modifier.heightIn(min=48.dp)){Text(tr("تابع","Follow"))}
                                        OutlinedButton(onClick={request{withContext(Dispatchers.IO){client.follow(username,false,WireApi.key())};items=withContext(Dispatchers.IO){client.feed()}}},enabled=!busy&&username.isNotBlank(),modifier=Modifier.heightIn(min=48.dp)){Text(tr("إلغاء","Unfollow"))}
                                    }
                                    OutlinedButton(onClick={request{items=withContext(Dispatchers.IO){client.feed()} }},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("حمّل من الخادم","Load from server"))}
                                    val loadedFeed=items
                                    if(loadedFeed==null) EmptyConversation(ConversationIcon.FEED,tr("لم يتم تحميل القائمة","Not loaded"),tr("حمّل من الخادم المحلي لما تكون جاهز.","Load from the local server when ready."))
                                    else if(loadedFeed.items.isEmpty())EmptyConversation(ConversationIcon.FEED,tr("لا توجد إجابات منشورة","No published answers"),tr("المنشور بعد المراجعة هيظهر هنا.","Reviewed public answers appear here."))
                                    loadedFeed?.items?.forEach{p->ConversationSurface{
                                        Text(p.recipient.displayName,style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.Bold)
                                        QuestionInset(tr("السؤال","Question"),p.text)
                                        Text(tr("الرد","Answer"),style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                                        Text(p.answer,style=MaterialTheme.typography.bodyLarge)
                                        Text(tr("تقدير: ","Hearts: ")+p.hearts,style=MaterialTheme.typography.labelMedium)
                                        HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
                                        Row{
                                        TextButton(onClick={request{withContext(Dispatchers.IO){client.react(p.id,"heart",WireApi.key())};items=withContext(Dispatchers.IO){client.feed()}}},enabled=!busy,modifier=Modifier.heightIn(min=48.dp)){Text(tr("تقدير","Heart"))}
                                        TextButton(onClick={request{withContext(Dispatchers.IO){client.report(p.id,"spam",WireApi.key())};items=withContext(Dispatchers.IO){client.feed()}}},enabled=!busy,modifier=Modifier.heightIn(min=48.dp)){Text(tr("بلاغ اختبار","Test report"))}
                                    }}}
                                    loadedFeed?.nextCursor?.let{cursor->OutlinedButton(onClick={request{val more=withContext(Dispatchers.IO){client.feed(cursor)};if(more.nextCursor==cursor)throw ProtocolError();items=items?.let{Page((it.items+more.items).distinctBy{row->row.id},more.nextCursor)}}},enabled=!busy,modifier=Modifier.heightIn(min=48.dp)){Text(tr("المزيد","More"))}}
                                }
                                WireTab.SEND->{
                                    SectionHeading(tr("ابعت سؤال أو مصارحة","Ask or share privately"),tr("الخصوصية اختيارك؛ النشر محتاج موافقة ومراجعة.","Privacy is your choice; publication needs consent and review."))
                                    var recipient by remember{mutableStateOf("")}
                                    var searchInput by remember{mutableStateOf("")}
                                    var searchedPrefix by remember{mutableStateOf("")}
                                    var found by remember{mutableStateOf<Page<PublicIdentity>?>(null)}
                                    var searchInvalid by remember{mutableStateOf(false)}
                                    OutlinedTextField(searchInput,{if(it.length<=25){searchInput=it;searchInvalid=false}},label={Text(tr("ابحث باسم المستخدم","Search by username"))},modifier=Modifier.fillMaxWidth(),enabled=!busy,isError=searchInvalid)
                                    Button(colors=brandActionColors(),enabled=!busy,onClick={
                                        val prefix=runCatching{normalizeHandlePrefix(searchInput)}.getOrNull()
                                        if(prefix==null||prefix.isEmpty()){searchInvalid=true;found=null}else{
                                            found=null;searchedPrefix=prefix;request{found=withContext(Dispatchers.IO){client.discover(prefix)}}
                                        }
                                    },modifier=Modifier.heightIn(min=48.dp)){Text(tr("بحث","Search"))}
                                    if(searchInvalid)LocalStatus(tr("اكتب حرفين إنجليزي أو أكتر.","Enter at least 2 Latin characters, digits or underscores."),true)
                                    found?.let{results->
                                        if(results.items.isEmpty())Text(tr("مفيش حساب مطابق.","No matching accounts."))
                                        results.items.forEach{p->
                                            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                                                Column(Modifier.weight(1f)){Text(p.displayName,fontWeight=FontWeight.Bold);Text("@"+p.username)}
                                                TextButton(onClick={recipient=p.username},enabled=!busy,modifier=Modifier.heightIn(min=48.dp)){Text(tr("اختار","Select"))}
                                            }
                                            HorizontalDivider()
                                        }
                                        results.nextCursor?.let{cursor->OutlinedButton(onClick={request{val more=withContext(Dispatchers.IO){client.discover(searchedPrefix,cursor)};if(more.nextCursor==cursor)throw ProtocolError();found=Page((results.items+more.items).distinctBy{it.username},more.nextCursor)}},enabled=!busy,modifier=Modifier.heightIn(min=48.dp)){Text(tr("المزيد","More"))}}
                                    }
                                    var text by remember{mutableStateOf("")}
                                    var privateMode by remember{mutableStateOf(false)}
                                    var consent by remember{mutableStateOf(false)}
                                    var anonymous by remember{mutableStateOf(true)}
                                    var eventId by remember{mutableStateOf("")}
                                    OutlinedTextField(recipient,{if(it.length<=24)recipient=it},label={Text(tr("حساب المستلم","Recipient username"))},modifier=Modifier.fillMaxWidth(),enabled=!busy)
                                    ModeChoices(privateMode,{privateMode=false;consent=false},{privateMode=true;consent=false;eventId=""},
                                        tr("سؤال ممكن يتنشر","Question · may be published"),tr("مصارحة خاصة","Private confession"),!busy)
                                    Text(if(privateMode)tr("مش للنشر أو للبث؛ قد تمر بمراجعة أمان.","Never public or on a stream; safety review may apply.") else tr("النشر مش تلقائي، ومحتاج اختيار ومراجعة.","Publication is not automatic and requires selection and review."))
                                    OutlinedTextField(text,{if(it.length<=1000)text=it},label={Text(tr("نص اصطناعي فقط","Synthetic text only"))},minLines=3,modifier=Modifier.fillMaxWidth(),enabled=!busy)
                                    Text("${text.length}/1000",style=MaterialTheme.typography.labelSmall)
                                    if(text.isBlank()) TextButton(onClick={text=if(privateMode)tr("حبيت أقولك حاجة كويسة.","I wanted to tell you something kind.") else tr("إيه أكتر حاجة اتعلمتها السنة دي؟","What did you learn most this year?")},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("استخدم اقتراح قابل للتعديل","Use an editable suggestion"))}
                                    ConsentRow(anonymous,{anonymous=it},tr("اسمي مش هيظهر لصاحب الصفحة","Hide my name from the recipient"),!busy)
                                    if(!privateMode){
                                        ConsentRow(consent,{consent=it},tr("أوافق على إمكانية النشر بعد المراجعة","Consent to possible reviewed publication"),!busy)
                                        OutlinedTextField(eventId,{if(it.length<=100)eventId=it},label={Text(tr("رقم جلسة اختياري","Optional session ID"))},modifier=Modifier.fillMaxWidth(),enabled=!busy)
                                    }
                                    Button(colors=brandActionColors(),onClick={request{
                                        val draft=QuestionDraft(recipient,text,if(privateMode)Kind.CONFESSION else Kind.QUESTION,if(privateMode)Visibility.PRIVATE else Visibility.PUBLIC,anonymous,!privateMode&&consent,eventId.ifBlank{null})
                                        withContext(Dispatchers.IO){client.submit(draft,WireApi.key())}
                                        notice=tr("الخادم استلم الطلب. وصول الرسالة مش مؤكد.","Server accepted the submission. Delivery is not confirmed.");text="";consent=false
                                    }},enabled=!busy&&recipient.isNotBlank()&&text.isNotBlank()&&(privateMode||consent),modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){
                                        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
                                            ConversationGlyph(ConversationIcon.SEND);Text(if(stage)tr("إرسال للتجربة الخاصة","Submit for private testing")else tr("إرسال إلى المختبر المحلي","Send to local lab"))
                                        }
                                    }
                                }
                                WireTab.INBOX->{
                                    SectionHeading(tr("رسائلك","Your inbox"),tr("الرسائل الخاصة لا تتحول لمنشور عام.","Private messages never become public."))
                                    var items by remember{mutableStateOf<Page<InboxItem>?>(null)}
                                    var privateOnly by remember{mutableStateOf(false)}
                                    OutlinedButton(onClick={request{items=withContext(Dispatchers.IO){client.inbox()}}},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("حمّل الصندوق","Load inbox"))}
                                    ModeChoices(privateOnly,{privateOnly=false},{privateOnly=true},
                                        tr("أسئلة ممكن تتنشر","Questions · may be published"),tr("مصارحات خاصة • مش للنشر","Private confessions"),!busy)
                                    Text(if(privateOnly)tr("مش بتظهر في البروفايل أو البث.","Never appears on profiles or broadcasts.") else tr("النشر محتاج طلب منك ومراجعة المنصة.","Publication requires your request and moderation."))
                                    val shown=items?.items?.filter{(it.visibility=="private")==privateOnly}
                                    if(shown==null)EmptyConversation(ConversationIcon.INBOX,tr("لم يتم التحميل","Not loaded"),tr("اضغط حمّل الصندوق.","Tap Load inbox."))
                                    else if(shown.isEmpty())EmptyConversation(ConversationIcon.INBOX,tr("لا توجد رسائل في الصفحة المحمّلة","No messages in loaded page"),tr("جرّب تغيير نوع الرسائل أو تحميل المزيد لو متاح.","Try another filter or load more if available."))
                                    shown?.forEach{m->key(m.id){
                                        var answer by remember{mutableStateOf("")}
                                        var confirm by remember{mutableStateOf(false)}
                                        ConversationSurface{
                                        StateLabel(if(m.visibility=="private")tr("خاص • لا يظهر للعلن","Private • never public")else tr("سؤال ممكن يتنشر","Public-permitted question"))
                                        if(m.text==null)LocalStatus(tr("محجوز للمراجعة","Held for review"),true)
                                        else QuestionInset(m.sender?.displayName?:tr("بدون اسم","Anonymous"),m.text.orEmpty())
                                        StateLabel(statusText(m.status),positive=m.status=="published",held=m.text==null)
                                        if(m.visibility=="public"&&m.kind=="question"&&m.consentToPublic&&m.status=="pending"&&m.text!=null){
                                            OutlinedTextField(answer,{if(it.length<=1000)answer=it},label={Text(tr("إجابة للنشر","Public answer"))},modifier=Modifier.fillMaxWidth(),enabled=!busy)
                                            if(answer.isNotBlank()){
                                                Text(tr("معاينة محلية قبل طلب النشر","Local preview before review"),style=MaterialTheme.typography.labelMedium)
                                                Text(m.text.orEmpty(),fontWeight=FontWeight.SemiBold);Text(answer)
                                            }
                                            ConsentRow(confirm,{confirm=it},tr("أطلب نشر السؤال وإجابتي بعد المراجعة","Request publication of this question and answer after review"),!busy)
                                            Button(colors=brandActionColors(),onClick={request{val result=withContext(Dispatchers.IO){client.publish(m.id,answer,confirm,WireApi.key())};notice=statusText(result.status);items=withContext(Dispatchers.IO){client.inbox()}}},enabled=!busy&&confirm&&answer.isNotBlank(),modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("اطلب مراجعة","Request review"))}
                                        }
                                        var blockConfirm by remember{mutableStateOf(false)}
                                        Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                                            OutlinedButton(onClick={request{withContext(Dispatchers.IO){client.reject(m.id,WireApi.key())};items=withContext(Dispatchers.IO){client.inbox()}}},enabled=!busy,modifier=Modifier.weight(1f).heightIn(min=48.dp),contentPadding=PaddingValues(6.dp)){Text(tr("رفض","Decline"))}
                                            OutlinedButton(onClick={blockConfirm=true},enabled=!busy,modifier=Modifier.weight(1f).heightIn(min=48.dp),contentPadding=PaddingValues(6.dp)){Text(tr("حظر المرسل التجريبي","Block fixture sender"))}
                                        }
                                        if(blockConfirm)AlertDialog(onDismissRequest={blockConfirm=false},title={Text(tr("حظر المرسل؟","Block sender?"))},
                                            text={Text(tr("مش هنكشف اسمه؛ الحظر بيتأكد من الخادم.","The sender is not revealed; the server confirms the block."))},
                                            confirmButton={TextButton(modifier=Modifier.heightIn(min=48.dp),onClick={blockConfirm=false;request{withContext(Dispatchers.IO){client.blockSender(m.id,WireApi.key())};items=withContext(Dispatchers.IO){client.inbox()}}}){Text(tr("حظر","Block"))}},
                                            dismissButton={TextButton(onClick={blockConfirm=false},modifier=Modifier.heightIn(min=48.dp)){Text(tr("إلغاء","Cancel"))}})
                                    }}}
                                    items?.nextCursor?.let{cursor->OutlinedButton(onClick={request{val more=withContext(Dispatchers.IO){client.inbox(cursor)};if(more.nextCursor==cursor)throw ProtocolError();items=items?.let{Page((it.items+more.items).distinctBy{row->row.id},more.nextCursor)}}},enabled=!busy,modifier=Modifier.heightIn(min=48.dp)){Text(tr("المزيد","More"))}}
                                }
                                WireTab.EVENTS->{
                                    EditorialIntro(tr("غرفة الأسئلة","Creator room"),tr("السؤال مش بيظهر إلا بعد طلبك ومراجعة المنصة.","Display requires your request and platform review."))
                                    var events by remember{mutableStateOf<Page<Event>?>(null)}
                                    var selected by remember{mutableStateOf<Event?>(null)}
                                    var queue by remember{mutableStateOf<Queue?>(null)}
                                    var overlay by remember{mutableStateOf<Overlay?>(null)}
                                    var title by remember{mutableStateOf("")}
                                    OutlinedTextField(title,{if(it.length<=80)title=it},label={Text(tr("عنوان الجلسة","Session title"))},modifier=Modifier.fillMaxWidth(),enabled=!busy)
                                    Button(colors=brandActionColors(),onClick={request{selected=withContext(Dispatchers.IO){client.createEvent(title,WireApi.key())};events=withContext(Dispatchers.IO){client.events()};title="";queue=null;overlay=null}},enabled=!busy&&title.isNotBlank(),modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("جلسة جديدة","New session"))}
                                    OutlinedButton(onClick={request{events=withContext(Dispatchers.IO){client.events()}}},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("حمّل الجلسات","Load sessions"))}
                                    events?.items?.forEach{e->OutlinedButton(onClick={selected=e;queue=null;overlay=null},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(e.title+" • "+if(e.active)tr("مفتوحة","Open")else tr("مقفولة","Closed"))}}
                                    selected?.let{e->
                                        SectionHeading(e.title)
                                        StateLabel(if(e.active)tr("جلسة مفتوحة","Session open")else tr("جلسة مقفولة","Session closed"),positive=e.active)
                                        Text(e.id,style=MaterialTheme.typography.labelSmall)
                                        if(e.active){
                                            OutlinedButton(onClick={request{queue=withContext(Dispatchers.IO){client.queue(e.id)}}},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("حمّل الأسئلة","Load queue"))}
                                            queue?.page?.items?.forEach{q->Text(q.message.text?:tr("محجوز","Held"));Text(statusText(q.eventState))
                                                if(q.eventState=="pending")OutlinedButton(onClick={request{withContext(Dispatchers.IO){client.eventDecision(e.id,q.message.id,"approve",false,WireApi.key())};queue=withContext(Dispatchers.IO){client.queue(e.id)} }},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("جهّز للمراجعة","Approve candidate"))}
                                                if(q.eventState=="approved")Button(colors=brandActionColors(),onClick={request{withContext(Dispatchers.IO){client.eventDecision(e.id,q.message.id,"publish",true,WireApi.key())};queue=withContext(Dispatchers.IO){client.queue(e.id)}}},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("اطلب مراجعة العرض العام","Request public display review"))}
                                                if(q.eventState!="rejected")OutlinedButton(onClick={overlay=null;request{withContext(Dispatchers.IO){client.eventDecision(e.id,q.message.id,"reject",false,WireApi.key())};queue=withContext(Dispatchers.IO){client.queue(e.id)}}},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("رفض سؤال الجلسة","Reject event question"))}
                                            }
                                            // Do not retain a stale overlay on a failed refresh/hide.
                                            OutlinedButton(onClick={overlay=null;request{overlay=withContext(Dispatchers.IO){client.overlay(e.publicSlug,authenticated=stage)}}},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("تحقق من الـOverlay الآن","Check overlay now"))}
                                            OutlinedButton(onClick={overlay=null;request{withContext(Dispatchers.IO){client.hideEvent(e.id,false,WireApi.key())};notice=tr("الخادم أكد الإخفاء","Server confirmed hide")}},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("إخفاء العرض","Hide display"))}
                                            OutlinedButton(onClick={overlay=null;request{withContext(Dispatchers.IO){client.hideEvent(e.id,true,WireApi.key())};selected=e.copy(active=false);queue=null;events=withContext(Dispatchers.IO){client.events()}}},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("إغلاق الجلسة","Close session"))}
                                        }
                                        SectionHeading(tr("معاينة العرض","Display preview"),tr("آخر فحص، مش بث مباشر.","Last checked preview, not a live broadcast"))
                                        if(overlay?.text==null)EmptyConversation(ConversationIcon.LIVE,tr("فارغة أو غير متحققة","Blank or unverified"),tr("تحقق من المعاينة على الخادم المحلي.","Check the preview on the local server."))
                                        else Surface(color=MaterialTheme.colorScheme.inverseSurface,shape=RoundedCornerShape(8.dp)){
                                            Text(overlay?.text.orEmpty(),style=MaterialTheme.typography.titleMedium,color=MaterialTheme.colorScheme.inverseOnSurface,modifier=Modifier.fillMaxWidth().padding(18.dp))
                                        }
                                    }
                                }
                                WireTab.SAFETY->{
                                    // Only the authenticated member's own /me routes; no target user selector.
                                    if(me.role!="admin") RecipientSafetyScreen(client,arabic,busy,::request){notice=it}
                                }
                                WireTab.REVIEW->{
                                    var cases by remember{mutableStateOf<Page<ReviewCase>?>(null)}
                                    OutlinedButton(onClick={request{cases=withContext(Dispatchers.IO){client.moderation()}}},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("حمّل المراجعات","Load reviews"))}
                                    if(cases==null)Text(tr("لم يتم التحميل","Not loaded"))
                                    cases?.items?.forEach{case->HorizontalDivider();Text(caseText(case.kind)+" / "+case.priority);val preview=case.preview;preview?.visibility?.let{v->StateLabel(if(v=="private")tr("خاص • لا يظهر للعلن","Private • never public") else tr("سؤال ممكن يتنشر","Public-permitted question"))};Text(preview?.text?:tr("لا توجد معاينة سؤال","No question preview"));preview?.answer?.let{Text(it)};preview?.eventTitle?.let{Text(it)}
                                        preview?.username?.let{Text("@"+it)};preview?.displayName?.let{Text(it)};preview?.bio?.let{Text(it)};preview?.avatar?.let{Text(it)}
                                        if(case.kind!="report"&&preview!=null&&(case.kind!="profile"||preview.displayName!=null))Button(colors=brandActionColors(),onClick={request{withContext(Dispatchers.IO){client.moderate(case.id,"approve",WireApi.key())};cases=withContext(Dispatchers.IO){client.moderation()}}},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("موافقة تجريبية بعد المراجعة","Test approve after review"))}
                                        OutlinedButton(onClick={request{withContext(Dispatchers.IO){client.moderate(case.id,"reject",WireApi.key())};cases=withContext(Dispatchers.IO){client.moderation()}}},enabled=!busy,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(tr("رفض","Reject"))}
                                    }
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                }
            }
        }
    }
}
