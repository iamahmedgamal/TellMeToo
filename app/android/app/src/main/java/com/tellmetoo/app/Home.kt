package com.tellmetoo.app

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.LifecycleResumeEffect
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Home(me: Me, setMe: (Me) -> Unit, onSettings: () -> Unit, onOut: () -> Unit, onFollowing: () -> Unit, onOpen: (String) -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var box by remember { mutableStateOf("inbox") }
    // Inside the messages box: waiting for a reply (first), or already answered.
    var state by remember { mutableStateOf("open") }
    var page by remember { mutableStateOf<Page?>(null) }
    var error by remember { mutableStateOf("") }
    var refreshing by remember { mutableStateOf(false) }
    var open by remember { mutableStateOf<Long?>(null) }
    var editing by remember { mutableStateOf(false) }
    var note by remember { mutableStateOf("") }
    var from by remember { mutableStateOf("") }
    var old by remember { mutableStateOf(false) }
    var asking by remember { mutableStateOf(false) }
    var bell by remember { mutableStateOf(!Checker.on && !Api.store.getBoolean("bellAsked", false)) }

    suspend fun load(more: Boolean = false) {
        error = ""
        try {
            val r = Api.messages(box, if (more) page?.next else null, from, old, if (box == "inbox") state else "")
            page = if (more && page != null) r.copy(items = page!!.items + r.items) else r
            if (!more && box == "inbox") { val m = Api.me(); setMe(m); Checker.seen(context, m.unread, m.newest) }
        } catch (e: Fail) { if (Api.token == null) onOut() else error = why(e) }
    }
    LaunchedEffect(box, state, from, old) { page = null; load() }
    // A tapped notification opens its message, wherever it is listed now.
    LaunchedEffect(Links.message) {
        val id = Links.message ?: return@LaunchedEffect
        box = "inbox"; state = "open"; from = ""; old = false; load()
        if (page?.items?.none { it.id == id } == true) { state = "done"; load() }
        page?.items?.find { it.id == id }?.let { m -> open = id; if (!m.read) runCatching { Api.act(id, "read") }.getOrNull()?.let { x -> page = page?.let { p -> p.copy(items = p.items.map { if (it.id == id) x else it }) } } }
        Links.message = null
    }
    LifecycleResumeEffect(box) { scope.launch { if (page != null) load() }; onPauseOrDispose {} }
    LaunchedEffect(note) { if (note.isNotEmpty()) { delay(3000); note = "" } }
    fun change(id: Long, m: Message?) {
        page = page?.let { p -> p.copy(items = if (m == null) p.items.filter { it.id != id } else p.items.map { if (it.id == id) m else it }) }
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        Api.store.edit().putBoolean("bellAsked", true).apply(); bell = false
        if (ok) { Checker.set(context, true); note = t("هنبّهك لما توصلك رسالة.", "We’ll let you know when a message arrives.") }
    }
    fun bellOn() { if (Build.VERSION.SDK_INT >= 33) ask.launch(Manifest.permission.POST_NOTIFICATIONS) else { Checker.set(context, true); bell = false } }

    Box(Modifier.fillMaxSize()) {
        PullToRefreshBox(refreshing, { scope.launch { refreshing = true; load(); refreshing = false } }, Modifier.fillMaxSize()) {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = WindowInsets.navigationBars.asPaddingValues()) {
                item { MyLink(me, setMe, onSettings, onEdit = { editing = true }, onNote = { note = it }, onFollowing = onFollowing, onAsk = { asking = true }) }
                item { StreakMend(me, setMe) }
                item { BirthdayCard(me) }
                item {
                    Column(Modifier.padding(horizontal = 22.dp).padding(top = 22.dp)) {
                        if (bell) Row(Modifier.fillMaxWidth().padding(bottom = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(t("تحب نبّهك لما توصل رسالة؟ ", "Want to know when a message arrives? "), modifier = Modifier.weight(1f, fill = false))
                            Btn(t("شغّل الإشعارات", "Turn on notifications"), { bellOn() }, small = true)
                        }
                        Text(t("رسايلك", "Your messages"), style = big.copy(fontSize = 30.sp))
                        // Waiting, answered, starred, filtered: one row of chips that scrolls on a narrow phone.
                        Row(Modifier.padding(vertical = 8.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            val counts = mapOf("open" to (page?.waiting ?: 0), "starred" to (page?.starred ?: 0), "filtered" to (page?.filtered ?: 0))
                            for ((k, label) in listOf("open" to t("مستني ردك", "To answer"), "done" to t("رديت عليها", "Answered"), "starred" to t("بنجمة", "Starred"), "filtered" to t("المتفلتر", "Filtered"))) {
                                val on = if (k == "open" || k == "done") box == "inbox" && state == k else box == k
                                val n = counts[k] ?: 0
                                Text(label + if (n > 0) " ${num(n.toLong())}" else "", style = strong, color = if (on) l.btnInk else l.ink,
                                    modifier = Modifier.clip(androidx.compose.foundation.shape.RoundedCornerShape(20.dp)).background(if (on) l.btn else Color.Transparent)
                                        .border(2.dp, if (on) l.btn else l.edge, androidx.compose.foundation.shape.RoundedCornerShape(20.dp)).clickable(role = Role.Tab) { if (k == "open" || k == "done") { state = k; box = "inbox" } else box = k }.padding(horizontal = 14.dp, vertical = 6.dp))
                            }
                        }
                        if (box == "inbox") FlowRow(Modifier.padding(bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            for ((k, label) in listOf("" to t("الكل", "Everyone"), "anon" to t("المجهول", "Anonymous"), "named" to t("بأسماء", "Named"))) {
                                val on = from == k
                                Text(label, style = fine.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold), color = if (on) Color.Black else l.ink,
                                    modifier = Modifier.clip(androidx.compose.foundation.shape.RoundedCornerShape(20.dp)).background(if (on) l.c else Color.Transparent)
                                        .border(1.5.dp, if (on) l.c else l.edge, androidx.compose.foundation.shape.RoundedCornerShape(20.dp)).clickable(role = Role.RadioButton) { from = k }.padding(horizontal = 12.dp, vertical = 5.dp))
                            }
                            Text(if (old) t("الأقدم الأول", "Oldest first") else t("الأحدث الأول", "Newest first"), style = fine.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold),
                                modifier = Modifier.clip(androidx.compose.foundation.shape.RoundedCornerShape(20.dp)).border(1.5.dp, l.edge, androidx.compose.foundation.shape.RoundedCornerShape(20.dp)).clickable(role = Role.Button) { old = !old }.padding(horizontal = 12.dp, vertical = 5.dp))
                        }
                        if (box == "inbox" && from.isEmpty()) HiddenNote(page?.filtered ?: 0) { box = "filtered" }
                        if (box == "filtered") Text(t("شتايم ولينكات وأرقام وكلمات إنت مخبّيها. بتتمسح لوحدها بعد 30 يوم.", "Insults, links, numbers and words you chose to hide. Deleted after 30 days."), style = fine, color = l.soft)
                        if (error.isNotEmpty()) Row(verticalAlignment = Alignment.CenterVertically) { Err(error); Spacer(Modifier.width(10.dp)); Btn(t("حمّل تاني", "Reload"), { scope.launch { load() } }, small = true, line = true) }
                        if (page != null && page!!.items.isEmpty()) Text(
                            if (box == "inbox" && state == "done") t("الرسايل اللي ترد عليها هتلاقيها هنا.", "Messages you answer move here.")
                            else if (box == "inbox" && (me.answers > 0)) t("مفيش حاجة مستنية ردك.", "Nothing is waiting for your reply.")
                            else if (box == "inbox") t("لسه مفيش رسايل. حط اللينك في الستوري أو البايو، وأول رسالة هتظهر هنا.", "No messages yet. Put your link in your story or bio, and the first one will show up here.")
                            else if (box == "starred") t("حط نجمة على الرسايل اللي عايز ترجعلها، هتلاقيها هنا.", "Star the messages you want to come back to and they’ll be here.")
                            else t("مفيش حاجة هنا.", "Nothing here."), modifier = Modifier.padding(vertical = 20.dp))
                        if (page != null && page!!.items.isEmpty() && box == "inbox" && state != "done" && me.answers == 0) Row(Modifier.padding(bottom = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Btn(t("شاركه في الستوري", "Share to your story"), { scope.launch { shareStory(context, drawStory(context, me.theme, me.ask, url = me.link), "https://${me.link}") } }, icon = STORY)
                            Btn(t("ابعت اللينك", "Send the link"), { shareText(context, "https://${me.link}") }, line = true)
                        }
                        Spacer(Modifier.height(10.dp))
                    }
                }
                items(page?.items.orEmpty(), key = { it.id }) { m ->
                    Column(Modifier.animateItem().fillMaxWidth().clickable(role = Role.Button) {
                        open = m.id
                        if (!m.read) scope.launch { runCatching { Api.act(m.id, "read") }.getOrNull()?.let { change(m.id, it) } }
                    }) {
                        HorizontalDivider(color = l.rule, thickness = 1.dp)
                        Column(Modifier.padding(horizontal = 22.dp, vertical = 14.dp)) {
                            if (m.self) Text(t("سألت نفسك", "You asked yourself"), style = fine.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold), color = Color.Black, modifier = Modifier.padding(bottom = 4.dp).clip(androidx.compose.foundation.shape.RoundedCornerShape(20.dp)).background(l.c).padding(horizontal = 8.dp))
                            m.asked?.let { q -> Text(t("من لينك: ", "From link: ") + q, style = fine.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold), color = l.soft, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(bottom = 4.dp)) }
                            m.from?.let { f -> Row(Modifier.padding(bottom = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) { Face(f, 22.dp); Who(f, style = fine.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold)) } }
                            Text(m.text, style = if (m.read) bodyStyle else strong, maxLines = 4, overflow = TextOverflow.Ellipsis)
                            Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                                if (m.star) Text("★ ", style = fine, color = Color(0xFFE0A800))
                                if (!m.read) Text(t("جديدة", "New"), style = fine, color = Color.Black, modifier = Modifier.background(Yellow).padding(horizontal = 7.dp))
                                Text((if (!m.read) " " else "") + ago(m.at) + (if (m.reply != null) t("، اتردّ عليها", ", replied") else ""), style = fine, color = l.soft)
                            }
                        }
                    }
                }
                item {
                    if (page?.items?.isNotEmpty() == true) HorizontalDivider(color = l.rule, thickness = 1.dp)
                    if (page?.next != null) Btn(t("رسايل أقدم", "Older messages"), { scope.launch { load(true) } }, line = true, wide = true, modifier = Modifier.padding(22.dp))
                }
                // Messages come first; the things that invite more of them follow.
                item { PromptLinks(me) }
                item { QuestionsRow(setMe, onAnswered = { m -> note = if (m.public) t("اتنشر على صفحتك", "Published on your page") else t("اتحفظ", "Saved"); scope.launch { load() } }) }
                item { Spacer(Modifier.height(40.dp)) }
            }
        }
        if (note.isNotEmpty()) Text(note, style = strong, color = l.btnInk, modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(20.dp).background(l.btn).padding(horizontal = 18.dp, vertical = 10.dp))
    }

    page?.items?.find { it.id == open }?.let { m ->
        MessageSheet(m, me, onOpen = { h -> open = null; onOpen(h) }, onClose = { open = null; if (box == "inbox" && (m.reply != null || m.pic != null) != (state == "done")) scope.launch { load() } }, onChange = { x ->
            change(m.id, x)
            if (x == null || x.filtered != m.filtered || (box == "starred" && !x.star)) { open = null; scope.launch { load() } }
        })
    }
    if (asking) AskSelfSheet(onClose = { asking = false }, onDone = { m -> asking = false; scope.launch { load() }; open = m.id; page = page?.let { p -> p.copy(items = listOf(m) + p.items) } })
    if (editing) QuestionSheet(me, onClose = { editing = false }, onSave = { setMe(it); editing = false })
}

@Composable
private fun MyLink(me: Me, setMe: (Me) -> Unit, onSettings: () -> Unit, onEdit: () -> Unit, onNote: (String) -> Unit, onFollowing: () -> Unit, onAsk: () -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    Ink(l.posterText) {
        Column(Modifier.fillMaxWidth().background(l.poster).statusBarsPadding().padding(start = 22.dp, end = 22.dp, top = 10.dp, bottom = 24.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                Logo(28.dp, l.posterText, if (l.dark) l.c else Color.White)
                Btn(t("الإعدادات", "Settings"), onSettings, small = true, line = true)
            }
            Row(Modifier.padding(top = 20.dp).clickable(role = Role.Button, onClick = onSettings), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Face(me.who, 56.dp)
                Who(me.who)
                if (me.plus) PlusPill()
            }
            Text(me.ask, style = big, color = l.posterInk, modifier = Modifier.padding(top = 14.dp))
            Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Btn(t("غيّر السؤال", "Change the question"), onEdit, small = true, line = true, icon = PEN)
                StreakChip(me)
            }
            Text("\u2066${me.link}\u2069", style = strong, modifier = Modifier.padding(top = 4.dp))
            Row(Modifier.padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(when (me.followers) { 0 -> t("لسه محدش بيتابعك", "No followers yet"); 1 -> t("شخص واحد بيتابعك", "1 follower"); else -> t("${num(me.followers.toLong())} بيتابعوك", "${num(me.followers.toLong())} followers") }, modifier = Modifier.weight(1f, fill = false))
                Btn(t("اللي بتتابعهم", "People you follow"), onFollowing, small = true, line = true)
            }
            val set = Api.config?.optJSONObject("question")
            val daily = if (set != null) t(set.optString("ar").ifEmpty { set.optString("en") }, set.optString("en").ifEmpty { set.optString("ar") }) else ""
            if (set != null && daily.isNotEmpty() && me.prompt != daily) Column(Modifier.padding(top = 14.dp).fillMaxWidth().border(2.dp, if (l.dark) l.edge else l.posterText, androidx.compose.foundation.shape.RoundedCornerShape(4.dp)).padding(horizontal = 14.dp, vertical = 10.dp)) {
                Text(t("سؤال النهارده من TellMeToo", "Today’s question from TellMeToo"), style = fine)
                Text(daily, style = strong)
                Btn(t("خليه سؤالي", "Use it"), { scope.launch { try { setMe(Api.update("prompt" to daily)); onNote(t("بقى سؤالك", "It’s your question now")) } catch (e: Fail) { onNote(why(e)) } } }, small = true, modifier = Modifier.padding(top = 6.dp))
            }
            if (me.paused) Text(t("الاستقبال متوقف. شغّله من الإعدادات.", "You’ve paused messages. Turn them back on in settings."), style = strong, modifier = Modifier.padding(top = 6.dp))
            Row(Modifier.padding(top = 18.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Btn(t("صورة للستوري", "Picture for your story"), icon = STORY, onClick = {
                    onNote(t("بنجهّز الصورة…", "Making the picture…"))
                    scope.launch { shareStory(context, drawStory(context, me.theme, me.ask, url = me.link), "https://${me.link}") }
                })
                Btn(t("شارك اللينك", "Share link"), { shareText(context, "${me.ask}\nhttps://${me.link}") }, line = true)
            }
            Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (Api.on("selfAsk")) Btn(t("اسأل نفسك", "Ask yourself"), onAsk, small = true, line = true, icon = ASK)
                if (Api.on("sentBox")) Btn(t("الردود اللي جاتلك", "Replies to you"), { Links.sent = true }, small = true, line = true)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Sheet(onClose: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    val l = look
    ModalBottomSheet(onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = l.paper, contentColor = l.ink,
        shape = androidx.compose.ui.graphics.RectangleShape, dragHandle = null) {
        Ink(l.ink) {
            Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).imePadding().padding(horizontal = 22.dp, vertical = 18.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) { Link(t("رجوع", "Back"), onClose) }
                content()
            }
        }
    }
}

internal val REASONS = listOf(
    "threat" to ("تهديد أو ابتزاز" to "Threats or blackmail"), "sexual" to ("كلام أو طلب جنسي" to "Sexual content or requests"),
    "harassment" to ("إهانة أو تنمر" to "Insults or bullying"), "minor" to ("خطر على طفل" to "A child is at risk"),
    "spam" to ("إعلانات أو نصب" to "Spam or a scam"), "other" to ("سبب تاني" to "Something else"),
)

@Composable
private fun MessageSheet(m: Message, me: Me, onOpen: (String) -> Unit, onClose: () -> Unit, onChange: (Message?) -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var text by remember { mutableStateOf(m.reply.orEmpty()) }
    var writing by remember { mutableStateOf(m.reply == null && m.pic == null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var more by remember { mutableStateOf("") }
    // A reply picture: the one already on the reply, or a new one uploaded here and attached when the reply is sent.
    var pic by remember { mutableStateOf(m.pic) }
    var newPic by remember { mutableStateOf<String?>(null) }
    var voice by remember { mutableStateOf(m.voice) }
    var secs by remember { mutableIntStateOf(m.secs) }
    var newVoice by remember { mutableStateOf<String?>(null) }
    var recording by remember { mutableStateOf(false) }
    val voiceOn = Api.on("voice") && (me.plus || Api.opened("plusSale"))  // no Plus button while Plus is not sold
    val limit = Api.config?.optInt("voiceSeconds", 30)?.takeIf { it > 0 } ?: 30
    val mic = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> if (ok) recording = true else error = t("محتاجين إذن المايك عشان تسجّل.", "We need the microphone to record.") }
    val pickPic = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) scope.launch {
            busy = true; error = ""
            try {
                val jpeg = Pics.shrink(context, uri, "reply")
                val r = Api.upload("reply", jpeg)
                Pics.keep(r.getString("url"), jpeg); newPic = r.getString("pic"); pic = r.getString("url")
            } catch (e: Fail) { error = why(e) } finally { busy = false }
        }
    }
    fun reply(public: Boolean) = JSONObject().put("text", text).put("public", public).apply {
        if (newPic != null && pic != null) put("pic", newPic) else if (pic == null && m.pic != null) put("pic", JSONObject.NULL)
        if (newVoice != null && voice != null) put("voice", newVoice) else if (voice == null && m.voice != null) put("voice", JSONObject.NULL)
    }
    val ready = text.isNotBlank() || pic != null || voice != null

    fun act(name: String, body: JSONObject = JSONObject()) = scope.launch {
        busy = true; error = ""
        try { val r = Api.act(m.id, name, body); if (name == "reply") writing = false; onChange(r) } catch (e: Fail) { error = why(e) } finally { busy = false }
    }
    Sheet(onClose) {
        Text(t("وصلتك ${ago(m.at)}", "Received ${ago(m.at)}"), style = fine, color = l.soft)
        // Someone who signed their message: picture and name are one button to their page.
        m.from?.let { f -> val pill = androidx.compose.foundation.shape.RoundedCornerShape(28.dp)
            Row(Modifier.padding(top = 10.dp).clip(pill).border(1.5.dp, l.edge, pill).clickable(role = Role.Button) { onOpen(f.handle) }.padding(start = 6.dp, end = 14.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Face(f, 32.dp); Text(t("من", "From"), style = fine, color = l.soft, modifier = Modifier.padding(start = 2.dp)); Who(f); Text("›", style = strong)
            } }
        Text(m.text, style = big.copy(fontSize = 30.sp, lineHeight = 39.sp),
            color = if (l.dark) l.c else l.ink, modifier = Modifier.padding(vertical = 12.dp))
        if (writing) {
            Field(text, { text = it.take(500) }, hint = t("اكتب ردك…", "Write your reply…"), lines = 3)
            val shown = pic
            if (shown != null) Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.width(110.dp)) { ReplyPic(shown, t("الصورة اللي هترد بيها", "The picture you’re replying with")) }
                Btn(t("شيل الصورة", "Remove picture"), { pic = null; newPic = null }, small = true, line = true)
            }
            val v = voice
            if (v != null) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                VoicePlayer(v, secs, Modifier.weight(1f, fill = false)); Btn(t("شيل التسجيل", "Remove recording"), { voice = null; newVoice = null }, small = true, line = true, modifier = Modifier.padding(top = 10.dp))
            }
            if (recording) VoiceRecorder(limit, onDone = { f, type, s -> recording = false; scope.launch {
                busy = true; error = ""
                try { val r = Api.uploadVoice(f.readBytes(), type, s); newVoice = r.getString("voice"); voice = f.absolutePath; secs = r.optInt("secs", s) } catch (e: Fail) { error = why(e) } finally { busy = false; }
            } }, onError = { recording = false; error = it })
            Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (pic == null && Api.pictures) Btn(t("رد بصورة", "Reply with a picture"), { pickPic.launch(androidx.activity.result.PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }, small = true, line = true, icon = PICTURE, enabled = !busy)
                if (voiceOn && voice == null && !recording) Btn(t("رد بصوتك", "Reply with your voice") + if (me.plus) "" else " · Plus", {
                    if (!me.plus) error = t("الرد بالصوت لمشتركين Plus.", "Voice replies are part of Plus.")
                    else if (canRecord(context)) recording = true else mic.launch(Manifest.permission.RECORD_AUDIO)
                }, small = true, line = true, icon = MIC, enabled = !busy)
            }
            Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Btn(t("انشر الرد", "Publish reply"), { act("reply", reply(true)) }, enabled = !busy && ready)
                Btn(t("رد خاص", "Reply privately"), { act("reply", reply(false)) }, enabled = !busy && ready, line = true)
            }
            Text(t("المنشور بيظهر على صفحتك مع الرسالة. الخاص بيشوفه اللي بعت بس.", "Published replies appear on your page with the message. Private ones are seen only by whoever sent it."),
                style = fine, color = l.soft, modifier = Modifier.padding(top = 10.dp))
        } else {
            if (!m.reply.isNullOrEmpty()) Text(m.reply, style = strong)
            m.voice?.let { VoicePlayer(it, m.secs) }
            m.pic?.let { ReplyPic(it, t("الصورة اللي رديت بيها", "The picture you replied with"), Modifier.padding(vertical = 8.dp)) }
            Text(if (m.public) t("منشور على صفحتك", "Published on your page") else t("رد خاص", "Private reply"), style = fine, color = l.soft)
            FlowRow(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Btn(t("صورة للستوري", "Picture for your story"), icon = STORY, onClick = { scope.launch {
                    val pic = m.pic?.let { Api.bytes(it) }?.let { android.graphics.BitmapFactory.decodeByteArray(it, 0, it.size) }
                    shareStory(context, drawStory(context, me.theme, m.text, note = m.reply, url = me.link, pic = pic, answer = true), "https://${me.link}")
                } })
                if (hasInstagram) Btn("Instagram", line = true, onClick = { scope.launch {
                    val pic = m.pic?.let { Api.bytes(it) }?.let { android.graphics.BitmapFactory.decodeByteArray(it, 0, it.size) }
                    shareInstagram(context, drawStory(context, me.theme, m.text, note = m.reply, url = me.link, pic = pic, answer = true), "https://${me.link}")
                } })
                Btn(t("عدّل الرد", "Edit reply"), { writing = true }, line = true)
            }
        }
        if (error.isNotEmpty()) Err(error)
        HorizontalDivider(color = l.rule, thickness = 1.dp, modifier = Modifier.padding(top = 18.dp))
        FlowRow(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Btn(if (m.star) t("شيل النجمة", "Unstar") else t("حط نجمة", "Star"), { act(if (m.star) "unstar" else "star") }, small = true, line = true)
            if (m.filtered) Btn(t("انقلها لرسايلك", "Move to messages"), { act("keep") }, small = true, line = true)
            Btn(t("امسح", "Delete"), { more = "delete" }, small = true, line = true)
            if (!m.self) Btn(t("احظر", "Block"), { more = "block" }, small = true, line = true)
            if (!m.self) Btn(t("بلّغ", "Report"), { more = "report" }, small = true, line = true)
        }
        when (more) {
            "delete" -> Sure(t("الرسالة هتتمسح نهائي.", "The message will be gone for good."), t("امسح الرسالة", "Delete message"), !busy) { act("delete") }
            "block" -> Sure(t("كل رسايله هتتمسح ومش هيعرف يبعتلك من جهازه تاني. مش هنقوله.", "All their messages will be deleted and their device can’t write to you again. They won’t be told."),
                t("احظره", "Block them"), !busy) { act("block") }
            "report" -> {
                Text(t("هنراجع الرسالة، وهتختفي من عندك واللي بعتها هيتحظر. إيه المشكلة؟", "We’ll review it. It disappears from your inbox and the sender is blocked. What’s wrong with it?"), modifier = Modifier.padding(vertical = 8.dp))
                REASONS.forEach { (k, v) ->
                    HorizontalDivider(color = l.rule, thickness = 1.dp)
                    Text(t(v.first, v.second), modifier = Modifier.fillMaxWidth().heightIn(min = 50.dp).clickable(enabled = !busy, role = Role.Button) { act("report", JSONObject().put("reason", k)) }.wrapContentHeight(Alignment.CenterVertically))
                }
            }
        }
    }
}

@Composable
private fun Sure(q: String, yes: String, enabled: Boolean, go: () -> Unit) {
    Column(Modifier.padding(vertical = 10.dp)) { Text(q, modifier = Modifier.padding(bottom = 10.dp)); Btn(yes, go, enabled = enabled, danger = true) }
}


@Composable
private fun QuestionSheet(me: Me, onClose: () -> Unit, onSave: (Me) -> Unit) {
    val l = look
    val scope = rememberCoroutineScope()
    var text by remember { mutableStateOf(me.prompt) }
    var theme by remember { mutableStateOf(me.theme) }
    var error by remember { mutableStateOf("") }
    val allowed = Api.config?.optJSONArray("themes")?.strings()
    Sheet(onClose) {
        Text(t("السؤال اللي الناس هتشوفه", "The question people will see"), style = big.copy(fontSize = 28.sp), modifier = Modifier.padding(bottom = 12.dp))
        Field(text, { text = it.replace("\n", " ").take(100) }, lines = 2)
        if (Api.on("cards")) Text(t("أو اختار كارت جاهز", "Or pick a ready card"), style = strong, modifier = Modifier.padding(top = 16.dp, bottom = 8.dp))
        if (Api.on("cards")) GAMES.filter { allowed == null || it.theme in allowed }.chunked(2).forEach { pair ->
            Row(Modifier.fillMaxWidth().padding(bottom = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                pair.forEach { g -> GameCard(g, text == t(g.ask.first, g.ask.second), Modifier.weight(1f)) { text = t(g.ask.first, g.ask.second); theme = g.theme } }
                if (pair.size == 1) Spacer(Modifier.weight(1f))
            }
        }
        if (theme != me.theme) Text(t("الكارت ده هيغيّر لون صفحتك كمان.", "This card changes your page colour too."), style = fine, color = l.soft)
        if (error.isNotEmpty()) Err(error)
        Btn(t("احفظ السؤال", "Save question"), { scope.launch { try { onSave(if (theme != me.theme) Api.update("prompt" to text.trim(), "theme" to theme) else Api.update("prompt" to text.trim())) } catch (e: Fail) { error = why(e) } } }, wide = true, modifier = Modifier.padding(top = 8.dp))
    }
}
