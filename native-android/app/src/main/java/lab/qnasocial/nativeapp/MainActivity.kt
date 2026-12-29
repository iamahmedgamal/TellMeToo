package lab.qnasocial.nativeapp

import android.os.Bundle
import android.content.Intent
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.ui.semantics.Role
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import lab.qnasocial.core.LabStore
import lab.qnasocial.core.ProductNavigation
import java.time.Clock
import java.util.UUID

class MainActivity : ComponentActivity() {
    // Retained for this Activity only. Deliberately no real identity or private content persisted.
    private val domain = LabStore(Clock.systemUTC())
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if(BuildConfig.DEBUG&&BuildConfig.QNA_STAGE_AUTH){
            startActivity(Intent().setClassName(this,"lab.qnasocial.nativeapp.DebugWireActivity"))
            finish()
            return
        }
        setContent { TellMeTooStudioApp() }
    }
}

private data class Copy(val ar:Boolean) { fun t(a:String,b:String)=if(ar)a else b }
private typealias Tab = ProductNavigation.Tab
private fun Copy.title(tab:Tab,actor:String)=when(tab){
    Tab.FEED->t("المتابَعون","Following")
    Tab.INBOX->if(actor==LabStore.MODERATOR)t("المراجعة","Review queue") else t("الرسائل","Inbox")
    Tab.CREATE->if(actor==LabStore.VISITOR)t("أسئلة الجلسة","Session Q&A") else t("غرفة البث","Creator room")
    Tab.PROFILE->t("حسابي","Profile")
}
private fun Copy.navLabel(tab:Tab,actor:String)=when(tab){
    Tab.FEED->t("متابعة","Feed")
    Tab.INBOX->if(actor==LabStore.MODERATOR)t("مراجعة","Review") else t("الرسائل","Inbox")
    Tab.CREATE->if(actor==LabStore.VISITOR)t("جلسة","Session") else t("البث","Live")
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
    var themeMode by rememberSaveable { mutableStateOf(BrandThemeMode.SYSTEM) }
    var actor by remember { mutableStateOf<String?>(null) }
    var accepted by remember { mutableStateOf(false) }
    var labOptions by rememberSaveable { mutableStateOf(false) }
    var tab by remember { mutableStateOf(Tab.FEED) }
    var settingsOpen by remember { mutableStateOf(false) }
    var epoch by remember { mutableIntStateOf(0) }
    var error by remember { mutableStateOf<String?>(null) }
    val c=Copy(arabic)
    val context=LocalContext.current
    val change:(()->Unit)->Unit={ action->
        try { action(); epoch++; error=null }
        catch(e:IllegalArgumentException){ error=errorText(c,e.message) }
    }
    CompositionLocalProvider(LocalLayoutDirection provides if(arabic) LayoutDirection.Rtl else LayoutDirection.Ltr){
        BrandTheme(themeMode) {
            Surface(modifier=Modifier.fillMaxSize(),color=MaterialTheme.colorScheme.background){
                val currentActor=actor
                if(currentActor==null || !accepted){
                    Column(Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(horizontal=20.dp,vertical=24.dp),verticalArrangement=Arrangement.spacedBy(14.dp)) {
                        Box(Modifier.fillMaxWidth(),contentAlignment=Alignment.Center){BrandLockup(c.t("نسخة داخلية · 18+","Internal lab · 18+"))}
                        Column(Modifier.fillMaxWidth(),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(8.dp)){
                            StudioIllustration(R.drawable.studio_envelope,Modifier.size(132.dp))
                            Text(c.t("اسأل. صارح. اتواصل.","Ask. Confide. Connect."),style=MaterialTheme.typography.headlineMedium,fontWeight=FontWeight.Bold,textAlign=androidx.compose.ui.text.style.TextAlign.Center)
                            Text(c.t("الأسئلة العامة منفصلة عن المصارحات الخاصة. اللي خاص يفضل خاص.","Public questions and private confessions stay separate."),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant,textAlign=androidx.compose.ui.text.style.TextAlign.Center)
                        }
                        ConversationSurface {
                            ConsentRow(accepted,{accepted=it; if(!it) actor=null},c.t("أنا 18 سنة أو أكبر، وموافق على تجربة البيانات الاصطناعية.","I am 18 or older and agree to test synthetic data."))
                        }
                        val enterCreator:()->Unit={store.confirmAdult(LabStore.RECEIVER,true);actor=LabStore.RECEIVER;accepted=true;tab=ProductNavigation.initialTab(LabStore.RECEIVER);settingsOpen=false;epoch++}
                        FullButton(c.t("ابدأ كصاحب صفحة","Start as creator"),accepted,enterCreator)
                        TextButton(onClick={labOptions=!labOptions},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(if(labOptions)c.t("إخفاء إعدادات التجربة","Hide trial settings") else c.t("اللغة وإعدادات التجربة","Language & trial settings"))}
                        if(labOptions){
                            ConversationSurface {
                                BrandPreferences(themeMode,arabic,{themeMode=themeMode.next()},{arabic=!arabic})
                                HorizontalDivider()
                                listOf(LabStore.VISITOR,LabStore.MODERATOR).forEach { role ->
                                    val enter:()->Unit={store.confirmAdult(role,true);actor=role;accepted=true;tab=ProductNavigation.initialTab(role);settingsOpen=false;epoch++}
                                    Secondary(c.role(role),accepted,enter)
                                }
                                if(BuildConfig.DEBUG) OutlinedButton(onClick={context.startActivity(Intent().setClassName(context,"lab.qnasocial.nativeapp.DebugWireActivity"))},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(c.t("اختبار الخادم المحلي الحقيقي","Test real local backend"))}
                            }
                        }
                        Text(c.t("مختبر داخلي فقط. الأدوار في هذه الصفحة اصطناعية ومخزنة محلياً. مفيش تسجيل دخول حقيقي.","Internal lab only. Roles are synthetic and local. No real sign-in."),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                } else {
                    val user=currentActor
                    val inSettings=ProductNavigation.settingsVisible(tab,settingsOpen)
                    BackHandler(enabled=inSettings){settingsOpen=false;error=null}
                    Scaffold(
                        containerColor=MaterialTheme.colorScheme.background,
                        topBar={ Column {
                            Column(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal=16.dp,vertical=6.dp)){
                                BrandLockup("",compact=true)
                                Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
                                    if(inSettings) IconButton(onClick={settingsOpen=false;error=null},modifier=Modifier.size(48.dp).semantics{contentDescription=c.t("رجوع للحساب","Back to profile")}){
                                        ConversationGlyph(ConversationIcon.BACK)
                                    }
                                    Text(if(inSettings)c.t("الإعدادات","Settings") else c.title(tab,user),modifier=Modifier.weight(1f),style=MaterialTheme.typography.headlineSmall,fontWeight=FontWeight.Bold)
                                }
                                Text(c.role(user)+" · "+c.t("بيانات اصطناعية فقط","Synthetic data only"),style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
                        }},
                        bottomBar={ProductBottomNav(ProductNavigation.tabsFor(user),tab,c,user){item->tab=item;settingsOpen=false;error=null}}
                    ){ insets->
                        Column(Modifier.fillMaxSize().padding(insets).verticalScroll(key(user,tab,inSettings) { rememberScrollState() }).padding(horizontal=16.dp,vertical=12.dp),
                            verticalArrangement=Arrangement.spacedBy(12.dp)){
                            error?.let{LocalStatus(it,true)}
                            // epoch invalidates observable projection after synchronous demo-domain mutations.
                            val version=epoch
                            key(user,tab,inSettings){
                                when(tab){
                                    Tab.FEED -> FeedScreen(store,user,c,version,change)
                                    Tab.INBOX -> if(user==LabStore.MODERATOR) ModerationScreen(store,c,version,change) else InboxScreen(store,user,c,version,change)
                                    Tab.CREATE -> CreatorScreen(store,user,c,version,change)
                                    Tab.PROFILE -> {
                                        if(inSettings){
                                            BrandPreferences(themeMode,arabic,{themeMode=themeMode.next()},{arabic=!arabic})
                                        }else{
                                            ProfileScreen(store,user,c,version,change,{settingsOpen=true;error=null}) {
                                                store.confirmAdult(user,false);actor=null;accepted=false;settingsOpen=false;error=null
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
    }
}

@Composable private fun ProductBottomNav(tabs:List<Tab>,selected:Tab,c:Copy,actor:String,onSelect:(Tab)->Unit){
    Surface(color=MaterialTheme.colorScheme.surface,shadowElevation=2.dp){
        Row(Modifier.fillMaxWidth().navigationBarsPadding().selectableGroup().padding(horizontal=4.dp,vertical=4.dp),
            horizontalArrangement=Arrangement.spacedBy(2.dp),verticalAlignment=Alignment.CenterVertically){
            tabs.forEach{item->
                val active=selected==item
                Surface(modifier=Modifier.weight(1f).heightIn(min=56.dp).selectable(selected=active,role=Role.Tab,onClick={onSelect(item)}),
                    shape=androidx.compose.foundation.shape.RoundedCornerShape(10.dp),
                    color=if(active)MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                    contentColor=if(active)MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant){
                    Column(Modifier.fillMaxWidth().padding(horizontal=2.dp,vertical=7.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(4.dp)){
                        ConversationGlyph(when(item){Tab.FEED->ConversationIcon.FEED;Tab.INBOX->ConversationIcon.INBOX;Tab.CREATE->ConversationIcon.LIVE;Tab.PROFILE->ConversationIcon.PROFILE})
                        Text(c.navLabel(item,actor),style=MaterialTheme.typography.labelMedium,fontWeight=if(active)FontWeight.Bold else FontWeight.Normal,textAlign=TextAlign.Center)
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
    SectionHeading(text,detail)
}
@Composable private fun Panel(content:@Composable ColumnScope.()->Unit){
    ConversationSurface(content)
}
@Composable private fun FullButton(text:String,enabled:Boolean=true,onClick:()->Unit){
    Button(onClick=onClick,enabled=enabled,colors=brandActionColors(),modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(text)}
}
@Composable private fun Secondary(text:String,enabled:Boolean=true,onClick:()->Unit){
    OutlinedButton(onClick=onClick,enabled=enabled,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(text)}
}
@Composable private fun FeedScreen(store:LabStore,actor:String,c:Copy,version:Int,change:(()->Unit)->Unit){
    val feed=remember(actor,version){store.feed(actor)}
    StudioHero(R.drawable.studio_conversation,c.t("من الناس اللي بتتابعهم","From people you follow"),c.t("هنا الإجابات العامة اللي اتراجعت واتنشرت فقط.","Only reviewed, published answers appear here."))
    if(actor!=LabStore.RECEIVER && actor!=LabStore.MODERATOR){
        Panel {
            Text(c.t("صفحة تجريبية: Studio","Synthetic profile: Studio"),fontWeight=FontWeight.SemiBold)
            val following=store.following(actor,LabStore.RECEIVER)
            Secondary(c.t(if(following)"إلغاء المتابعة" else "متابعة",if(following)"Unfollow" else "Follow")){change{store.follow(actor,LabStore.RECEIVER,!following)}}
        }
    }
    if(feed.isEmpty()) EmptyConversation(ConversationIcon.FEED,c.t("لسه مفيش إجابات","No answers yet"),c.t("الإجابات العامة بعد المراجعة هتظهر هنا.","Reviewed public answers from followed profiles appear here."))
    feed.forEach { p->
        Panel {
            Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
                InitialAvatar(p.recipientDisplayName,Modifier)
                Text(p.recipientDisplayName,style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.Bold,modifier=Modifier.weight(1f))
            }
            QuestionInset(p.senderDisplayName?:c.t("سؤال بدون اسم","Anonymous question"),p.text)
            Text(c.t("الرد","Answer"),style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
            Text(p.answer,style=MaterialTheme.typography.bodyLarge)
            HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
            Text(c.t("تقدير","Hearts")+" "+p.hearts+"   "+c.t("دعم","Support")+" "+p.support)
            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                TextButton(onClick={change{store.react(actor,p.id,"heart")}},modifier=Modifier.weight(1f).heightIn(min=48.dp),contentPadding=PaddingValues(4.dp)){Text(c.t("تقدير","Heart"))}
                TextButton(onClick={change{store.react(actor,p.id,"none")}},modifier=Modifier.weight(1f).heightIn(min=48.dp),contentPadding=PaddingValues(4.dp)){Text(c.t("إزالة","Remove"))}
                TextButton(onClick={change{store.report(actor,p.id,"synthetic report")}},modifier=Modifier.weight(1f).heightIn(min=48.dp),contentPadding=PaddingValues(4.dp)){Text(c.t("بلاغ","Report"))}
            }
        }
    }
    if(actor!=LabStore.RECEIVER && actor!=LabStore.MODERATOR) ComposeQuestion(store,actor,c,change)
}
@Composable private fun ComposeQuestion(store:LabStore,actor:String,c:Copy,change:(()->Unit)->Unit,eventId:String?=null){
    // Keyed by destination context: a private draft/consent never carries into
    // the public composer or a different live session (and vice versa).
    var privateMode by remember(eventId) { mutableStateOf(false) }
    var text by remember(eventId) { mutableStateOf("") }
    var consent by remember(eventId) { mutableStateOf(false) }
    var anonymous by remember(eventId) { mutableStateOf(true) }
    var sent by remember(eventId) { mutableStateOf(false) }
    Panel {
        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){Text(c.t(if(eventId==null)"ابعت لـ Studio" else "اسأل في الجلسة",if(eventId==null)"Message Studio" else "Ask in the session"),modifier=Modifier.weight(1f),fontWeight=FontWeight.SemiBold);StudioIllustration(R.drawable.studio_conversation,Modifier.size(70.dp))}
        if(eventId==null) {
            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                ChoiceBlock(!privateMode,{privateMode=false;consent=false;sent=false},c.t("سؤال ممكن يتنشر","Question · may be published"),Modifier.weight(1f))
                ChoiceBlock(privateMode,{privateMode=true;consent=false;sent=false},c.t("مصارحة خاصة","Private confession"),Modifier.weight(1f))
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
    StudioHero(R.drawable.studio_inbox_tray,c.t("رسائلك، بطريقتك","Your inbox, your rules"),c.t("افتح الصندوق المناسب. اللي خاص لا يتحول إلى منشور عام.","Private items never turn into public posts."))
    Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
        ChoiceBlock(!privateOnly,{privateOnly=false},c.t("أسئلة ممكن تتنشر","Questions · may be published"),Modifier.weight(1f))
        ChoiceBlock(privateOnly,{privateOnly=true},c.t("مصارحات خاصة • مش للنشر","Private confessions"),Modifier.weight(1f))
    }
    Text(if(privateOnly)c.t("المصارحات لا تظهر للناس أو في البث؛ قد تمر بمراجعة أمان.","Confessions never appear publicly or on a stream; safety review may apply.") else c.t("مش منشورة تلقائيًا. أنت تختار السؤال، والمنصة تراجع طلب النشر.","Never published automatically. You choose the question; moderation reviews the request."),style=MaterialTheme.typography.bodyMedium)
    if(list.isEmpty()) EmptyConversation(ConversationIcon.INBOX,if(privateOnly)c.t("لسه مفيش مصارحات خاصة.","No private confessions yet.") else c.t("لسه مفيش أسئلة في الصندوق.","No questions in your inbox yet."),
        c.t("الرسائل هتظهر هنا من غير ما تتنشر تلقائيًا.","Messages appear here without automatic publication."))
    list.forEach { item -> key(item.id){
        var answer by remember { mutableStateOf("") }
        var confirmed by remember { mutableStateOf(false) }
        var confirmBlock by remember { mutableStateOf(false) }
        Panel {
            StateLabel(if(item.visibility==LabStore.Visibility.PRIVATE)c.t("خاص • لا يظهر للعلن","Private • never public") else c.t("سؤال ممكن يتنشر","Public-permitted question"))
            if(!item.screened) LocalStatus(c.t("النص محجوز للمراجعة","Text held for safety review"),true)
            else QuestionInset(item.displaySender?:c.t("بدون اسم","Anonymous"),item.text)
            StateLabel(when{
                !item.screened -> c.t("قيد فحص الأمان","Held")
                item.review==LabStore.Review.REQUESTED -> c.t("طلب النشر قيد المراجعة","Publication under review")
                item.status==LabStore.Status.PUBLISHED -> c.t("منشور","Published")
                item.status==LabStore.Status.REJECTED -> c.t("مرفوض","Rejected")
                else -> c.t("مستلم","Received")
            },positive=item.status==LabStore.Status.PUBLISHED,held=!item.screened)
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
                HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
                Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){
                    TextButton(onClick={change{store.reject(actor,item.id)}},modifier=Modifier.weight(1f).heightIn(min=48.dp),contentPadding=PaddingValues(5.dp)){Text(c.t("رفض","Decline"))}
                    TextButton(onClick={change{store.report(actor,item.id,"synthetic report")}},modifier=Modifier.weight(1f).heightIn(min=48.dp),contentPadding=PaddingValues(5.dp)){Text(c.t("بلاغ","Report"))}
                    TextButton(onClick={confirmBlock=true},modifier=Modifier.weight(1f).heightIn(min=48.dp),contentPadding=PaddingValues(5.dp)){Text(c.t("حظر المرسل","Block sender"))}
                }
            }
        }
        if(confirmBlock) AlertDialog(onDismissRequest={confirmBlock=false},title={Text(c.t("حظر المرسل؟","Block sender?"))},text={Text(c.t("هتتخفى الرسائل السابقة من المرسل ده، من غير كشف اسمه.","Prior content from this sender is hidden without revealing identity."))},
            confirmButton={TextButton(onClick={change{store.blockMessageSender(actor,item.id)};confirmBlock=false},modifier=Modifier.heightIn(min=48.dp)){Text(c.t("حظر","Block"))}},dismissButton={TextButton(onClick={confirmBlock=false},modifier=Modifier.heightIn(min=48.dp)){Text(c.t("إلغاء","Cancel"))}})
    }}
}
@Composable private fun ModerationScreen(store:LabStore,c:Copy,version:Int,change:(()->Unit)->Unit){
    val reviews=remember(version){store.reviewQueue(LabStore.MODERATOR)}
    val live=remember(version){store.liveReviewQueue(LabStore.MODERATOR)}
    Head(c.t("مراجعة داخلية","Internal moderation"),c.t("دور مشرف منفصل؛ راجع بيانات اختبار فقط. لا صلاحيات إنتاج.","Separate synthetic reviewer. No production permissions."))
    if(reviews.isEmpty()&&live.isEmpty())Text(c.t("مفيش عناصر للمراجعة.","Queue empty."))
    reviews.forEach { r->Panel {
        Text(if(r.intake)c.t("فحص استقبال","Intake review") else c.t("مراجعة نشر","Publication review"),fontWeight=FontWeight.Bold)
        Text(if(r.intake)c.t("الموافقة هنا توصّل الرسالة لصاحب الصفحة فقط، وممكن تكون مصارحة خاصة؛ مش نشر أبدًا.","Approval here only delivers to the recipient and may be a private confession; it never publishes.")
            else c.t("سؤال عام بموافقة المرسل وطلب نشر من صاحب الصفحة.","Public question with sender consent and a publication request from the recipient."),style=MaterialTheme.typography.bodyMedium)
        Text(r.text);if(!r.intake)Text(r.proposedAnswer)
        FullButton(c.t("موافقة بعد التحقق","Approve after review")){change{store.review(LabStore.MODERATOR,r.id,true)}}
        Secondary(c.t("رفض","Reject")){change{store.review(LabStore.MODERATOR,r.id,false)}}
    }}
    live.forEach{r->Panel{
        Text(c.t("مراجعة سؤال لايف","Live question review"),fontWeight=FontWeight.Bold)
        Text(c.t("أسئلة عامة بموافقة المرسل فقط؛ المصارحات الخاصة لا تدخل اللايف.","Consented public questions only; private confessions never enter live sessions."),style=MaterialTheme.typography.bodyMedium)
        Text(r.text)
        FullButton(c.t("السؤال صالح للعرض","Approve for display")){change{store.approveLive(LabStore.MODERATOR,r.id)}}
        Secondary(c.t("رفض سؤال اللايف","Reject live question")){change{store.rejectLive(LabStore.MODERATOR,r.id)}}
    }}
}
@Composable private fun CreatorScreen(store:LabStore,actor:String,c:Copy,version:Int,change:(()->Unit)->Unit){
    if(actor==LabStore.VISITOR){
        var eventId by remember{mutableStateOf("")}
        Head(c.t("اسأل في جلسة","Ask in a session"),c.t("استخدم رقم جلسة تجريبية من صاحب الصفحة.","Use a synthetic session ID from the creator."))
        OutlinedTextField(eventId,{eventId=it},label={Text(c.t("رقم الجلسة","Session ID"))},textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=androidx.compose.ui.text.style.TextDirection.Ltr),modifier=Modifier.fillMaxWidth())
        if(eventId.isNotBlank()) ComposeQuestion(store,actor,c,change,eventId.trim())
        return
    }
    if(actor==LabStore.MODERATOR){ModerationScreen(store,c,version,change);return}
    var title by remember{mutableStateOf("")}
    val events=remember(actor,version){store.events(actor).sortedByDescending{it.open}}
    EditorialIntro(c.t("جهز حلقتك","Prepare your session"),c.t("الأسئلة العامة المراجعة فقط، ومفيش بث حقيقي في المختبر.","Reviewed public questions only. No real broadcast in this lab."))
    val createSession: @Composable ()->Unit={
        ConversationSurface {
            Text(c.t("جلسة جديدة","New session"),style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.Bold)
            OutlinedTextField(title,{if(it.length<=80)title=it},label={Text(c.t("عنوان الجلسة","Session title"))},modifier=Modifier.fillMaxWidth())
            FullButton(c.t("جلسة تجريبية جديدة","New test session"),title.isNotBlank()){change{store.createEvent(actor,title);title=""}}
        }
    }
    val hasOpen=events.any{it.open}
    if(!hasOpen)createSession()
    if(events.isEmpty()) EmptyConversation(ConversationIcon.LIVE,c.t("لسه مفيش جلسات","No sessions yet"),c.t("أنشئ جلسة تجريبية من الزر اللي فوق.","Create a test session using the action above."))
    events.forEachIndexed{index,e->
        if(hasOpen&&!e.open&&(index==0||events[index-1].open))createSession()
        key(e.id){
        var selected by remember{mutableStateOf<String?>(null)}
        val context=LocalContext.current
        val queue=remember(version,e.id){store.liveQueue(actor,e.id)}
        val overlay=remember(version,e.id){store.overlay(e.id)}
        Panel {
            Text(e.title,style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold)
            StateLabel(if(e.open)c.t("جلسة مفتوحة","Session open") else c.t("جلسة مقفولة","Session closed"),positive=e.open)
            if(e.open){
                Secondary(c.t("انسخ رقم الاختبار","Copy synthetic ID")){
                    val clipboard=context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    clipboard.setPrimaryClip(ClipData.newPlainText("Synthetic session",e.id))
                }
                Text(e.id,style=MaterialTheme.typography.bodySmall.copy(textDirection=androidx.compose.ui.text.style.TextDirection.Ltr))
                Text(c.t("أسئلة وافق عليها المشرف","Moderator-approved questions"),fontWeight=FontWeight.SemiBold)
                Text(c.t("اختيار السؤال مش معناه إنه ظهر. اضغط عرض بعد المراجعة.","Selecting a question does not display it. Review, then tap Display."),style=MaterialTheme.typography.bodyMedium)
                if(queue.isEmpty()) EmptyConversation(ConversationIcon.LIVE,c.t("لا توجد أسئلة موافق عليها.","No approved questions."),c.t("الأسئلة اللي المشرف وافق عليها هتظهر للاختيار.","Moderator-approved questions appear here for selection."))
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
            if(overlay==null) EmptyConversation(ConversationIcon.LIVE,c.t("العرض فاضي","Display is blank"),c.t("مفيش سؤال مختار للعرض.","No question selected for display."))
            else Surface(color=MaterialTheme.colorScheme.inverseSurface,shape=MaterialTheme.shapes.small){
                Text(overlay.text,color=MaterialTheme.colorScheme.inverseOnSurface,modifier=Modifier.padding(18.dp),style=MaterialTheme.typography.titleMedium)
            }
        }
    }}
    if(hasOpen&&events.all{it.open})createSession()
}
@Composable private fun ProfileScreen(store:LabStore,actor:String,c:Copy,version:Int,change:(()->Unit)->Unit,openSettings:()->Unit,logout:()->Unit){
    val profile=remember(version){store.profile(actor)}
    val counts=remember(actor,version){store.socialCounts(actor,actor)}
    var name by remember(actor){mutableStateOf(profile.displayName)}
    var bio by remember(actor){mutableStateOf(profile.bio)}
    var logoutConfirm by remember{mutableStateOf(false)}
    Head(c.t("صفحتك","Your page"),c.t("بروفايل اصطناعي. مزود تسجيل الدخول غير متصل.","Synthetic profile. No identity provider is connected."))
    Panel {
        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
            InitialAvatar(profile.displayName.ifBlank{profile.username})
            Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){
                Text(profile.displayName,style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold)
                Text("@"+profile.username,style=MaterialTheme.typography.bodyMedium.copy(textDirection=androidx.compose.ui.text.style.TextDirection.Ltr),color=MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        if(profile.bio.isNotBlank()) Text(profile.bio,style=MaterialTheme.typography.bodyMedium)
        Text("${counts.followers} "+c.t("متابع","Followers")+" · ${counts.following} "+c.t("بيتابع","Following"),style=MaterialTheme.typography.bodyMedium)
        OutlinedButton(onClick=openSettings,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text(c.t("الإعدادات","Settings"))}
        HorizontalDivider(color=MaterialTheme.colorScheme.outlineVariant)
        Text(c.t("معاينة دعوة للصفحة","Profile invitation preview"),style=MaterialTheme.typography.labelMedium)
        Surface(color=MaterialTheme.colorScheme.primaryContainer,modifier=Modifier.fillMaxWidth()){
            Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                Text("@"+profile.username,fontWeight=FontWeight.SemiBold,color=MaterialTheme.colorScheme.onPrimaryContainer,style=MaterialTheme.typography.bodyLarge.copy(textDirection=androidx.compose.ui.text.style.TextDirection.Ltr))
                Text(c.t("اسألني من غير ما اسمك يظهر لي","Ask me without showing me your name"),style=MaterialTheme.typography.titleLarge,color=MaterialTheme.colorScheme.onPrimaryContainer)
            }
        }
        Text(c.t("معاينة فقط؛ مفيش رابط عام أو مشاركة حقيقية في المختبر.","Preview only; there is no public link or real sharing in this lab."),style=MaterialTheme.typography.bodySmall)
    }
    SectionHeading(c.t("تعديل الصفحة","Edit profile"))
    Panel {
        OutlinedTextField(name,{if(it.length<=64)name=it},label={Text(c.t("اسم العرض","Display name"))},modifier=Modifier.fillMaxWidth())
        OutlinedTextField(bio,{if(it.length<=160)bio=it},label={Text(c.t("نبذة","Bio"))},modifier=Modifier.fillMaxWidth())
        FullButton(c.t("حفظ في المختبر","Save in lab"),name.isNotBlank()){change{store.updateProfile(actor,name,bio)}}
    }
    SectionHeading(c.t("خصوصية الرسائل","Message privacy"))
    Panel {
        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween,
            modifier=Modifier.fillMaxWidth().heightIn(min=48.dp).toggleable(value=store.receiving(actor),role=Role.Switch,
                onValueChange={enabled->change{store.receiving(actor,enabled)}})){
            Text(c.t("استقبال رسائل","Accept messages"),modifier=Modifier.weight(1f))
            Switch(checked=store.receiving(actor),onCheckedChange=null)
        }
    }
    val published=remember(version){store.publicProfile(actor)}
    Text(c.t("إجابات منشورة","Published answers"),style=MaterialTheme.typography.titleLarge)
    if(published.isEmpty()) EmptyConversation(ConversationIcon.FEED,c.t("لسه مفيش إجابات عامة.","No public answers yet."),c.t("الخاص يفضل خاص؛ المنشور بعد المراجعة يظهر هنا.","Private stays private; reviewed public answers appear here."))
    published.forEach{p->ConversationSurface{QuestionInset(c.t("السؤال","Question"),p.text);Text(p.answer,style=MaterialTheme.typography.bodyLarge)}}
    Secondary(c.t("تبديل دور الاختبار","Switch synthetic role")){logoutConfirm=true}
    if(logoutConfirm) AlertDialog(onDismissRequest={logoutConfirm=false},title={Text(c.t("تبديل الدور؟","Switch role?"))},
        text={Text(c.t("تفاصيل المختبر تبقى في الذاكرة لحد إغلاق التطبيق. مفيش تسجيل خروج حقيقي أو حفظ خاص.","Lab records stay in memory until the app closes. No real account or private persistence."))},
        confirmButton={TextButton(onClick={logoutConfirm=false;logout()},modifier=Modifier.heightIn(min=48.dp)){Text(c.t("تبديل","Switch"))}},dismissButton={TextButton(onClick={logoutConfirm=false},modifier=Modifier.heightIn(min=48.dp)){Text(c.t("إلغاء","Cancel"))}})
}
