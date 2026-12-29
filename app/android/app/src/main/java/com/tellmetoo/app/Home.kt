package com.tellmetoo.app

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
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
fun Home(me: Me, setMe: (Me) -> Unit, onSettings: () -> Unit, onOut: () -> Unit, onFollowing: () -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var box by remember { mutableStateOf("inbox") }
    var page by remember { mutableStateOf<Page?>(null) }
    var error by remember { mutableStateOf("") }
    var refreshing by remember { mutableStateOf(false) }
    var open by remember { mutableStateOf<Long?>(null) }
    var editing by remember { mutableStateOf(false) }
    var note by remember { mutableStateOf("") }
    var bell by remember { mutableStateOf(!Checker.on && !Api.store.getBoolean("bellAsked", false)) }

    suspend fun load(more: Boolean = false) {
        error = ""
        try {
            val r = Api.messages(box, if (more) page?.next else null)
            page = if (more && page != null) r.copy(items = page!!.items + r.items) else r
            if (!more && box == "inbox") { val m = Api.me(); setMe(m); Checker.seen(context, m.unread) }
        } catch (e: Fail) { if (Api.token == null) onOut() else error = why(e) }
    }
    LaunchedEffect(box) { page = null; load() }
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
                item { MyLink(me, setMe, onSettings, onEdit = { editing = true }, onNote = { note = it }, onFollowing = onFollowing) }
                item {
                    Column(Modifier.padding(horizontal = 22.dp).padding(top = 22.dp)) {
                        if (bell) Row(Modifier.fillMaxWidth().padding(bottom = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(t("تحب نبّهك لما توصل رسالة؟ ", "Want to know when a message arrives? "), modifier = Modifier.weight(1f, fill = false))
                            Link(t("شغّل الإشعارات", "Turn on notifications"), { bellOn() })
                        }
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(if (box == "inbox") t("رسايلك", "Your messages") else t("المتفلتر", "Filtered"), style = big.copy(fontSize = 30.sp))
                            if ((page?.filtered ?: 0) > 0 || box == "filtered") Link(
                                if (box == "inbox") t("المتفلتر (${num(page!!.filtered.toLong())})", "Filtered (${page!!.filtered})") else t("رجوع لرسايلك", "Back to messages"),
                                { box = if (box == "inbox") "filtered" else "inbox" })
                        }
                        if (box == "filtered") Text(t("شتايم ولينكات وأرقام وكلمات إنت مخبّيها. بتتمسح لوحدها بعد ٣٠ يوم.", "Insults, links, numbers and words you chose to hide. Deleted after 30 days."), style = fine, color = l.soft)
                        if (error.isNotEmpty()) Row(verticalAlignment = Alignment.CenterVertically) { Err(error); Spacer(Modifier.width(10.dp)); Link(t("حمّل تاني", "Reload"), { scope.launch { load() } }) }
                        if (page != null && page!!.items.isEmpty()) Text(
                            if (box == "inbox") t("لسه مفيش رسايل. حط اللينك في الستوري أو البايو، وأول رسالة هتظهر هنا.", "No messages yet. Put your link in your story or bio, and the first one will show up here.")
                            else t("مفيش حاجة هنا.", "Nothing here."), modifier = Modifier.padding(vertical = 20.dp))
                        Spacer(Modifier.height(10.dp))
                    }
                }
                items(page?.items.orEmpty(), key = { it.id }) { m ->
                    Column(Modifier.animateItem().fillMaxWidth().clickable(role = Role.Button) {
                        open = m.id
                        if (!m.read) scope.launch { runCatching { Api.act(m.id, "read") }.getOrNull()?.let { change(m.id, it) } }
                    }) {
                        HorizontalDivider(color = l.ink, thickness = 1.dp)
                        Column(Modifier.padding(horizontal = 22.dp, vertical = 14.dp)) {
                            Text(m.text, style = if (m.read) bodyStyle else strong, maxLines = 4, overflow = TextOverflow.Ellipsis)
                            Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                                if (!m.read) Text(t("جديدة", "New"), style = fine, color = Color.Black, modifier = Modifier.background(Yellow).padding(horizontal = 7.dp))
                                Text((if (!m.read) " " else "") + ago(m.at) + (if (m.reply != null) t("، اتردّ عليها", ", replied") else ""), style = fine, color = l.soft)
                            }
                        }
                    }
                }
                item {
                    if (page?.items?.isNotEmpty() == true) HorizontalDivider(color = l.ink, thickness = 1.dp)
                    if (page?.next != null) Btn(t("رسايل أقدم", "Older messages"), { scope.launch { load(true) } }, line = true, wide = true, modifier = Modifier.padding(22.dp))
                    Spacer(Modifier.height(40.dp))
                }
            }
        }
        if (note.isNotEmpty()) Text(note, style = strong, color = l.btnInk, modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(20.dp).background(l.btn).padding(horizontal = 18.dp, vertical = 10.dp))
    }

    page?.items?.find { it.id == open }?.let { m ->
        MessageSheet(m, me, onClose = { open = null }, onChange = { x ->
            change(m.id, x)
            if (x == null || x.filtered != m.filtered) { open = null; if (m.filtered) scope.launch { load() } }
        })
    }
    if (editing) QuestionSheet(me, onClose = { editing = false }, onSave = { setMe(it); editing = false })
}

@Composable
private fun MyLink(me: Me, setMe: (Me) -> Unit, onSettings: () -> Unit, onEdit: () -> Unit, onNote: (String) -> Unit, onFollowing: () -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    Ink(l.posterText) {
        Column(Modifier.fillMaxWidth().background(l.poster).statusBarsPadding().padding(start = 22.dp, end = 22.dp, top = 10.dp, bottom = 24.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                Logo(28.dp, l.posterText, if (l.dark) l.c else Color.White)
                Link(t("الإعدادات", "Settings"), onSettings)
            }
            Row(Modifier.padding(top = 20.dp).clickable(role = Role.Button, onClick = onSettings), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Face(me.who, 56.dp)
                Who(me.who)
                if (me.plus) PlusPill()
            }
            Text(me.ask, style = big, color = l.posterInk, modifier = Modifier.padding(top = 14.dp))
            Link(t("غيّر السؤال", "Change the question"), onEdit)
            Text("\u2066${me.link}\u2069", style = strong, modifier = Modifier.padding(top = 4.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(when (me.followers) { 0 -> t("لسه محدش بيتابعك", "No followers yet"); 1 -> t("شخص واحد بيتابعك", "1 follower"); else -> t("${num(me.followers.toLong())} بيتابعوك", "${num(me.followers.toLong())} followers") })
                Text(t("، ", ", "))
                Link(t("اللي بتتابعهم", "People you follow"), onFollowing)
            }
            val set = Api.config?.optJSONObject("question")
            val daily = if (set != null) t(set.optString("ar").ifEmpty { set.optString("en") }, set.optString("en").ifEmpty { set.optString("ar") }) else today().let { t(it.first, it.second) }
            if (me.prompt != daily) Column(Modifier.padding(top = 14.dp).fillMaxWidth().border(2.dp, l.posterText, androidx.compose.foundation.shape.RoundedCornerShape(4.dp)).padding(horizontal = 14.dp, vertical = 10.dp)) {
                Text(t("سؤال النهارده من TellMeToo", "Today’s question from TellMeToo"), style = fine)
                Text(daily, style = strong)
                Link(t("خليه سؤالي", "Use it"), { scope.launch { try { setMe(Api.update("prompt" to daily)); onNote(t("بقى سؤالك", "It’s your question now")) } catch (e: Fail) { onNote(why(e)) } } })
            }
            if (me.paused) Text(t("الاستقبال متوقف. شغّله من الإعدادات.", "You’ve paused messages. Turn them back on in settings."), style = strong, modifier = Modifier.padding(top = 6.dp))
            Row(Modifier.padding(top = 18.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Btn(t("صورة للستوري", "Picture for your story"), {
                    onNote(t("بنجهّز الصورة…", "Making the picture…"))
                    scope.launch { shareStory(context, drawStory(context, me.theme, me.ask, url = me.link), "https://${me.link}") }
                })
                Btn(t("شارك اللينك", "Share link"), { shareText(context, "${me.ask}\nhttps://${me.link}") }, line = true)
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
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) { Link(t("قفل", "Close"), onClose) }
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
private fun MessageSheet(m: Message, me: Me, onClose: () -> Unit, onChange: (Message?) -> Unit) {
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
    }
    val ready = text.isNotBlank() || pic != null

    fun act(name: String, body: JSONObject = JSONObject()) = scope.launch {
        busy = true; error = ""
        try { val r = Api.act(m.id, name, body); if (name == "reply") writing = false; onChange(r) } catch (e: Fail) { error = why(e) } finally { busy = false }
    }
    Sheet(onClose) {
        Text(t("وصلتك ${ago(m.at)}", "Received ${ago(m.at)}"), style = fine, color = l.soft)
        Text(m.text, style = big.copy(fontSize = 30.sp, lineHeight = 39.sp),
            color = if (l.dark) l.c else l.ink, modifier = Modifier.padding(vertical = 12.dp))
        if (writing) {
            Field(text, { text = it.take(500) }, hint = t("اكتب ردك…", "Write your reply…"), lines = 3)
            val shown = pic
            if (shown != null) Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.width(110.dp)) { ReplyPic(shown, t("الصورة اللي هترد بيها", "The picture you’re replying with")) }
                Link(t("شيل الصورة", "Remove picture"), { pic = null; newPic = null })
            } else if (Api.pictures) Link(t("رد بصورة", "Reply with a picture"), { pickPic.launch(androidx.activity.result.PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) })
            Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Btn(t("انشر الرد", "Publish reply"), { act("reply", reply(true)) }, enabled = !busy && ready)
                Btn(t("رد خاص", "Reply privately"), { act("reply", reply(false)) }, enabled = !busy && ready, line = true)
            }
            Text(t("المنشور بيظهر على صفحتك مع الرسالة. الخاص بيشوفه اللي بعت بس.", "Published replies appear on your page with the message. Private ones are seen only by whoever sent it."),
                style = fine, color = l.soft, modifier = Modifier.padding(top = 10.dp))
        } else {
            if (!m.reply.isNullOrEmpty()) Text(m.reply, style = strong)
            m.pic?.let { ReplyPic(it, t("الصورة اللي رديت بيها", "The picture you replied with"), Modifier.padding(vertical = 8.dp)) }
            Text(if (m.public) t("منشور على صفحتك", "Published on your page") else t("رد خاص", "Private reply"), style = fine, color = l.soft)
            Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Btn(t("صورة للستوري", "Picture for your story"), { scope.launch {
                    val pic = m.pic?.let { Api.bytes(it) }?.let { android.graphics.BitmapFactory.decodeByteArray(it, 0, it.size) }
                    shareStory(context, drawStory(context, me.theme, m.text, note = m.reply, url = me.link, pic = pic), "https://${me.link}")
                } })
                Btn(t("عدّل الرد", "Edit reply"), { writing = true }, line = true)
            }
        }
        if (error.isNotEmpty()) Err(error)
        HorizontalDivider(color = l.ink, thickness = 1.dp, modifier = Modifier.padding(top = 18.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
            if (m.filtered) Link(t("انقلها لرسايلك", "Move to messages"), { act("keep") })
            Link(t("امسح", "Delete"), { more = "delete" })
            Link(t("احظر", "Block"), { more = "block" })
            Link(t("بلّغ", "Report"), { more = "report" })
        }
        when (more) {
            "delete" -> Sure(t("الرسالة هتتمسح نهائي.", "The message will be gone for good."), t("امسح الرسالة", "Delete message"), !busy) { act("delete") }
            "block" -> Sure(t("كل رسايله هتتمسح ومش هيعرف يبعتلك من جهازه تاني. مش هنقوله.", "All their messages will be deleted and their device can’t write to you again. They won’t be told."),
                t("احظره", "Block them"), !busy) { act("block") }
            "report" -> {
                Text(t("هنراجع الرسالة، وهتختفي من عندك واللي بعتها هيتحظر. إيه المشكلة؟", "We’ll review it. It disappears from your inbox and the sender is blocked. What’s wrong with it?"), modifier = Modifier.padding(vertical = 8.dp))
                REASONS.forEach { (k, v) ->
                    HorizontalDivider(color = l.ink, thickness = 1.dp)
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

private val IDEAS = listOf(
    "إيه أول حاجة تيجي في بالك لما تسمع اسمي؟" to "What’s the first thing you think of when you hear my name?",
    "قولّي حاجة عمرك ما قلتهالي" to "Tell me something you’ve never told me",
    "اسألني أي حاجة وهرد" to "Ask me anything, I’ll answer",
    "إيه أكتر حاجة بتضايقك فيا؟" to "What annoys you most about me?",
)

@Composable
private fun QuestionSheet(me: Me, onClose: () -> Unit, onSave: (Me) -> Unit) {
    val l = look
    val scope = rememberCoroutineScope()
    var text by remember { mutableStateOf(me.prompt) }
    var error by remember { mutableStateOf("") }
    Sheet(onClose) {
        Text(t("السؤال اللي الناس هتشوفه", "The question people will see"), style = big.copy(fontSize = 28.sp), modifier = Modifier.padding(bottom = 12.dp))
        Field(text, { text = it.replace("\n", " ").take(100) }, lines = 2)
        Column(Modifier.padding(vertical = 12.dp)) {
            IDEAS.forEach { i ->
                HorizontalDivider(color = l.ink, thickness = 1.dp)
                Text(t(i.first, i.second), modifier = Modifier.fillMaxWidth().heightIn(min = 50.dp).clickable(role = Role.Button) { text = t(i.first, i.second) }.wrapContentHeight(Alignment.CenterVertically))
            }
        }
        if (error.isNotEmpty()) Err(error)
        Btn(t("احفظ السؤال", "Save question"), { scope.launch { try { onSave(Api.update("prompt" to text.trim())) } catch (e: Fail) { error = why(e) } } }, wide = true)
    }
}
