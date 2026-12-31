package com.tellmetoo.app

import android.view.HapticFeedbackConstants
import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

private fun icon(d: String) = PathParser().parsePathString(d).toPath()
val BELL = icon("M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 2.2H4.4zM10 21h4")
val SHARE = icon("M12 14.5V3.8M7.8 7.8 12 3.6l4.2 4.2M5 12.5v8h14v-8")
val PIN = icon("M9.2 3.5h5.6l-.9 5.6 3.6 3.9H6.5l3.6-3.9zM12 13v7.5")
private val FOLLOWER = icon("M12 3.5a4 4 0 1 1 0 8a4 4 0 0 1 0-8zM4.5 20.5c0-4.2 3.4-6.5 7.5-6.5s7.5 2.3 7.5 6.5z")
private val NOTE = icon("M3 5.5h18v13H3zM3.5 6l8.5 7 8.5-7")
private val LOVE = icon("M12 20.3s-7.6-4.7-9.4-9.4C1.4 7.7 3.5 4.4 6.9 4.4c2.1 0 3.7 1.2 5.1 3.1 1.4-1.9 3-3.1 5.1-3.1 3.4 0 5.5 3.3 4.3 6.5-1.8 4.7-9.4 9.4-9.4 9.4z")

/** Opened from a shared link: tellmetoo.pages.dev/a/123 lands on that answer. */
object Links { var answer by mutableStateOf<Long?>(null); var place by mutableStateOf<String?>(null); var message by mutableStateOf<Long?>(null); var support by mutableStateOf(false); var sent by mutableStateOf(false) }

/** A little vibration where something is confirmed, such as a like. */
@Composable
fun rememberTick(): () -> Unit { val view = LocalView.current; return { view.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK) } }

/** Three dots, drawn, for "more". */
@Composable
fun Dots(color: Color) = Canvas(Modifier.size(22.dp)) {
    val r = size.width / 11f
    for (i in -1..1) drawCircle(color, r, Offset(size.width / 2 + i * size.width / 3.2f, size.height / 2))
}

@Composable
fun IconBtn(label: String, onClick: () -> Unit, content: @Composable () -> Unit) =
    Box(Modifier.size(44.dp).clip(RoundedCornerShape(22.dp)).clickable(role = Role.Button, onClick = onClick).semantics { contentDescription = label }, contentAlignment = Alignment.Center) { content() }

/** The bell at the top of Home, Explore and your profile; the number is what is new since you last looked. */
@Composable
fun Bell(n: Int, color: Color, onClick: () -> Unit) {
    IconBtn(if (n > 0) t("النشاط، $n جديد", "Activity, $n new") else t("النشاط", "Activity"), onClick) {
        Box {
            Glyph(BELL, 24.dp, color)
            if (n > 0) Text(if (n > 99) "99+" else num(n.toLong()), style = fine.copy(fontSize = 11.sp, lineHeight = 14.sp), color = Color.Black,
                modifier = Modifier.align(Alignment.TopEnd).offset(x = 9.dp, y = (-6).dp).clip(RoundedCornerShape(8.dp)).background(Yellow).border(1.5.dp, look.page, RoundedCornerShape(8.dp)).padding(horizontal = 5.dp))
        }
    }
}

/** Empty places get a small drawing made of the same folded notes as the logo. */
@Composable
fun Art(kind: String, modifier: Modifier = Modifier) {
    val l = look
    val notes = when (kind) {
        "activity" -> listOf(Triple(COLORS.getValue("green"), 8f, Offset(66f, 24f)), Triple(Yellow, -6f, Offset(34f, 8f)))
        "answers" -> listOf(Triple(COLORS.getValue("red"), -7f, Offset(30f, 22f)), Triple(Yellow, 5f, Offset(58f, 6f)))
        else -> listOf(Triple(COLORS.getValue("pink"), -9f, Offset(18f, 30f)), Triple(COLORS.getValue("blue"), 7f, Offset(70f, 18f)), Triple(Yellow, -2f, Offset(44f, 4f)))
    }
    val shown = remember { Animatable(0f) }
    LaunchedEffect(Unit) { shown.animateTo(1f, spring(Spring.DampingRatioMediumBouncy, Spring.StiffnessLow)) }
    Canvas(modifier.size(200.dp, 120.dp).semantics { }) {
        scale(size.width / 200f, Offset.Zero) {
            notes.forEachIndexed { i, (c, r, at) ->
                val k = (shown.value * notes.size - i).coerceIn(0f, 1f)
                translate(at.x, at.y + (1 - k) * 24f) {
                    rotate(r * k, Offset(45f, 45f)) {
                        scale(.9f, Offset.Zero) {
                            drawPath(sheet, c.copy(alpha = k)); drawPath(sheet, l.ink.copy(alpha = k), style = Stroke(3f, join = StrokeJoin.Round))
                            drawPath(fold, l.page.copy(alpha = k)); drawPath(fold, l.ink.copy(alpha = k), style = Stroke(3f, join = StrokeJoin.Round))
                        }
                    }
                }
            }
            val mark = when (kind) { "activity" -> BELL; "answers" -> icon("M5 8h14M5 12h14M5 16h9"); else -> LOVE }
            translate(78f, 36f) { scale(1.8f, Offset.Zero) { drawPath(mark, l.ink.copy(alpha = shown.value.coerceIn(0f, 1f)), style = Stroke(1.9f, cap = StrokeCap.Round, join = StrokeJoin.Round)) } }
        }
    }
}

/** Shapes of answers while they load, so the screen never jumps. */
@Composable
fun Ghosts(n: Int = 3) {
    val l = look
    val pulse by rememberInfiniteTransition(label = "ghost").animateFloat(1f, .45f, infiniteRepeatable(tween(900), RepeatMode.Reverse), label = "ghost")
    Column(Modifier.alpha(pulse).semantics { contentDescription = t("بيحمّل", "Loading") }) {
        repeat(n) {
            HorizontalDivider(color = l.rule, thickness = 1.dp)
            Column(Modifier.padding(horizontal = 22.dp, vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(Modifier.size(150.dp, 40.dp).clip(RoundedCornerShape(4.dp)).background(l.off))
                Box(Modifier.fillMaxWidth().height(52.dp).clip(RoundedCornerShape(4.dp)).background(l.off))
                Box(Modifier.fillMaxWidth(.9f).height(14.dp).clip(RoundedCornerShape(4.dp)).background(l.off))
                Box(Modifier.fillMaxWidth(.55f).height(14.dp).clip(RoundedCornerShape(4.dp)).background(l.off))
            }
        }
    }
}

@Composable
fun Empty(kind: String, title: String, body: String, action: (@Composable () -> Unit)? = null) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Art(kind, Modifier.padding(bottom = 12.dp))
        Text(title, style = strong, textAlign = TextAlign.Center)
        Text(body, color = look.soft, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 4.dp).widthIn(max = 320.dp))
        action?.let { Box(Modifier.padding(top = 14.dp)) { it() } }
    }
}

fun answerLink(id: Long) = "https://${BuildConfig.API_HOST}/a/$id"

/** Share, copy, open, report; for your own answers pin and take off your page. */
@Composable
fun AnswerMenu(a: Answer, mine: Boolean, pinned: Boolean, onOpen: ((Long) -> Unit)?, onPin: (() -> Unit)?, onGone: (() -> Unit)?, onClose: () -> Unit, onPass: (() -> Unit)? = null) {
    val l = look
    val context = LocalContext.current
    val clip = LocalClipboardManager.current
    val scope = rememberCoroutineScope()
    var step by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var done by remember { mutableStateOf("") }
    fun run(f: suspend () -> Unit, note: String) = scope.launch { busy = true; error = ""; try { f(); done = note } catch (e: Fail) { error = why(e) } finally { busy = false } }
    @Composable fun Choice(label: String, red: Boolean = false, onClick: () -> Unit) {
        HorizontalDivider(color = l.rule, thickness = 1.dp)
        Text(label, style = strong, color = if (red) l.red else l.ink, modifier = Modifier.fillMaxWidth().clickable(enabled = !busy, role = Role.Button, onClick = onClick).padding(vertical = 14.dp))
    }
    Sheet(onClose) {
        if (step == "boost") { BoostForm(a, onClose); return@Sheet }
        if (done.isNotEmpty()) {
            Text(done, style = big.copy(fontSize = 26.sp, lineHeight = 32.sp))
            Btn(t("تمام", "OK"), onClose, wide = true, modifier = Modifier.padding(top = 16.dp)); return@Sheet
        }
        if (error.isNotEmpty()) Err(error)
        when (step) {
            "report" -> {
                Text(t("إيه المشكلة في الرد ده؟", "What’s wrong with this answer?"), style = big.copy(fontSize = 26.sp, lineHeight = 32.sp))
                Text(t("${a.who.name} مش هيعرف إنك بلّغت.", "${a.who.name} won’t know you reported it."), style = fine, color = l.soft, modifier = Modifier.padding(vertical = 6.dp))
                REASONS.forEach { (k, v) -> Choice(t(v.first, v.second)) { run({ Api.reportAnswer(a.id, k) }, t("وصلنا بلاغك وهنراجعه.", "We got your report and will review it.")) } }
            }
            "hide" -> {
                Text(t("تشيل الرد من صفحتك؟", "Take this answer off your page?"), style = big.copy(fontSize = 26.sp, lineHeight = 32.sp))
                Text(t("الرسالة هتفضل عندك في رسايلك، والرد مش هيظهر لحد غيرك. اللايكات اللي عليه هتروح.", "The message stays in your inbox and only you will see the reply. Its likes go away."), modifier = Modifier.padding(vertical = 10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Btn(t("شيله", "Take it off"), { run({ Api.unpublish(a.id); onGone?.invoke() }, t("الرد اتشال من صفحتك.", "Taken off your page.")) }, Modifier.weight(1f), enabled = !busy, danger = true)
                    Btn(t("سيبه", "Keep it"), { step = "" }, Modifier.weight(1f), line = true)
                }
            }
            else -> {
                Text(t("الرد ده", "This answer"), style = big.copy(fontSize = 26.sp, lineHeight = 32.sp), modifier = Modifier.padding(bottom = 8.dp))
                Choice(t("شارك الرد", "Share this answer")) { onClose(); shareText(context, "${a.text}\n${answerLink(a.id)}") }
                Choice(t("انسخ لينك الرد", "Copy link to answer")) { clip.setText(AnnotatedString(answerLink(a.id))); done = t("اللينك اتنسخ.", "Link copied.") }
                if (onOpen != null) Choice(t("افتح الرد لوحده", "Open on its own")) { onClose(); onOpen(a.id) }
                if (mine) {
                    Choice(if (pinned) t("شيل التثبيت", "Unpin") else t("ثبّته في أول صفحتك", "Pin to the top of your page")) {
                        run({ Api.pin(a.id, !pinned); onPin?.invoke() }, if (pinned) t("الرد مبقاش مثبّت.", "Unpinned.") else t("الرد اتثبّت في أول صفحتك.", "Pinned to the top of your page."))
                    }
                    if (Api.opened("boosts")) Choice(t("روّج الرد في استكشف", "Promote in Explore")) { step = "boost" }
                    Choice(t("شيله من صفحتك", "Take off your page"), red = true) { step = "hide" }
                } else {
                    if (onPass != null && Api.on("notInterested")) Choice(t("مش مهتم", "Not interested")) {
                        scope.launch { busy = true; error = ""; try { Api.pass(a.id); android.widget.Toast.makeText(context, t("مش هنعرضه عليك تاني", "You won’t see it again"), android.widget.Toast.LENGTH_SHORT).show(); onClose(); onPass() } catch (e: Fail) { error = why(e) } finally { busy = false } }
                    }
                    Choice(t("بلّغ عن الرد", "Report this answer"), red = true) { step = "report" }
                }
                HorizontalDivider(color = l.rule, thickness = 1.dp)
            }
        }
    }
}

// --- Activity: what happened around your answers. Counts only, like followers. ---

@Composable
fun ActivityScreen(me: Me, setMe: (Me) -> Unit, onAnswer: (Long) -> Unit, onInbox: () -> Unit = {}, onProfile: () -> Unit = {}, onBack: () -> Unit, onOpen: (String) -> Unit = {}) {
    val l = look
    var list by remember { mutableStateOf<List<Happening>?>(null) }
    var error by remember { mutableStateOf("") }
    var news by remember { mutableStateOf<List<org.json.JSONObject>>(emptyList()) }
    // Notices from the TellMeToo team, newest first; opening Activity marks them read.
    LaunchedEffect(Unit) { runCatching { news = Api.call("GET", "/notices").optJSONArray("items").objects().take(5); news.firstOrNull()?.let { Api.call("POST", "/notices/seen", org.json.JSONObject().put("id", it.getLong("id"))) } } }
    LaunchedEffect(Unit) {
        try { list = Api.activity(); if (me.activity > 0) { runCatching { Api.seen() }; setMe(me.copy(activity = 0)) } } catch (e: Fail) { error = why(e) }
    }
    LazyColumn(Modifier.fillMaxSize().background(l.page)) {
        item {
            Row(Modifier.fillMaxWidth().statusBarsPadding().padding(start = 22.dp, end = 22.dp, top = 12.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(t("النشاط", "Activity"), style = big.copy(fontSize = 34.sp, lineHeight = 40.sp), color = if (l.dark) l.c else l.ink, modifier = Modifier.weight(1f))
                Link(t("رجوع", "Back"), onBack)
            }
            news.forEach { n ->
                Column(Modifier.padding(horizontal = 22.dp, vertical = 6.dp).fillMaxWidth().clip(PaperShape(18.dp)).background(l.c).border(2.dp, Color.Black, PaperShape(18.dp)).padding(start = 14.dp, end = 14.dp, top = 10.dp, bottom = 20.dp)) {
                    Text(t("من فريق TellMeToo", "From the TellMeToo team") + " · " + ago(n.getLong("at")), style = fine, color = Color.Black)
                    n.str("title")?.let { Text(it, style = strong, color = Color.Black) }
                    Text(n.optString("text"), color = Color.Black)
                }
            }
            if (error.isNotEmpty()) Column(Modifier.padding(horizontal = 22.dp)) { Err(error) }
            if (list == null && error.isEmpty()) Ghosts(2)
            if (list?.isEmpty() == true) Empty("activity", t("لسه مفيش جديد.", "Nothing new yet."),
                t("لما توصلك رسالة، أو حد يعمل لايك على ردودك أو يبدأ يتابعك، هتلاقيه هنا. محدش غيرك بيشوف النشاط ده، ومحدش بيعرف مين بيتابع.", "New messages, likes on your answers and new followers show here. Only you see this, and nobody sees who follows."))
        }
        items(list.orEmpty(), key = { it.kind + it.at + (it.id ?: 0) }) { h ->
            HorizontalDivider(color = l.rule, thickness = 1.dp)
            val line = if (h.kind == "message") (if (h.n == 1) t("وصلتك رسالة جديدة", "You got a new message") else t("وصلك ${num(h.n.toLong())} رسايل جديدة", "You got ${num(h.n.toLong())} new messages"))
                else if (h.kind == "follow") (if (h.n == 1) t("حد جديد بدأ يتابعك", "Someone new followed you") else t("${num(h.n.toLong())} ناس جداد بدأوا يتابعوك", "${num(h.n.toLong())} new people followed you"))
                else if (h.who.isNotEmpty()) (if (h.n == 1) t("لايك من ${h.who[0].name} على ردك", "${h.who[0].name} liked your answer") else t("لايك من ${h.who[0].name} و${num(h.n - 1L)} كمان على ردك", "${h.who[0].name} and ${h.n - 1} more liked your answer"))
                else (if (h.n == 1) t("حد عمل لايك على ردك", "Someone liked your answer") else t("${num(h.n.toLong())} عملوا لايك على ردك", "${num(h.n.toLong())} people liked your answer"))
            Row(Modifier.fillMaxWidth().animateItem().background(if (h.new) Brush.horizontalGradient(listOf(l.c.copy(alpha = .28f), Color.Transparent)) else Brush.horizontalGradient(listOf(Color.Transparent, Color.Transparent)))
                .then(if (h.kind == "message") Modifier.clickable(role = Role.Button) { onInbox() } else if (h.kind == "follow") Modifier.clickable(role = Role.Button) { onProfile() } else if (h.id != null) Modifier.clickable(role = Role.Button) { onAnswer(h.id) } else Modifier).padding(horizontal = 22.dp, vertical = 14.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
                // A like with a name shows their picture, which opens their page; the rest of the line opens the answer.
                val liker = if (h.kind == "like") h.who.firstOrNull() else null
                if (liker != null) Box(Modifier.clickable(role = Role.Button) { onOpen(liker.handle) }) { Face(liker, 40.dp) }
                else Box(Modifier.size(40.dp).clip(PaperShape(14.dp)).background(when (h.kind) { "follow" -> l.c; "message" -> Yellow; else -> COLORS.getValue("pink") }).border(2.dp, Color.Black, PaperShape(14.dp)), contentAlignment = Alignment.Center) {
                    if (h.kind == "message") Glyph(NOTE, 20.dp, Color.Black) else Glyph(if (h.kind == "follow") FOLLOWER else LOVE, 20.dp, Color.Black, filled = true)
                }
                Column(Modifier.weight(1f)) {
                    Text(line, style = strong)
                    if (h.text.isNotEmpty()) Text(h.text, color = l.soft, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(ago(h.at), style = fine, color = l.soft)
                }
            }
        }
        item {
            if (!list.isNullOrEmpty()) { HorizontalDivider(color = l.rule, thickness = 1.dp); Text(t("محدش غيرك بيشوف النشاط ده.", "Only you see this."), style = fine, color = l.soft, modifier = Modifier.padding(22.dp)) }
            Spacer(Modifier.height(30.dp))
        }
    }
}

// --- one answer on its own, from a shared link or from Activity ---

@Composable
fun AnswerScreen(id: Long, onOpen: (String) -> Unit, onBack: () -> Unit) {
    val l = look
    var a by remember { mutableStateOf<Pair<Answer, Boolean>?>(null) }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(id) { try { a = Api.answer(id) } catch (e: Fail) { error = if (e.code == "no_message") t("الرد ده مبقاش موجود.", "This answer isn’t here any more.") else why(e) } }
    LazyColumn(Modifier.fillMaxSize().background(l.page)) {
        item {
            Row(Modifier.fillMaxWidth().statusBarsPadding().padding(start = 22.dp, end = 22.dp, top = 12.dp, bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Logo(22.dp, l.ink, if (l.dark) l.c else Color.White); Spacer(Modifier.weight(1f)); Link(t("رجوع", "Back"), onBack)
            }
            if (error.isNotEmpty()) Empty("answers", error, t("ممكن صاحبه شاله من صفحته.", "Its owner may have taken it off their page."))
            val x = a
            if (x == null && error.isEmpty()) Ghosts(1)
            if (x != null) {
                HorizontalDivider(color = l.rule, thickness = 1.dp)
                AnswerCard(x.first, true, onOpen, { y -> a = y to x.second }, mine = x.second, onAlone = null, onGone = { error = t("الرد اتشال من صفحتك.", "Taken off your page.") })
                HorizontalDivider(color = l.rule, thickness = 1.dp)
                if (!x.second) Column(Modifier.padding(22.dp).fillMaxWidth().background(COLORS[x.first.theme] ?: Yellow).border(2.dp, Color.Black).padding(18.dp)) {
                    Text(t("عندك سؤال لـ ${x.first.who.name}؟", "Got a question for ${x.first.who.name}?"), style = strong, color = Color.Black)
                    Text(t("ابعتله من غير ما يعرف إنت مين.", "Ask without them knowing who you are."), color = Color.Black, modifier = Modifier.padding(bottom = 12.dp))
                    Btn(t("افتح صفحته", "Open their page"), { onOpen(x.first.handle) })
                }
            }
        }
    }
}

/** The first thing on screen while the account loads: the note drops in, tilts and settles. */
@Composable
fun Splash(ink: Color, flap: Color) {
    val k = remember { Animatable(0f) }
    LaunchedEffect(Unit) { k.animateTo(1f, spring(Spring.DampingRatioMediumBouncy, Spring.StiffnessLow)) }
    Box(Modifier.graphicsLayer { val s = .6f + .4f * k.value; scaleX = s; scaleY = s; rotationZ = -12f * (1 - k.value); translationY = -60f * (1 - k.value); alpha = k.value.coerceIn(0f, 1f) }) { Mark(96.dp, ink, flap) }
}
