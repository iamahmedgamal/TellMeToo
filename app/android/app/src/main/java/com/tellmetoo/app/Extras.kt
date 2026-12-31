package com.tellmetoo.app

import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.platform.LocalLayoutDirection
import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

private fun ic(d: String) = PathParser().parsePathString(d).toPath()
val PEN = ic("M4 20l1-4.5L15.8 4.7a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.5 19zM13.5 7l3.5 3.5")
val MIC = ic("M12 3.5a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3")
val STORY = ic("M7 2.5h10a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 20V4A1.5 1.5 0 0 1 7 2.5zM9 7.5h6M9 11h6M9 14.5h3.5")
val FLAME = ic("M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.4 3.6-8.3.6 1.6 1.6 2.6 2.6 3 .2-2.6 1.1-4.8 3.2-6.5-.3 3.3 3.6 5.8 3.6 11.3 0 3.4-2.6 6.7-6.5 6.7z")
val ASK = ic("M4.5 5.5h15v10h-8l-4.5 4v-4h-2.5zM12 8.3v.01M12 10.3v2.5")
val PICTURE = ic("M3.5 5.5h17v13h-17zM3.5 15.5l5-5 4 4 3-3 5 5M15.5 8.5h.01")
val SORT = ic("M4 7h16M7 12h10M10 17h4")
val QRI = ic("M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2z")
private val PLAY = ic("M8 5.5v13l10.5-6.5z")
private val PAUSE = ic("M7 5h3.5v14H7zM13.5 5H17v14h-3.5z")

// --- crash reports: the exception and its frames only, saved and sent at the next start ---
object Crashes {
    fun install(context: Context) {
        val file = File(context.filesDir, "crash.txt")
        val before = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, e ->
            runCatching {
                // Class names and frames, never the exception's message: it could hold what someone wrote.
                val stack = generateSequence(e) { it.cause }.take(4).joinToString("\nCaused by: ") { x -> x.javaClass.name + "\n" + x.stackTrace.take(30).joinToString("\n") { "  at $it" } }
                file.writeText(e.javaClass.name + "\u0000" + stack)
            }
            before?.uncaughtException(thread, e)
        }
        if (file.exists()) kotlinx.coroutines.CoroutineScope(Dispatchers.IO).launch {
            val (title, stack) = file.readText().split('\u0000', limit = 2).let { it[0] to it.getOrElse(1) { "" } }
            if (Api.on("crashes")) Api.crash(title, stack)
            file.delete()
        }
    }
}

// --- the first-time steps: how it looks, what the link is, who can write, and sharing it ---
@Composable
fun Welcome(me: Me, mode: String, setMode: (String) -> Unit, setMe: (Me) -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var step by remember { mutableIntStateOf(0) }
    fun done() = scope.launch { setMe(runCatching { Api.update("welcomed" to true) }.getOrElse { me.copy(welcome = false) }) }
    Box(Modifier.fillMaxSize().background(if (l.dark) l.page else l.c).safeDrawingPadding().padding(20.dp), contentAlignment = Alignment.Center) {
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(6.dp)).background(l.paper).border(2.dp, if (l.dark) l.c else Color.Black, RoundedCornerShape(6.dp)).verticalScroll(rememberScrollState()).padding(22.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Logo(24.dp); Spacer(Modifier.weight(1f))
                repeat(4) { i -> Box(Modifier.padding(start = 5.dp).size(if (i == step) 20.dp else 8.dp, 8.dp).clip(RoundedCornerShape(4.dp)).background(if (i == step) l.ink else l.off)) }
            }
            val (title, body) = when (step) {
                0 -> t("أهلًا يا ${me.name}", "Welcome, ${me.name}") to t("الأول، تحب التطبيق شكله إيه؟ تقدر تغيّره من الإعدادات في أي وقت.", "First, how do you like it? You can change this in settings any time.")
                1 -> t("ده لينكك", "This is your link") to t("أي حد يفتحه يقدر يكتبلك.", "Anyone who opens it can write to you.")
                2 -> t("من غير اسم، أو باسمه", "Anonymous, or with a name") to t("اللي يكتبلك يختار يفضل مجهول أو يظهر باسمه. ولو عايز رسايل بأسماء بس، اقفل المجهول من الإعدادات.", "People choose to stay anonymous or show their name. Want names only? Turn off anonymous messages in settings.")
                else -> t("حطه في الستوري", "Put it in your story") to t("الصورة جاهزة بلونك وسؤالك. أول رسالة هتوصلك هنا.", "The picture is ready with your colour and question. Your first message lands here.")
            }
            Text(title, style = big.copy(fontSize = 32.sp, lineHeight = 38.sp), modifier = Modifier.padding(top = 18.dp, bottom = 6.dp))
            Text(body)
            when (step) {
                0 -> Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    listOf("light" to t("فاتح", "Light"), "dark" to t("غامق", "Dark")).forEach { (k, label) ->
                        val on = (mode == "dark") == (k == "dark")
                        Column(Modifier.weight(1f).clip(RoundedCornerShape(8.dp)).border(if (on) 3.dp else 2.dp, if (on) l.c else l.edge, RoundedCornerShape(8.dp)).clickable(role = Role.RadioButton) { setMode(k) }.padding(8.dp),
                            horizontalAlignment = Alignment.CenterHorizontally) {
                            LookShot(k == "dark"); Text(label, style = strong, modifier = Modifier.padding(top = 6.dp))
                        }
                    }
                }
                1 -> Text(me.link, style = strong.copy(fontSize = 18.sp), color = Color.Black, modifier = Modifier.padding(top = 12.dp).fillMaxWidth().clip(RoundedCornerShape(4.dp)).background(l.c).padding(12.dp))
                3 -> Column(Modifier.padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Btn(t("صورة للستوري", "Picture for your story"), { scope.launch { shareStory(context, drawStory(context, me.theme, me.ask, url = me.link), "https://${me.link}") } }, wide = true, icon = STORY)
                    Btn(t("ابعت اللينك", "Send the link"), { shareText(context, "https://${me.link}") }, wide = true, line = true)
                }
                else -> {}
            }
            Row(Modifier.fillMaxWidth().padding(top = 22.dp), verticalAlignment = Alignment.CenterVertically) {
                if (step < 3) { Link(t("تخطّي", "Skip"), { step = 3 }); Spacer(Modifier.weight(1f)); Btn(t("التالي", "Next"), { step++ }) }
                else Btn(t("يلا نبدأ", "Let’s go"), { done() }, wide = true)
            }
        }
    }
}
@Composable
private fun LookShot(dark: Boolean) {
    val bg = if (dark) Color(0xFF17171A) else Color.White
    val line = if (dark) Color(0xFF34343A) else Color(0xFFD9D9D9)
    Canvas(Modifier.fillMaxWidth().aspectRatio(0.75f).clip(RoundedCornerShape(5.dp)).background(bg).border(1.dp, line, RoundedCornerShape(5.dp))) {
        val w = size.width; val u = w / 10
        drawRect(if (dark) Color(0xFF161616) else Yellow, Offset.Zero, Size(w, u * 2.4f))
        if (dark) drawRect(Yellow, Offset(0f, u * 2.4f), Size(w, u * 0.2f))
        drawRect(Yellow, Offset(u, u * 3.2f), Size(w * 0.75f, u * 1.8f))
        drawRect(line, Offset(u, u * 5.6f), Size(w * 0.8f, u * 0.6f)); drawRect(line, Offset(u, u * 6.6f), Size(w * 0.55f, u * 0.6f))
        drawRect(if (dark) Yellow else Color.Black, Offset(u, u * 8f), Size(w * 0.5f, u * 1.3f))
    }
}

// --- streak and badges ---
@Composable
fun StreakChip(me: Me) {
    if (me.streak <= 0 || !Api.on("streak")) return
    Row(Modifier.clip(RoundedCornerShape(50)).background(Color.Black).padding(horizontal = 12.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Glyph(FLAME, 17.dp, Yellow, filled = true)
        Text(if (me.streak == 1) t("يوم واحد", "1 day") else t("${num(me.streak.toLong())} أيام ورا بعض", "${me.streak} days in a row"), style = strong.copy(fontSize = 14.sp, lineHeight = 20.sp), color = Yellow)
    }
}
private val BADGES = mapOf("answers" to ("ردود" to "Answers"), "likes" to ("لايكات" to "Likes"), "streak" to ("أيام ورا بعض" to "Streak"), "invites" to ("دعوات" to "Invites"))
@Composable
fun BadgesRow(list: List<Badge>) {
    val shown = list.filter { it.level > 0 }
    if (shown.isEmpty() || !Api.on("badges")) return
    FlowRow(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        shown.forEach { b -> val (ar, en) = BADGES[b.kind] ?: (b.kind to b.kind)
            Text(t(ar, en) + " " + "★".repeat(b.level), style = strong.copy(fontSize = 13.sp, lineHeight = 18.sp), color = Yellow, modifier = Modifier.clip(RoundedCornerShape(50)).background(Color.Black).padding(horizontal = 10.dp, vertical = 4.dp))
        }
    }
}

// --- questions TellMeToo picked for you, one more each day; unanswered ones wait ---
private val CARD_THEMES = listOf("yellow", "pink", "blue", "green", "red")
@Composable
fun QuestionsRow(me: Me, setMe: (Me) -> Unit, onAnswered: (Message) -> Unit) {
    val l = look
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf<List<Question>?>(null) }
    var open by remember { mutableStateOf<Question?>(null) }
    var note by remember { mutableStateOf("") }
    var asking by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { items = runCatching { Api.questions() }.getOrElse { emptyList() } }
    if (!Api.on("daily") || items == null) return
    Column(Modifier.fillMaxWidth().padding(top = 18.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 22.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(t("أسئلة ليك", "Questions for you"), style = big.copy(fontSize = 26.sp, lineHeight = 32.sp), modifier = Modifier.weight(1f))
            StreakChip(me)
        }
        if (note.isNotEmpty()) Text(note, style = fine, color = l.soft, modifier = Modifier.padding(horizontal = 22.dp))
        val list = items.orEmpty()
        if (list.isEmpty()) Text(t("جاوبت كل أسئلتك. دوس \"سؤال تاني\" لو عايز كمان.", "You’ve answered them all. Tap “Another question” for more."), style = fine, color = l.soft, modifier = Modifier.padding(horizontal = 22.dp, vertical = 6.dp))
        else Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 18.dp, vertical = 10.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            list.forEachIndexed { i, q ->
                Column(Modifier.width(270.dp).clip(RoundedCornerShape(6.dp)).background(COLORS[CARD_THEMES[(q.id % 5).toInt()]] ?: Yellow).border(2.dp, Color.Black, RoundedCornerShape(6.dp)).padding(16.dp)) {
                    Text(if (i == 0 && System.currentTimeMillis() / 1000 - q.at < 86400) t("سؤال النهارده", "Today’s question") else ago(q.at), style = fine.copy(fontWeight = FontWeight.SemiBold), color = Color.Black.copy(alpha = 0.7f))
                    Text(q.text, style = strong.copy(fontSize = 18.sp, lineHeight = 26.sp), color = Color.Black, modifier = Modifier.padding(vertical = 8.dp).heightIn(min = 78.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Ink(Color.Black) {
                            Box(Modifier.clip(RoundedCornerShape(50)).background(Color.Black).clickable(role = Role.Button) { open = q }.padding(horizontal = 18.dp, vertical = 8.dp)) { Text(t("جاوب", "Answer"), style = strong.copy(fontSize = 14.sp), color = Color.White) }
                            Btn(t("تخطّي", "Skip"), { scope.launch { runCatching { Api.skipQuestion(q.id) }; items = items.orEmpty().filter { it.id != q.id } } }, line = true, small = true)
                        }
                    }
                }
            }
        }
        Row(Modifier.padding(horizontal = 22.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Btn(t("سؤال تاني", "Another question"), { scope.launch {
                try { val q = Api.moreQuestion(); items = listOf(q) + items.orEmpty() } catch (e: Fail) { note = if (e.code == "no_question") t("خلّصت كل الأسئلة النهارده. ارجع بكرة.", "That’s all for today. Come back tomorrow.") else why(e) }
            } }, line = true, small = true)
            if (Api.on("selfAsk")) Btn(t("اسأل نفسك", "Ask yourself"), { asking = true }, line = true, small = true, icon = ASK)
        }
    }
    if (asking) AskSelfSheet(onClose = { asking = false }, onDone = { m -> asking = false; Links.message = m.id; Links.place = "messages" })
    open?.let { q -> AnswerQuestion(q, onClose = { open = null }, onDone = { m -> items = items.orEmpty().filter { it.id != q.id }; open = null; scope.launch { runCatching { setMe(Api.me()) } }; onAnswered(m) }) }
}
@Composable
private fun AnswerQuestion(q: Question, onClose: () -> Unit, onDone: (Message) -> Unit) {
    val l = look
    val scope = rememberCoroutineScope()
    val key = "draft-q${q.id}"
    var text by remember { mutableStateOf(Api.store.getString(key, "") ?: "") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    fun send(pub: Boolean) = scope.launch {
        busy = true; error = ""
        try { val m = Api.answerQuestion(q.id, text.trim(), pub); Api.store.edit().remove(key).apply(); onDone(m) } catch (e: Fail) { error = why(e) } finally { busy = false }
    }
    Sheet(onClose) {
        Text(t("سؤال من TellMeToo", "A question from TellMeToo"), style = fine, color = l.soft)
        Text(q.text, style = big.copy(fontSize = 28.sp, lineHeight = 34.sp), modifier = Modifier.padding(vertical = 10.dp))
        Field(text, { text = it.take(500); Api.store.edit().putString(key, text).apply() }, hint = t("اكتب ردك…", "Write your reply…"), lines = 3)
        if (error.isNotEmpty()) Err(error)
        Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Btn(t("انشر الرد", "Publish reply"), { send(true) }, enabled = !busy && text.isNotBlank())
            Btn(t("احفظه لنفسي", "Keep it private"), { send(false) }, enabled = !busy && text.isNotBlank(), line = true)
        }
        Text(t("ردك بيحسب في أيامك ورا بعض.", "Answering counts towards your streak."), style = fine, color = l.soft, modifier = Modifier.padding(top = 10.dp))
    }
}

// --- ask yourself ---
@Composable
fun AskSelfSheet(onClose: () -> Unit, onDone: (Message) -> Unit) {
    val l = look
    val scope = rememberCoroutineScope()
    var text by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    Sheet(onClose) {
        Text(t("اسأل نفسك", "Ask yourself"), style = big.copy(fontSize = 30.sp, lineHeight = 36.sp))
        Text(t("عندك حاجة نفسك تقولها؟ اكتب السؤال، وبعدها رد عليه وانشره زي أي سؤال وصلك.", "Something you want to talk about? Write the question, then answer it and publish it like any other."), style = fine, color = l.soft, modifier = Modifier.padding(vertical = 8.dp))
        Field(text, { text = it.take(500) }, hint = t("مثلًا: إيه أكتر حاجة اتعلمتها السنة دي؟", "e.g. What did you learn most this year?"), lines = 3)
        if (error.isNotEmpty()) Err(error)
        Btn(t("اسأل وجاوب", "Ask and answer"), { scope.launch { busy = true; error = ""; try { onDone(Api.askSelf(text.trim())) } catch (e: Fail) { error = why(e) } finally { busy = false } } },
            enabled = !busy && text.isNotBlank(), wide = true, modifier = Modifier.padding(top = 12.dp))
    }
}

// --- voice replies: play for everyone, record for Plus ---
private fun clock(s: Int) = "%d:%02d".format(s / 60, s % 60)
private val BARS = listOf(5, 9, 14, 8, 12, 18, 10, 6, 13, 17, 9, 12, 7, 15, 11, 8, 14, 6, 10, 13, 9, 16, 7, 11)
@Composable
fun VoicePlayer(url: String, secs: Int, modifier: Modifier = Modifier) {
    val l = look
    var player by remember { mutableStateOf<MediaPlayer?>(null) }
    var playing by remember { mutableStateOf(false) }
    var at by remember { mutableIntStateOf(0) }
    DisposableEffect(url) { onDispose { player?.release(); player = null } }
    LaunchedEffect(playing) { while (playing) { at = (player?.currentPosition ?: 0) / 1000; delay(200) } }
    fun flip() {
        val p = player
        if (p == null) {
            val src = if (url.startsWith("http") || url.startsWith("/data") || url.startsWith(File.separator)) url else Api.base + url
            player = MediaPlayer().apply {
                setDataSource(src); setOnPreparedListener { it.start(); playing = true }
                setOnCompletionListener { playing = false; at = 0; it.seekTo(0) }; setOnErrorListener { _, _, _ -> playing = false; true }; prepareAsync()
            }
        } else if (p.isPlaying) { p.pause(); playing = false } else { p.start(); playing = true }
    }
    val done = if (secs > 0) at.toFloat() / secs else 0f
    Row(modifier.padding(top = 10.dp).widthIn(max = 340.dp).clip(RoundedCornerShape(50)).border(2.dp, l.edge, RoundedCornerShape(50)).background(l.paper).padding(6.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(40.dp).clip(RoundedCornerShape(50)).background(l.c).clickable(role = Role.Button, onClickLabel = if (playing) t("وقّف", "Pause") else t("اسمع الرد", "Play the reply")) { flip() }, contentAlignment = Alignment.Center) {
            Glyph(if (playing) PAUSE else PLAY, 20.dp, Color.Black, filled = true)
        }
        Row(Modifier.weight(1f).padding(horizontal = 10.dp).height(24.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
            BARS.forEachIndexed { i, h -> Box(Modifier.width(3.dp).height(h.dp).clip(RoundedCornerShape(2.dp)).background(if (i.toFloat() / BARS.size < done) l.ink else l.off)) }
        }
        Text(clock(if (playing || at > 0) at else secs), style = fine, color = l.soft, modifier = Modifier.padding(end = 10.dp))
    }
}

/** Records up to [limit] seconds, compressed: Opus in Ogg where the phone has it, AAC otherwise. */
@Composable
fun VoiceRecorder(limit: Int, onDone: (File, String, Int) -> Unit, onError: (String) -> Unit) {
    val l = look
    val context = LocalContext.current
    var secs by remember { mutableIntStateOf(0) }
    var rec by remember { mutableStateOf<MediaRecorder?>(null) }
    val file = remember { File(context.cacheDir, "voice-${System.currentTimeMillis()}" + if (Build.VERSION.SDK_INT >= 29) ".ogg" else ".m4a") }
    val type = if (Build.VERSION.SDK_INT >= 29) "audio/ogg" else "audio/mp4"
    var started by remember { mutableLongStateOf(0L) }
    fun stop() {
        val r = rec ?: return; rec = null
        val s = ((System.currentTimeMillis() - started) / 1000).toInt().coerceAtMost(limit)
        runCatching { r.stop() }; r.release()
        if (s < 1) onError(t("التسجيل قصير قوي.", "That was too short.")) else onDone(file, type, s)
    }
    DisposableEffect(Unit) {
        val r = (if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else @Suppress("DEPRECATION") MediaRecorder())
        try {
            r.setAudioSource(MediaRecorder.AudioSource.MIC)
            if (Build.VERSION.SDK_INT >= 29) { r.setOutputFormat(MediaRecorder.OutputFormat.OGG); r.setAudioEncoder(MediaRecorder.AudioEncoder.OPUS) }
            else { r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4); r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC) }
            r.setAudioChannels(1); r.setAudioSamplingRate(24000); r.setAudioEncodingBitRate(24000)
            r.setOutputFile(file.absolutePath); r.prepare(); r.start(); started = System.currentTimeMillis(); rec = r
        } catch (e: Exception) { r.release(); onError(t("معرفناش نسجّل. جرّب تاني.", "Couldn’t record. Try again.")) }
        onDispose { rec?.let { runCatching { it.stop() }; it.release() }; rec = null }
    }
    LaunchedEffect(Unit) { while (rec != null || started == 0L) { delay(200); if (started > 0) { secs = ((System.currentTimeMillis() - started) / 1000).toInt(); if (secs >= limit) { stop(); break } } } }
    val blink by animateFloatAsState(if (secs % 2 == 0) 1f else 0.3f, tween(400), label = "rec")
    Row(Modifier.padding(top = 12.dp).fillMaxWidth().clip(RoundedCornerShape(50)).border(2.dp, l.red, RoundedCornerShape(50)).padding(horizontal = 14.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(12.dp).clip(RoundedCornerShape(50)).background(l.red.copy(alpha = blink)))
        Text("${clock(secs)} / ${clock(limit)}", style = fine, modifier = Modifier.padding(horizontal = 10.dp))
        Box(Modifier.weight(1f).height(4.dp).clip(RoundedCornerShape(2.dp)).background(l.off)) { Box(Modifier.fillMaxHeight().fillMaxWidth((secs.toFloat() / limit).coerceIn(0f, 1f)).background(l.red)) }
        Btn(t("خلّصت", "Done"), { stop() }, small = true, modifier = Modifier.padding(start = 10.dp))
    }
}
fun canRecord(context: Context) = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

// --- reactions ---
// Which ones are on offer is chosen in the dashboard; the server sends them with their pictures.
private val FIRST = listOf("heart" to "❤️", "fire" to "🔥", "clap" to "👏", "touched" to "🥹", "wow" to "😮")
private fun reactionSet(): List<Pair<String, String>> = Api.config?.optJSONArray("reactionSet")?.let { set -> (0 until set.length()).mapNotNull { i -> set.optJSONArray(i)?.let { it.optString(0) to it.optString(1) } } }?.ifEmpty { null } ?: FIRST
@Composable
fun ReactionsBar(a: Answer, onChange: (Answer) -> Unit) {
    if (!Api.on("reactions")) return
    val l = look
    val REACTIONS = reactionSet()
    val scope = rememberCoroutineScope()
    var open by remember { mutableStateOf(false) }
    var note by remember { mutableStateOf("") }
    fun set(k: String) = scope.launch {
        open = false
        try { val (r, mine) = Api.react(a.id, if (a.reaction == k) null else k); onChange(a.copy(reactions = r, reaction = mine)) }
        catch (e: Fail) { note = if (e.code == "sign_in") t("ادخل بحسابك عشان تتفاعل.", "Sign in to react.") else why(e) }
    }
    Column {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            a.reactions.forEach { (k, n) -> val on = a.reaction == k
                Text("${REACTIONS.firstOrNull { it.first == k }?.second ?: ""} ${num(n.toLong())}", style = fine.copy(fontWeight = FontWeight.SemiBold), color = if (on) Color.Black else l.ink,
                    modifier = Modifier.clip(RoundedCornerShape(50)).background(if (on) l.c else Color.Transparent).border(1.5.dp, if (on) l.c else l.edge, RoundedCornerShape(50)).clickable(role = Role.Button) { set(k) }.padding(horizontal = 8.dp, vertical = 3.dp))
            }
            Text(if (a.reaction != null && a.reactions.isEmpty()) REACTIONS.firstOrNull { it.first == a.reaction }?.second ?: "☺︎" else "☺︎", fontSize = 18.sp,
                modifier = Modifier.clip(RoundedCornerShape(50)).border(1.5.dp, l.edge, RoundedCornerShape(50)).clickable(role = Role.Button, onClickLabel = t("اتفاعل", "React")) { open = !open }.padding(horizontal = 9.dp, vertical = 1.dp))
        }
        if (open) Row(Modifier.padding(top = 6.dp).clip(RoundedCornerShape(50)).background(l.paper).border(2.dp, l.ink, RoundedCornerShape(50)).padding(horizontal = 6.dp, vertical = 2.dp)) {
            REACTIONS.forEach { (k, e) -> Text(e, fontSize = 24.sp, modifier = Modifier.clip(RoundedCornerShape(50)).background(if (a.reaction == k) l.c else Color.Transparent).clickable(role = Role.Button) { set(k) }.padding(horizontal = 6.dp, vertical = 2.dp)) }
        }
        if (note.isNotEmpty()) Text(note, style = fine, color = l.soft)
    }
}

// --- polls ---
@Composable
private fun Pic(path: String, modifier: Modifier) {
    val img = produceState<ImageBitmap?>(null, path) { value = Pics.load(path) }.value
    Box(modifier.background(look.off)) { if (img != null) Image(img, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
}
@Composable
fun PollsSection(list: List<Poll>, mine: Boolean, onChange: (List<Poll>) -> Unit) {
    if (!Api.on("polls") || (list.isEmpty() && !mine)) return
    val l = look
    var make by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(t("استطلاعات", "Polls"), style = big.copy(fontSize = 26.sp, lineHeight = 32.sp), modifier = Modifier.weight(1f))
            if (mine) Btn(t("استطلاع جديد", "New poll"), { make = true }, small = true)
        }
        if (list.isEmpty()) Text(t("اسأل الناس يختاروا بين حاجتين أو أكتر، بكلام أو بصور. التصويت من غير أسماء.", "Ask people to choose between options, in words or pictures. Votes are anonymous."), style = fine, color = l.soft)
        list.forEach { p -> PollCard(p, onChange = { x -> onChange(list.map { if (it.id == p.id) x else it }) }, onGone = { onChange(list.filter { it.id != p.id }) }) }
    }
    if (make) NewPoll(onClose = { make = false }, onDone = { make = false; onChange(listOf(it) + list) })
}
@Composable
fun PollCard(p: Poll, onChange: (Poll) -> Unit, onGone: () -> Unit) {
    val l = look
    val scope = rememberCoroutineScope()
    var note by remember { mutableStateOf("") }
    val shown = p.shown
    val top = p.options.maxOf { it.n ?: 0 }
    fun vote(i: Int) = scope.launch { try { onChange(Api.vote(p.id, i)) } catch (e: Fail) { note = if (e.code == "sign_in") t("ادخل بحسابك عشان تصوّت.", "Sign in to vote.") else why(e) } }
    Column(Modifier.padding(top = 12.dp).fillMaxWidth().clip(RoundedCornerShape(6.dp)).border(2.dp, l.edge, RoundedCornerShape(6.dp)).background(l.paper).padding(14.dp)) {
        // A finished poll is a result to read, not buttons to press.
        if (p.closed) Text(t("التصويت انتهى", "Voting has ended"), style = fine.copy(fontWeight = FontWeight.Bold), color = l.paper,
            modifier = Modifier.padding(bottom = 8.dp).clip(RoundedCornerShape(50)).background(l.ink).padding(horizontal = 12.dp, vertical = 2.dp))
        Text(p.title, style = strong.copy(fontSize = 18.sp))
        val pics = p.options.firstOrNull()?.pic != null
        if (pics) Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            p.options.forEachIndexed { i, o ->
                Box(Modifier.weight(1f).aspectRatio(0.75f).clip(RoundedCornerShape(6.dp)).border(if (p.voted == i) 3.dp else 2.dp, if (p.voted == i) l.c else l.ink, RoundedCornerShape(6.dp))
                    .clickable(enabled = !shown && !p.mine, role = Role.Button) { vote(i) }) {
                    Pic(o.pic!!, Modifier.fillMaxSize())
                    if (shown) {
                        Text("${o.pct}%", style = strong, color = Yellow, modifier = Modifier.padding(6.dp).clip(RoundedCornerShape(3.dp)).background(Color.Black).padding(horizontal = 6.dp))
                        Box(Modifier.align(Alignment.BottomStart).fillMaxWidth((o.pct ?: 0) / 100f).height(6.dp).background(l.c))
                    }
                }
            }
        } else Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            p.options.forEachIndexed { i, o ->
                val w by animateFloatAsState(if (shown) (o.pct ?: 0) / 100f else 0f, tween(500), label = "poll")
                val lead = shown && p.total > 0 && o.n == top
                Box(Modifier.fillMaxWidth().heightIn(min = if (p.closed) 40.dp else 48.dp).clip(RoundedCornerShape(6.dp))
                    .border(if (p.closed) 1.dp else 2.dp, if (p.voted == i) l.c else if (p.closed) l.off else l.ink, RoundedCornerShape(6.dp))
                    .then(if (p.closed) Modifier else Modifier.clickable(enabled = !shown && !p.mine, role = Role.Button) { vote(i) })) {
                    Box(Modifier.matchParentSize().fillMaxWidth(w).background(if (lead) l.c else l.off))
                    Row(Modifier.align(Alignment.CenterStart).fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        // English words stay on the reading side of an Arabic screen, away from the figure.
                        Text(o.text.orEmpty(), style = strong, color = if (lead) Color.Black else l.ink, modifier = Modifier.weight(1f),
                            textAlign = if (LocalLayoutDirection.current == LayoutDirection.Rtl) TextAlign.Right else TextAlign.Left)
                        if (shown) Text("${o.pct}%", style = strong, color = if (lead) Color.Black else l.ink)
                    }
                }
            }
        }
        Text(t("${num(p.total.toLong())} صوت", "${p.total} votes") + (if (p.closed) "" else " · " + ago(p.at)) +
            (if (!shown && !p.mine) " · " + t("النتيجة تبان بعد ما تصوّت", "Results show after you vote") else if (shown) " · " + t("مفيش أسماء، أعداد بس", "No names, only counts") else ""), style = fine, color = l.soft, modifier = Modifier.padding(top = 8.dp))
        if (note.isNotEmpty()) Text(note, style = fine, color = l.red)
        if (p.mine) Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (!p.closed) Btn(t("اقفل التصويت", "Close voting"), { scope.launch { runCatching { onChange(Api.closePoll(p.id)) } } }, line = true, small = true)
            Btn(t("امسح", "Delete"), { scope.launch { runCatching { Api.deletePoll(p.id); onGone() } } }, line = true, small = true)
        }
    }
}
@Composable
private fun NewPoll(onClose: () -> Unit, onDone: (Poll) -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var title by remember { mutableStateOf("") }
    var pics by remember { mutableStateOf(false) }
    val opts = remember { mutableStateListOf("", "") }
    val chosen = remember { mutableStateListOf<String>() }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) scope.launch {
            busy = true; error = ""
            try { val bytes = Pics.shrink(context, uri, "reply"); val r = Api.upload("reply", bytes); val id = r.getString("pic"); Pics.keep(r.getString("url"), bytes); chosen.add(id); pickedUrls[id] = r.getString("url") } catch (e: Fail) { error = why(e) } finally { busy = false }
        }
    }
    val ready = title.isNotBlank() && if (pics) chosen.size >= 2 else opts.count { it.isNotBlank() } >= 2
    Sheet(onClose) {
        Text(t("استطلاع جديد", "New poll"), style = big.copy(fontSize = 30.sp, lineHeight = 36.sp))
        Field(title, { title = it.take(120) }, label = t("السؤال", "Question"), hint = t("مثلًا: أنهي لبس أحلى؟", "e.g. Which outfit is better?"), modifier = Modifier.padding(top = 10.dp))
        Row(Modifier.padding(vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Btn(t("بالكلام", "Words"), { pics = false }, small = true, line = pics)
            if (Api.pictures) Btn(t("بالصور", "Pictures"), { pics = true }, small = true, line = !pics)
        }
        if (!pics) {
            opts.forEachIndexed { i, o -> Field(o, { opts[i] = it.take(60) }, hint = t("اختيار ${i + 1}", "Option ${i + 1}"), modifier = Modifier.padding(bottom = 8.dp)) }
            if (opts.size < 4) Btn(t("ضيف اختيار", "Add option"), { opts.add("") }, line = true, small = true)
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                chosen.forEach { id -> Box(Modifier.weight(1f).aspectRatio(0.75f).clip(RoundedCornerShape(6.dp))) { Pic(pickedUrls[id] ?: "", Modifier.fillMaxSize()) } }
                if (chosen.size < 4) Box(Modifier.weight(1f).aspectRatio(0.75f).clip(RoundedCornerShape(6.dp)).border(2.dp, l.edge, RoundedCornerShape(6.dp))
                    .clickable(enabled = !busy, role = Role.Button) { pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }, contentAlignment = Alignment.Center) {
                    Text(t("ضيف صورة", "Add picture"), style = strong)
                }
            }
        }
        Text(t("اللي بيصوّت مش بيبان اسمه لحد، ولا ليك. الكل بيشوف الأعداد بس.", "Nobody sees who voted, not even you. Everyone sees only the counts."), style = fine, color = l.soft, modifier = Modifier.padding(top = 10.dp))
        if (error.isNotEmpty()) Err(error)
        Btn(t("انشر الاستطلاع", "Publish poll"), { scope.launch {
            busy = true; error = ""
            try { onDone(if (pics) Api.makePicPoll(title.trim(), chosen.toList()) else Api.makePoll(title.trim(), opts.map { it.trim() }.filter { it.isNotEmpty() })) } catch (e: Fail) { error = why(e) } finally { busy = false }
        } }, enabled = ready && !busy, wide = true, modifier = Modifier.padding(top = 12.dp))
    }
}
private val pickedUrls = mutableMapOf<String, String>()

// --- your page as a QR code ---
fun qrBitmap(text: String, px: Int, bg: Int): Bitmap {
    val m = com.google.zxing.qrcode.QRCodeWriter().encode(text, com.google.zxing.BarcodeFormat.QR_CODE, 0, 0, mapOf(com.google.zxing.EncodeHintType.MARGIN to 0))
    val n = m.width; val cell = px / (n + 8); val size = cell * (n + 8)
    val bmp = Bitmap.createBitmap(size, size + cell * 6, Bitmap.Config.ARGB_8888)
    val c = android.graphics.Canvas(bmp); c.drawColor(bg)
    val white = android.graphics.Paint().apply { color = android.graphics.Color.WHITE }; val black = android.graphics.Paint().apply { color = android.graphics.Color.BLACK }
    c.drawRect(cell * 2f, cell * 2f, size - cell * 2f, size - cell * 2f, white)
    for (y in 0 until n) for (x in 0 until n) if (m.get(x, y)) c.drawRect((x + 4f) * cell, (y + 4f) * cell, (x + 5f) * cell, (y + 5f) * cell, black)
    return bmp
}
@Composable
fun QRSheet(me: Me, onClose: () -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val bmp = remember(me.link) { qrBitmap("https://${me.link}", 900, (COLORS[me.theme] ?: Yellow).let { android.graphics.Color.rgb((it.red * 255).toInt(), (it.green * 255).toInt(), (it.blue * 255).toInt()) }) }
    Sheet(onClose) {
        Text(t("كود صفحتك", "Your page’s code"), style = big.copy(fontSize = 30.sp, lineHeight = 36.sp))
        Image(bmp.asImageBitmap(), "https://${me.link}", Modifier.padding(vertical = 12.dp).fillMaxWidth().clip(RoundedCornerShape(8.dp)))
        Text(me.link, style = strong, modifier = Modifier.align(Alignment.CenterHorizontally))
        Text(t("أي حد يصوّره بكاميرا الموبايل يفتح صفحتك ويكتبلك.", "Anyone who points a phone camera at it opens your page and can write to you."), style = fine, color = l.soft, modifier = Modifier.padding(vertical = 8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Btn(t("احفظ الكود", "Save the code"), { scope.launch { val out = java.io.ByteArrayOutputStream(); withContext(Dispatchers.Default) { bmp.compress(Bitmap.CompressFormat.JPEG, 95, out) }; savePicture(context, out.toByteArray()) } })
            Btn(t("شارك اللينك", "Share link"), { shareText(context, "https://${me.link}") }, line = true)
        }
    }
}

// --- invite friends ---
@Composable
fun InviteSheet(onClose: () -> Unit) {
    val l = look
    val context = LocalContext.current
    val i = produceState<org.json.JSONObject?>(null) { value = runCatching { Api.invites() }.getOrNull() }.value
    Sheet(onClose) {
        Text(t("ادعي صحابك", "Invite friends"), style = big.copy(fontSize = 30.sp, lineHeight = 36.sp))
        if (i == null) { Ghosts(1); return@Sheet }
        val url = "https://${BuildConfig.API_HOST}/?by=${i.optString("code")}"
        val reward = i.optJSONObject("reward")
        Text(t("كل واحد يشترك من لينكك ويرد على أول سؤال، تكسب ", "For each friend who joins from your link and answers a first question, you get ") +
            if ((reward?.optInt("plusDays") ?: 0) > 0) t("${reward!!.optInt("plusDays")} أيام Plus", "${reward!!.optInt("plusDays")} days of Plus") else t("${reward?.optInt("freezes") ?: 1} يوم حماية لأيامك ورا بعض", "${reward?.optInt("freezes") ?: 1} streak freeze day"), modifier = Modifier.padding(vertical = 8.dp))
        Text(url.removePrefix("https://"), style = strong, color = Color.Black, modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp)).background(l.c).padding(12.dp))
        Btn(t("ابعت اللينك", "Send the link"), { shareText(context, t("تعالى على TellMeToo: ", "Join me on TellMeToo: ") + url) }, wide = true, modifier = Modifier.padding(top = 12.dp))
        Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
            listOf(i.optInt("joined") to t("اشتركوا", "joined"), i.optInt("counted") to t("اتحسبوا", "counted"), i.optInt("freezes") to t("أيام حماية", "freeze days")).forEach { (n, label) ->
                Column { Text(num(n.toLong()), style = big.copy(fontSize = 28.sp, lineHeight = 30.sp)); Text(label, style = fine, color = l.soft) }
            }
        }
    }
}

// --- talk to the team ---
@Composable
fun SupportScreen(onBack: () -> Unit) {
    val l = look
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf<List<org.json.JSONObject>?>(null) }
    var text by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(Unit) { try { items = Api.support().optJSONArray("items").objects() } catch (e: Fail) { error = why(e) } }
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().padding(horizontal = 22.dp, vertical = 10.dp)) {
        Link(t("رجوع للإعدادات", "Back to settings"), onBack)
        Text(t("كلّم فريق TellMeToo", "Talk to the TellMeToo team"), style = big.copy(fontSize = 32.sp, lineHeight = 38.sp), color = if (l.dark) l.c else l.ink)
        Text(t("اكتب مشكلتك أو اقتراحك، وهنرد عليك هنا وهيوصلك إشعار.", "Tell us a problem or an idea. We reply here and you’ll get a notification."), style = fine, color = l.soft)
        if (error.isNotEmpty()) Err(error)
        val scroll = rememberScrollState()
        LaunchedEffect(items) { scroll.animateScrollTo(scroll.maxValue) }
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(scroll).padding(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items?.forEach { m -> val mine = m.optBoolean("mine")
                Column(Modifier.align(if (mine) Alignment.End else Alignment.Start).widthIn(max = 300.dp).clip(RoundedCornerShape(12.dp)).background(if (mine) l.c else l.paper)
                    .border(if (mine) 0.dp else 2.dp, l.edge, RoundedCornerShape(12.dp)).padding(horizontal = 12.dp, vertical = 8.dp)) {
                    if (!mine) Logo(13.dp)
                    Text(m.optString("text"), color = if (mine) Color.Black else l.ink)
                    Text(ago(m.optLong("at")), style = fine, color = if (mine) Color.Black.copy(alpha = 0.6f) else l.soft)
                }
            }
        }
        Field(text, { text = it.take(1000) }, hint = t("اكتب هنا…", "Write here…"), lines = 2)
        Btn(t("ابعت", "Send"), { scope.launch {
            busy = true; error = ""
            try { items = Api.writeSupport(text.trim()).optJSONArray("items").objects(); text = "" } catch (e: Fail) { error = if (e.code == "bad_support") t("اكتب من حرف لـ 1000 حرف.", "Write between 1 and 1000 characters.") else why(e) } finally { busy = false }
        } }, enabled = !busy && text.isNotBlank(), wide = true, modifier = Modifier.padding(vertical = 10.dp))
    }
}

// --- the weekly summary, once a week, shareable as a story ---
@Composable
fun WeekCard(me: Me, setMe: (Me) -> Unit) {
    if (!me.week) return
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val w = produceState<org.json.JSONObject?>(null) { value = runCatching { Api.week() }.getOrNull() }.value ?: return
    var gone by remember { mutableStateOf(false) }
    if (gone) return
    val bg = COLORS[me.theme] ?: Yellow
    val stats = listOf(w.optInt("questions") to t("سؤال", "questions"), w.optInt("replies") to t("رد", "replies"), w.optInt("likes") to t("لايك", "likes"), w.optInt("followers") to t("متابع جديد", "new followers")) +
        (if (w.has("visitors")) listOf(w.optInt("visitors") to t("زيارة", "visits")) else emptyList())
    val best = w.optJSONObject("best")?.optString("text")
    Ink(Color.Black) {
        Column(Modifier.padding(top = 14.dp).fillMaxWidth().clip(RoundedCornerShape(6.dp)).background(bg).border(2.dp, Color.Black, RoundedCornerShape(6.dp)).padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(t("أسبوعك", "Your week"), style = big.copy(fontSize = 28.sp, lineHeight = 32.sp), modifier = Modifier.weight(1f))
                Text("${w.optString("from")} – ${w.optString("to")}", style = fine)
            }
            FlowRow(Modifier.padding(vertical = 10.dp), horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                stats.forEach { (n, label) -> Column { Text(num(n.toLong()), style = big.copy(fontSize = 30.sp, lineHeight = 32.sp)); Text(label, style = fine) } }
            }
            if (!best.isNullOrEmpty()) Text(t("أحلى رد ليك: ", "Your best reply: ") + best, style = strong, maxLines = 3, modifier = Modifier.padding(bottom = 10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Btn(t("شاركه في الستوري", "Share to your story"), { scope.launch {
                    val lines = listOf(t("${num(w.optLong("questions"))} سؤال", "${w.optInt("questions")} questions"), t("${num(w.optLong("replies"))} رد", "${w.optInt("replies")} replies"), t("${num(w.optLong("likes"))} لايك", "${w.optInt("likes")} likes")).joinToString(t("، ", ", "))
                    shareStory(context, drawStory(context, me.theme, t("أسبوعي على TellMeToo", "My week on TellMeToo"), note = lines + if (!best.isNullOrEmpty()) "\n\n$best" else "", url = me.link), "https://${me.link}")
                } }, small = true, icon = STORY)
                Btn(t("تمام", "Got it"), { gone = true; scope.launch { runCatching { Api.weekSeen() }; setMe(me.copy(week = false)) } }, small = true, line = true)
            }
        }
    }
}

// --- visits to your page (Plus): numbers only, never who ---
@Composable
fun Visitors(me: Me) {
    if (!Api.on("visitors")) return
    // Nothing is advertised that can’t be bought yet.
    if (!me.plus && !Api.opened("plusSale")) return
    val l = look
    if (!me.plus) {
        Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PlusPill(); Text(t("اعرف كام واحد زار صفحتك. أعداد بس، من غير أسماء.", "See how many people visited your page. Numbers only, never names."), style = fine, color = l.soft)
        }
        return
    }
    val v = produceState<org.json.JSONObject?>(null) { value = runCatching { Api.visitors() }.getOrNull() }.value ?: return
    val days = v.optJSONArray("days").objects().takeLast(14).map { it.optInt("n") }
    val top = maxOf(1, days.maxOrNull() ?: 1)
    Column(Modifier.padding(top = 14.dp).fillMaxWidth().clip(RoundedCornerShape(6.dp)).border(2.dp, l.edge, RoundedCornerShape(6.dp)).padding(14.dp)) {
        Text(t("زيارات صفحتك", "Visits to your page"), style = strong)
        Row(Modifier.padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
            listOf(v.optInt("today") to t("النهارده", "today"), v.optInt("week") to t("الأسبوع ده", "this week"), v.optInt("month") to t("الشهر ده", "this month")).forEach { (n, label) ->
                Column { Text(num(n.toLong()), style = big.copy(fontSize = 26.sp, lineHeight = 28.sp)); Text(label, style = fine, color = l.soft) }
            }
        }
        if (days.any { it > 0 }) Row(Modifier.fillMaxWidth().height(48.dp), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            days.forEach { n -> Box(Modifier.weight(1f).height((4 + 44f * n / top).dp).clip(RoundedCornerShape(topStart = 3.dp, topEnd = 3.dp)).background(l.c)) }
        }
        Text(t("مفيش حد بيعرف إنه اتعد، ولا إنت بتعرف مين.", "Nobody knows they were counted, and you don’t see who."), style = fine, color = l.soft, modifier = Modifier.padding(top = 6.dp))
    }
}

// --- speaking as TellMeToo's official account (staff only; the server checks every call) ---
suspend fun switchAccount(official: Boolean, setMe: (Me) -> Unit) {
    val before = Api.acting
    Api.acting = official
    try { setMe(Api.me()) } catch (e: Fail) { Api.acting = before; throw e }
}
@Composable
fun ActingBar(setMe: (Me) -> Unit) {
    val scope = rememberCoroutineScope()
    Row(Modifier.fillMaxWidth().background(Yellow).padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Mark(20.dp, Color.Black)
        Text(t("إنت بتستخدم حساب TellMeToo الرسمي", "You’re using TellMeToo’s official account"), style = strong.copy(fontSize = 14.sp, lineHeight = 20.sp), color = Color.Black, modifier = Modifier.weight(1f))
        Ink(Color.White) {
            Box(Modifier.clip(RoundedCornerShape(50)).background(Color.Black).clickable(role = Role.Button) { scope.launch { runCatching { switchAccount(false, setMe) } } }.padding(horizontal = 14.dp, vertical = 7.dp)) {
                Text(t("ارجع لحسابي", "Back to my account"), style = strong.copy(fontSize = 14.sp), color = Color.White)
            }
        }
    }
}
@Composable
fun ActAsCard(me: Me, setMe: (Me) -> Unit) {
    if (!me.actAs) return
    val l = look
    val scope = rememberCoroutineScope()
    var error by remember { mutableStateOf("") }
    Column(Modifier.padding(top = 14.dp).fillMaxWidth().clip(RoundedCornerShape(6.dp)).border(2.dp, l.ink, RoundedCornerShape(6.dp)).padding(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Mark(22.dp); Text(if (me.acting) t("إنت بتستخدم حساب TellMeToo الرسمي", "You’re using TellMeToo’s official account") else t("حساب TellMeToo الرسمي", "TellMeToo’s official account"), style = strong)
        }
        Text(t("كل اللي تعمله هيبان إنه من الحساب الرسمي، لحد ما ترجع لحسابك.", "Everything you do shows as the official account until you switch back."), style = fine, color = l.soft, modifier = Modifier.padding(vertical = 6.dp))
        Btn(if (me.acting) t("ارجع لحسابي", "Back to my account") else t("استخدم الحساب الرسمي", "Use the official account"),
            { scope.launch { try { switchAccount(!me.acting, setMe) } catch (e: Fail) { error = why(e) } } }, small = true)
        if (error.isNotEmpty()) Err(error)
    }
}
