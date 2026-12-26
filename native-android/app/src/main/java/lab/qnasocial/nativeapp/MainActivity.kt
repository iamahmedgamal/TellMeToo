package lab.qnasocial.nativeapp

import android.os.Bundle
import android.content.Intent
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.selection.selectable
import androidx.compose.ui.semantics.Role
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import lab.qnasocial.core.LabStore
import java.time.Clock
import java.util.UUID

private val Paper = Color(0xFFF8F5F0)
private val Ink = Color(0xFF242721)
private val Petrol = Color(0xFF225C51)
private val Line = Color(0xFFD6DAD2)
private val Day = lightColorScheme(primary=Petrol,onPrimary=Color.White,background=Paper,
    surface=Color(0xFFFFFCF8),onSurface=Ink,onBackground=Ink,outline=Line,
    secondary=Color(0xFF70502E),error=Color(0xFF9A2631))
private val Night = darkColorScheme(primary=Color(0xFF98D6C3),onPrimary=Color(0xFF123A30),
    background=Color(0xFF151A18),surface=Color(0xFF202923),onSurface=Color(0xFFECEFE7),
    onBackground=Color(0xFFECEFE7),outline=Color(0xFF59655C),error=Color(0xFFFFA9AA))

class MainActivity : ComponentActivity() {
    // Retained for this Activity only. Deliberately no real identity or private content persisted.
    private val domain = LabStore(Clock.systemUTC())
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { LabApp(domain) }
    }
}

private data class Copy(val ar:Boolean) { fun t(a:String,b:String)=if(ar)a else b }
private enum class Tab { FEED, INBOX, CREATE, PROFILE }
private fun tabsFor(actor:String)=when(actor){
    LabStore.RECEIVER -> listOf(Tab.INBOX,Tab.FEED,Tab.CREATE,Tab.PROFILE)
    LabStore.MODERATOR -> listOf(Tab.INBOX,Tab.PROFILE)
    else -> listOf(Tab.FEED,Tab.INBOX,Tab.CREATE,Tab.PROFILE)
}
private fun initialTab(actor:String)=if(actor==LabStore.VISITOR)Tab.FEED else Tab.INBOX
private fun Copy.title(tab:Tab)=when(tab){
    Tab.FEED->t("المتابَعون","Following")
    Tab.INBOX->t("الصندوق","Inbox")
    Tab.CREATE->t("اللايف","Live")
    Tab.PROFILE->t("حسابي","Profile")
}
private fun Copy.role(role:String)=when(role){
    LabStore.RECEIVER->t("صاحب الصفحة","Creator")
    LabStore.VISITOR->t("مرسل تجريبي","Test sender")
    else->t("مشرف تجريبي","Test moderator")
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable private fun LabApp(store:LabStore){
    var arabic by rememberSaveable { mutableStateOf(true) }
    var dark by rememberSaveable { mutableStateOf(false) }
    var actor by remember { mutableStateOf<String?>(null) }
    var accepted by remember { mutableStateOf(false) }
    var tab by remember { mutableStateOf(Tab.FEED) }
    var epoch by remember { mutableIntStateOf(0) }
    var error by remember { mutableStateOf<String?>(null) }
    val c=Copy(arabic)
    val context=LocalContext.current
    val change:(()->Unit)->Unit={ action->
        try { action(); epoch++; error=null }
        catch(e:IllegalArgumentException){ error=errorText(c,e.message) }
    }
    CompositionLocalProvider(LocalLayoutDirection provides if(arabic) LayoutDirection.Rtl else LayoutDirection.Ltr){
        MaterialTheme(colorScheme=if(dark) Night else Day) {
            Surface(modifier=Modifier.fillMaxSize(),color=MaterialTheme.colorScheme.background){
                if(actor==null || !accepted){
                    Column(Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(24.dp),verticalArrangement=Arrangement.spacedBy(18.dp)) {
                        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
                            Text("Q&A / LAB",style=MaterialTheme.typography.labelLarge,fontWeight=FontWeight.Black)
                            TextButton(onClick={arabic=!arabic},modifier=Modifier.heightIn(min=48.dp).widthIn(min=80.dp).semantics { contentDescription=c.t("Switch to English","التبديل للعربية") }){Text(c.t("English","العربية"))}
                        }
                        Spacer(Modifier.height(12.dp))
                        Text(c.t("اسأل براحتك.","Ask freely."),style=MaterialTheme.typography.headlineLarge,fontWeight=FontWeight.Bold)
                        Text(c.t("الأسئلة العامة منفصلة عن المصارحات الخاصة. اللي خاص يفضل خاص.","Public questions and private confessions stay separate."),style=MaterialTheme.typography.bodyLarge)
                        HorizontalDivider()
                        Text(c.t("مختبر داخلي فقط. الأدوار في هذه الصفحة اصطناعية ومخزنة محلياً.","Internal lab only. Roles on this screen are synthetic and local."),style=MaterialTheme.typography.bodyMedium)
                        if(BuildConfig.DEBUG) OutlinedButton(onClick={context.startActivity(Intent().setClassName(context,"lab.qnasocial.nativeapp.DebugWireActivity"))},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(c.t("اختبار الخادم المحلي الحقيقي","Test real local backend"))}
                        ConsentRow(accepted,{accepted=it; if(!it) actor=null},c.t("أنا 18 سنة أو أكبر، وموافق على تجربة البيانات الاصطناعية.","I am 18 or older and agree to test synthetic data."))
                        listOf(LabStore.RECEIVER,LabStore.VISITOR,LabStore.MODERATOR).forEach { role ->
                            val enter:()->Unit={store.confirmAdult(role,true);actor=role;accepted=true;tab=initialTab(role);epoch++}
                            if(role==LabStore.RECEIVER) FullButton(c.t("ابدأ كصاحب صفحة","Start as creator"),accepted,enter)
                            else Secondary(c.role(role),accepted,enter)
                        }
                    }
                } else {
                    val user=actor!!
                    Scaffold(
                        containerColor=MaterialTheme.colorScheme.background,
                        topBar={ Column {
                            TopAppBar(title={Column {Text(c.title(tab),fontWeight=FontWeight.Bold);Text(c.role(user),style=MaterialTheme.typography.labelSmall)}},
                                actions={TextButton(onClick={arabic=!arabic},modifier=Modifier.heightIn(min=48.dp).widthIn(min=80.dp).semantics { contentDescription=c.t("Switch to English","التبديل للعربية") }){Text(c.t("English","العربية"))}; TextButton(onClick={dark=!dark}){Text(c.t(if(dark)"فاتح" else "داكن",if(dark)"Light" else "Dark"))}},
                                colors=TopAppBarDefaults.topAppBarColors(containerColor=MaterialTheme.colorScheme.background))
                            Text(c.t("نسخة داخلية • بيانات اصطناعية فقط","Internal lab • synthetic data only"),
                                modifier=Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.secondaryContainer).padding(horizontal=16.dp,vertical=8.dp),
                                style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.onSecondaryContainer)
                        }},
                        bottomBar={NavigationBar {
                            tabsFor(user).forEach { item->
                                NavigationBarItem(selected=tab==item,onClick={tab=item;error=null},
                                    icon={Text(when(item){Tab.FEED->"01";Tab.INBOX->"02";Tab.CREATE->"03";Tab.PROFILE->"04"},fontWeight=FontWeight.SemiBold)},
                                    label={Text(c.title(item),maxLines=2)})
                            }
                        }}
                    ){ insets->
                        Column(Modifier.fillMaxSize().padding(insets).verticalScroll(key(user,tab) { rememberScrollState() }).padding(horizontal=16.dp,vertical=16.dp),
                            verticalArrangement=Arrangement.spacedBy(16.dp)){
                            error?.let{Text(it,color=MaterialTheme.colorScheme.error)}
                            // epoch invalidates observable projection after synchronous demo-domain mutations.
                            val version=epoch
                            key(user,tab){
                                when(tab){
                                    Tab.FEED -> FeedScreen(store,user,c,version,change)
                                    Tab.INBOX -> if(user==LabStore.MODERATOR) ModerationScreen(store,c,version,change) else InboxScreen(store,user,c,version,change)
                                    Tab.CREATE -> CreatorScreen(store,user,c,version,change)
                                    Tab.PROFILE -> ProfileScreen(store,user,c,version,change) {
                                        store.confirmAdult(user,false);actor=null;accepted=false;error=null
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun errorText(c:Copy,code:String?)=when(code){
    "age_required"->c.t("أكد إنك أكبر من 18 سنة.","Confirm you are 18 or older.")
    "rate_limit"->c.t("وصلت للحد التجريبي. جرّب بعد شوية.","Test rate limit reached. Try again later.")
    "event_closed"->c.t("الجلسة مقفولة.","The session is closed.")
    "invalid_answer","invalid_input","invalid_profile","invalid_reaction"->c.t("راجع النص والطول؛ الروابط وبيانات التواصل غير مسموح بها.","Check the text and length; links and contact details are not allowed.")
    else->c.t("الإجراء غير متاح في الحالة دي.","That action isn't available in this state.")
}
@Composable internal fun ConsentRow(checked:Boolean,onChange:(Boolean)->Unit,label:String,enabled:Boolean=true){
    Row(Modifier.fillMaxWidth().heightIn(min=48.dp).toggleable(value=checked,enabled=enabled,role=Role.Checkbox,onValueChange=onChange),
        verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
        Checkbox(checked=checked,onCheckedChange=null,enabled=enabled)
        Text(label,modifier=Modifier.weight(1f).padding(vertical=6.dp))
    }
}
@Composable private fun Head(text:String,detail:String){
    Column(verticalArrangement=Arrangement.spacedBy(6.dp)){Text(text,style=MaterialTheme.typography.headlineSmall,fontWeight=FontWeight.Bold);Text(detail,style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)}
}
@Composable private fun Panel(content:@Composable ColumnScope.()->Unit){
    Surface(modifier=Modifier.fillMaxWidth(),shape=MaterialTheme.shapes.medium,border=BorderStroke(1.dp,MaterialTheme.colorScheme.outline),color=MaterialTheme.colorScheme.surface){
        Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(10.dp),content=content)
    }
}
@Composable private fun FullButton(text:String,enabled:Boolean=true,onClick:()->Unit){
    Button(onClick=onClick,enabled=enabled,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(text)}
}
@Composable private fun Secondary(text:String,enabled:Boolean=true,onClick:()->Unit){
    OutlinedButton(onClick=onClick,enabled=enabled,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(text)}
}
@Composable private fun FeedScreen(store:LabStore,actor:String,c:Copy,version:Int,change:(()->Unit)->Unit){
    val feed=remember(actor,version){store.feed(actor)}
    Head(c.t("من الناس اللي بتتابعهم","From people you follow"),c.t("هنا الإجابات العامة اللي اتراجعت واتنشرت فقط.","Only reviewed, published answers appear here."))
    if(actor!=LabStore.RECEIVER && actor!=LabStore.MODERATOR){
        Panel {
            Text(c.t("صفحة تجريبية: Studio","Synthetic profile: Studio"),fontWeight=FontWeight.SemiBold)
            val following=store.following(actor,LabStore.RECEIVER)
            Secondary(c.t(if(following)"إلغاء المتابعة" else "متابعة",if(following)"Unfollow" else "Follow")){change{store.follow(actor,LabStore.RECEIVER,!following)}}
        }
        ComposeQuestion(store,actor,c,change)
    }
    if(feed.isEmpty()) Text(c.t("لسه مفيش إجابات عامة من اللي بتتابعهم.","No public answers from followed profiles yet."))
    feed.forEach { p->
        Panel {
            Text(p.recipientDisplayName,style=MaterialTheme.typography.labelMedium)
            Text(p.senderDisplayName?:c.t("سؤال بدون اسم","Anonymous question"),style=MaterialTheme.typography.labelSmall)
            Text(p.text,style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.SemiBold)
            Text(p.answer)
            Text(c.t("تقدير","Hearts")+" "+p.hearts+"   "+c.t("دعم","Support")+" "+p.support)
            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                TextButton(onClick={change{store.react(actor,p.id,"heart")}}){Text(c.t("تقدير","Heart"))}
                TextButton(onClick={change{store.react(actor,p.id,"none")}}){Text(c.t("إزالة","Remove"))}
                TextButton(onClick={change{store.report(actor,p.id,"synthetic report")}}){Text(c.t("بلاغ","Report"))}
            }
        }
    }
}
@Composable private fun ComposeQuestion(store:LabStore,actor:String,c:Copy,change:(()->Unit)->Unit,eventId:String?=null){
    var privateMode by remember { mutableStateOf(false) }
    var text by remember { mutableStateOf("") }
    var consent by remember { mutableStateOf(false) }
    var anonymous by remember { mutableStateOf(true) }
    var sent by remember { mutableStateOf(false) }
    Panel {
        Text(c.t(if(eventId==null)"ابعت لـ Studio" else "اسأل في الجلسة",if(eventId==null)"Message Studio" else "Ask in the session"),fontWeight=FontWeight.SemiBold)
        if(eventId==null) {
            Column(verticalArrangement=Arrangement.spacedBy(4.dp)){
                FilterChip(selected=!privateMode,onClick={privateMode=false;consent=false;sent=false},label={Text(c.t("سؤال ممكن يتنشر","Question · may be published"))},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp))
                FilterChip(selected=privateMode,onClick={privateMode=true;consent=false;sent=false},label={Text(c.t("مصارحة خاصة","Private confession"))},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp))
            }
        }
        Text(if(privateMode)c.t("المصارحة لا تظهر في البروفايل أو البث. المراجعة اللازمة للأمان قد تؤخر وصولها.","Confessions never appear on profiles or broadcasts. Safety review may delay delivery.")
            else c.t("السؤال ممكن يتنشر بعد اختيار صاحب الصفحة ومراجعة المنصة.","May be published after the owner chooses and the platform reviews."))
        OutlinedTextField(value=text,onValueChange={if(it.length<=1000){text=it;sent=false}},label={Text(c.t("اكتب نص تجريبي","Synthetic text only"))},minLines=3,maxLines=6,modifier=Modifier.fillMaxWidth())
        Text("${text.length}/1000",style=MaterialTheme.typography.labelSmall)
        if(text.isBlank()&&!sent){
            Text(c.t("ممكن تبدأ بسؤال","Need a starting point?"),style=MaterialTheme.typography.labelMedium)
            TextButton(onClick={text=if(privateMode)c.t("حبيت أقولك حاجة كويسة.","I wanted to tell you something kind.") else c.t("إيه أكتر حاجة اتعلمتها السنة دي؟","What did you learn most this year?")},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){
                Text(c.t("استخدم اقتراح قابل للتعديل","Use an editable suggestion"))
            }
        }
        ConsentRow(anonymous,{anonymous=it},c.t("اسمي مش هيظهر لصاحب الصفحة","Hide my name from the recipient"))
        if(!privateMode) ConsentRow(consent,{consent=it},c.t("موافق إن السؤال ممكن يتنشر بعد المراجعة","I consent to possible publication after review"))
        FullButton(c.t("إرسال تجريبي","Test submit"),text.isNotBlank()&&(privateMode||consent)){
            change{
                store.submit(actor,LabStore.RECEIVER,text,if(privateMode)LabStore.Kind.CONFESSION else LabStore.Kind.QUESTION,
                    if(privateMode)LabStore.Visibility.PRIVATE else LabStore.Visibility.PUBLIC,anonymous,!privateMode&&consent,eventId,UUID.randomUUID().toString())
                text="";consent=false;sent=true
            }
        }
        if(sent) Text(c.t("اتسجل في المختبر. ده مش إرسال عبر الإنترنت.","Recorded in the lab, not sent online."))
    }
}
@Composable private fun InboxScreen(store:LabStore,actor:String,c:Copy,version:Int,change:(()->Unit)->Unit){
    var privateOnly by remember{mutableStateOf(false)}
    val list=remember(actor,version,privateOnly){store.inbox(actor).filter{(it.visibility==LabStore.Visibility.PRIVATE)==privateOnly}}
    Head(c.t("رسائلك مش كلها للنشر","Not every message is for sharing"),c.t("افتح الصندوق المناسب. اللي خاص لا يتحول إلى منشور عام.","Private items never turn into public posts."))
    Column(verticalArrangement=Arrangement.spacedBy(4.dp)){
        FilterChip(selected=!privateOnly,onClick={privateOnly=false},label={Text(c.t("أسئلة ممكن تتنشر","Questions · may be published"))},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp))
        FilterChip(selected=privateOnly,onClick={privateOnly=true},label={Text(c.t("مصارحات خاصة • مش للنشر","Private confessions"))},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp))
    }
    Text(if(privateOnly)c.t("المصارحات لا تظهر للناس أو في البث؛ قد تمر بمراجعة أمان.","Confessions never appear publicly or on a stream; safety review may apply.") else c.t("مش منشورة تلقائيًا. أنت تختار السؤال، والمنصة تراجع طلب النشر.","Never published automatically. You choose the question; moderation reviews the request."),style=MaterialTheme.typography.bodyMedium)
    if(list.isEmpty()) Text(if(privateOnly)c.t("لسه مفيش مصارحات خاصة.","No private confessions yet.") else c.t("لسه مفيش أسئلة في الصندوق.","No questions in your inbox yet."))
    list.forEach { item -> key(item.id){
        var answer by remember { mutableStateOf("") }
        var confirmed by remember { mutableStateOf(false) }
        var confirmBlock by remember { mutableStateOf(false) }
        Panel {
            Text(if(item.visibility==LabStore.Visibility.PRIVATE)c.t("خاص • لا يظهر للعلن","Private • never public") else c.t("سؤال عام","Public question"),style=MaterialTheme.typography.labelMedium,fontWeight=FontWeight.SemiBold)
            Text(item.displaySender?:c.t("بدون اسم","Anonymous"))
            if(!item.screened) Text(c.t("النص محجوز للمراجعة","Text held for safety review"),color=MaterialTheme.colorScheme.error)
            else Text(item.text,style=MaterialTheme.typography.bodyLarge)
            Text(when{
                !item.screened -> c.t("قيد فحص الأمان","Held")
                item.review==LabStore.Review.REQUESTED -> c.t("طلب النشر قيد المراجعة","Publication under review")
                item.status==LabStore.Status.PUBLISHED -> c.t("منشور","Published")
                item.status==LabStore.Status.REJECTED -> c.t("مرفوض","Rejected")
                else -> c.t("مستلم","Received")
            },style=MaterialTheme.typography.labelMedium)
            if(item.kind==LabStore.Kind.QUESTION&&item.visibility==LabStore.Visibility.PUBLIC&&item.consentToPublic&&item.screened&&item.status==LabStore.Status.PENDING&&item.review==LabStore.Review.NONE){
                OutlinedTextField(answer,{if(it.length<=1000)answer=it},label={Text(c.t("إجابة للنشر العام","Answer for publication"))},modifier=Modifier.fillMaxWidth(),minLines=2)
                if(answer.isNotBlank()){
                    HorizontalDivider()
                    Text(c.t("معاينة محلية قبل طلب النشر","Local preview before review"),style=MaterialTheme.typography.labelMedium)
                    Text(item.text,fontWeight=FontWeight.SemiBold)
                    Text(answer)
                    HorizontalDivider()
                }
                ConsentRow(confirmed,{confirmed=it},c.t("أطلب نشر السؤال وإجابتي بعد المراجعة","Request publication of this question and answer after review"))
                FullButton(c.t("اطلب مراجعة النشر","Request publication"),answer.isNotBlank()&&confirmed){change{store.requestPublish(actor,item.id,answer,confirmed);answer="";confirmed=false}}
            }
            if(item.status==LabStore.Status.PENDING){
                Secondary(c.t("رفض","Decline")){change{store.reject(actor,item.id)}}
                Secondary(c.t("بلاغ","Report")){change{store.report(actor,item.id,"synthetic report")}}
                Secondary(c.t("حظر المرسل","Block sender")){confirmBlock=true}
            }
        }
        if(confirmBlock) AlertDialog(onDismissRequest={confirmBlock=false},title={Text(c.t("حظر المرسل؟","Block sender?"))},text={Text(c.t("هتتخفى الرسائل السابقة من المرسل ده، من غير كشف اسمه.","Prior content from this sender is hidden without revealing identity."))},
            confirmButton={TextButton(onClick={change{store.blockMessageSender(actor,item.id)};confirmBlock=false}){Text(c.t("حظر","Block"))}},dismissButton={TextButton(onClick={confirmBlock=false}){Text(c.t("إلغاء","Cancel"))}})
    }}
}
@Composable private fun ModerationScreen(store:LabStore,c:Copy,version:Int,change:(()->Unit)->Unit){
    val reviews=remember(version){store.reviewQueue(LabStore.MODERATOR)}
    val live=remember(version){store.liveReviewQueue(LabStore.MODERATOR)}
    Head(c.t("مراجعة داخلية","Internal moderation"),c.t("دور مشرف منفصل؛ راجع بيانات اختبار فقط. لا صلاحيات إنتاج.","Separate synthetic reviewer. No production permissions."))
    if(reviews.isEmpty()&&live.isEmpty())Text(c.t("مفيش عناصر للمراجعة.","Queue empty."))
    reviews.forEach { r->Panel {
        Text(if(r.intake)c.t("فحص استقبال","Intake review") else c.t("مراجعة نشر","Publication review"),fontWeight=FontWeight.Bold)
        Text(r.text);if(!r.intake)Text(r.proposedAnswer)
        FullButton(c.t("موافقة بعد التحقق","Approve after review")){change{store.review(LabStore.MODERATOR,r.id,true)}}
        Secondary(c.t("رفض","Reject")){change{store.review(LabStore.MODERATOR,r.id,false)}}
    }}
    live.forEach{r->Panel{
        Text(c.t("مراجعة سؤال لايف","Live question review"));Text(r.text)
        FullButton(c.t("السؤال صالح للعرض","Approve for display")){change{store.approveLive(LabStore.MODERATOR,r.id)}}
        Secondary(c.t("رفض سؤال اللايف","Reject live question")){change{store.rejectLive(LabStore.MODERATOR,r.id)}}
    }}
}
@Composable private fun CreatorScreen(store:LabStore,actor:String,c:Copy,version:Int,change:(()->Unit)->Unit){
    if(actor==LabStore.VISITOR){
        var eventId by remember{mutableStateOf("")}
        Head(c.t("اسأل في جلسة","Ask in a session"),c.t("استخدم رقم جلسة تجريبية من صاحب الصفحة.","Use a synthetic session ID from the creator."))
        OutlinedTextField(eventId,{eventId=it},label={Text(c.t("رقم الجلسة","Session ID"))},modifier=Modifier.fillMaxWidth())
        if(eventId.isNotBlank()) ComposeQuestion(store,actor,c,change,eventId.trim())
        return
    }
    if(actor==LabStore.MODERATOR){ModerationScreen(store,c,version,change);return}
    var title by remember{mutableStateOf("")}
    val events=remember(actor,version){store.events(actor)}
    Head(c.t("جهز حلقتك","Prepare your session"),c.t("الأسئلة العامة المراجعة فقط، ومفيش بث حقيقي في المختبر.","Reviewed public questions only. No real broadcast in this lab."))
    OutlinedTextField(title,{if(it.length<=80)title=it},label={Text(c.t("عنوان الجلسة","Session title"))},modifier=Modifier.fillMaxWidth())
    FullButton(c.t("جلسة تجريبية جديدة","New test session"),title.isNotBlank()){change{store.createEvent(actor,title);title=""}}
    events.forEach{e->key(e.id){
        var selected by remember{mutableStateOf<String?>(null)}
        val context=LocalContext.current
        val queue=remember(version,e.id){store.liveQueue(actor,e.id)}
        val overlay=remember(version,e.id){store.overlay(e.id)}
        Panel {
            Text(e.title,style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold)
            Text(if(e.open)c.t("مفتوحة","Open") else c.t("مقفولة","Closed"))
            if(e.open){
                Secondary(c.t("انسخ رقم الاختبار","Copy synthetic ID")){
                    val clipboard=context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    clipboard.setPrimaryClip(ClipData.newPlainText("Synthetic session",e.id))
                }
                Text(e.id,style=MaterialTheme.typography.labelSmall)
                Text(c.t("أسئلة وافق عليها المشرف","Moderator-approved questions"),fontWeight=FontWeight.SemiBold)
                Text(c.t("اختيار السؤال مش معناه إنه ظهر. اضغط عرض بعد المراجعة.","Selecting a question does not display it. Review, then tap Display."),style=MaterialTheme.typography.bodyMedium)
                if(queue.isEmpty())Text(c.t("لا توجد أسئلة موافق عليها.","No approved questions."))
                queue.forEach{item->
                    Row(Modifier.fillMaxWidth().heightIn(min=48.dp).selectable(selected=selected==item.id,onClick={selected=item.id},role=Role.RadioButton),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
                        RadioButton(selected=selected==item.id,onClick=null)
                        Text(item.text,modifier=Modifier.weight(1f))
                    }
                }
                FullButton(c.t("عرض السؤال المختار","Display selected question"),selected!=null&&queue.any{it.id==selected}){
                    val id=selected; if(id!=null)change{store.showLive(actor,e.id,id)}
                }
                Secondary(c.t("إخفاء العرض فوراً","Hide display now")){change{store.hideLive(actor,e.id,false)}}
                Secondary(c.t("قفل الجلسة","Close session")){change{store.hideLive(actor,e.id,true)}}
            }
            HorizontalDivider()
            Text(c.t("العرض المحلي الحالي (مش بث حقيقي)","Current local display (not a real broadcast)"),style=MaterialTheme.typography.labelMedium)
            if(overlay==null)Text(c.t("العرض فاضي","Display is blank"))
            else Surface(color=MaterialTheme.colorScheme.inverseSurface,shape=MaterialTheme.shapes.small){
                Text(overlay.text,color=MaterialTheme.colorScheme.inverseOnSurface,modifier=Modifier.padding(18.dp),style=MaterialTheme.typography.titleMedium)
            }
        }
    }}
}
@Composable private fun ProfileScreen(store:LabStore,actor:String,c:Copy,version:Int,change:(()->Unit)->Unit,logout:()->Unit){
    val profile=remember(version){store.profile(actor)}
    var name by remember{mutableStateOf(profile.displayName)}
    var bio by remember{mutableStateOf(profile.bio)}
    var logoutConfirm by remember{mutableStateOf(false)}
    Head(c.t("صفحتك","Your page"),c.t("بروفايل اصطناعي. مزود تسجيل الدخول غير متصل.","Synthetic profile. No identity provider is connected."))
    Panel {
        Text("@"+profile.username,style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold)
        Text(c.t("معاينة دعوة للصفحة","Profile invitation preview"),style=MaterialTheme.typography.labelMedium)
        Surface(color=MaterialTheme.colorScheme.primaryContainer,modifier=Modifier.fillMaxWidth()){
            Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                Text("@"+profile.username,fontWeight=FontWeight.SemiBold,color=MaterialTheme.colorScheme.onPrimaryContainer)
                Text(c.t("اسألني من غير ما اسمك يظهر لي","Ask me without showing me your name"),style=MaterialTheme.typography.titleLarge,color=MaterialTheme.colorScheme.onPrimaryContainer)
            }
        }
        Text(c.t("معاينة فقط؛ مفيش رابط عام أو مشاركة حقيقية في المختبر.","Preview only; there is no public link or real sharing in this lab."),style=MaterialTheme.typography.bodySmall)
        OutlinedTextField(name,{if(it.length<=64)name=it},label={Text(c.t("اسم العرض","Display name"))},modifier=Modifier.fillMaxWidth())
        OutlinedTextField(bio,{if(it.length<=160)bio=it},label={Text(c.t("نبذة","Bio"))},modifier=Modifier.fillMaxWidth())
        FullButton(c.t("حفظ في المختبر","Save in lab"),name.isNotBlank()){change{store.updateProfile(actor,name,bio)}}
        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween,modifier=Modifier.fillMaxWidth()){
            Text(c.t("استقبال رسائل","Accept messages"))
            Switch(checked=store.receiving(actor),onCheckedChange={enabled->change{store.receiving(actor,enabled)}})
        }
    }
    val published=remember(version){store.publicProfile(actor)}
    Text(c.t("إجابات منشورة","Published answers"),style=MaterialTheme.typography.titleLarge)
    if(published.isEmpty())Text(c.t("لسه مفيش إجابات عامة.","No public answers yet."))
    published.forEach{p->Panel{Text(p.text,fontWeight=FontWeight.Bold);Text(p.answer)}}
    Secondary(c.t("تبديل دور الاختبار","Switch synthetic role")){logoutConfirm=true}
    if(logoutConfirm) AlertDialog(onDismissRequest={logoutConfirm=false},title={Text(c.t("تبديل الدور؟","Switch role?"))},
        text={Text(c.t("تفاصيل المختبر تبقى في الذاكرة لحد إغلاق التطبيق. مفيش تسجيل خروج حقيقي أو حفظ خاص.","Lab records stay in memory until the app closes. No real account or private persistence."))},
        confirmButton={TextButton(onClick={logoutConfirm=false;logout()}){Text(c.t("تبديل","Switch"))}},dismissButton={TextButton(onClick={logoutConfirm=false}){Text(c.t("إلغاء","Cancel"))}})
}
