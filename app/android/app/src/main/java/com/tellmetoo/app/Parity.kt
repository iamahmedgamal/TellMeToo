package com.tellmetoo.app

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

private val round = RoundedCornerShape(8.dp)

/** A heading for a group of settings or a section of a screen, with an optional button on the other side. */
@Composable
fun SectionHead(title: String, modifier: Modifier = Modifier, action: @Composable () -> Unit = {}) {
    Row(modifier.fillMaxWidth().padding(bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(title, style = strong.copy(fontSize = 19.sp), modifier = Modifier.weight(1f)); action()
    }
}

/** Five seconds to take a message back, with a bar that runs out. */
@Composable
fun UndoBar(receipt: String, onUndone: () -> Unit) {
    val l = look
    val scope = rememberCoroutineScope()
    // Staff can turn this off or change the seconds from the dashboard, without an app update.
    if (Api.config?.optBoolean("undo", true) == false) return
    val secs = (Api.config?.optInt("undoSeconds", 5) ?: 5).takeIf { it > 0 }?.coerceAtMost(15) ?: 5
    var left by remember(receipt) { mutableIntStateOf(secs) }
    var busy by remember { mutableStateOf(false) }
    LaunchedEffect(receipt) { while (left > 0) { delay(1000); left-- } }
    if (left <= 0) return
    Row(Modifier.fillMaxWidth().padding(vertical = 10.dp).border(2.dp, l.ink, round).padding(12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Btn(t("تراجع", "Undo"), { scope.launch { busy = true; try { Api.unsend(receipt); onUndone() } catch (_: Fail) { busy = false } } }, enabled = !busy, small = true)
        Column(Modifier.weight(1f)) {
            Text(t("عندك $left ثواني تلغي الرسالة", "$left seconds to take it back"), style = fine)
            LinearProgressIndicator(progress = { left / secs.toFloat() }, color = l.btn, trackColor = l.edge, modifier = Modifier.fillMaxWidth().padding(top = 6.dp))
        }
    }
}

private val IDEAS = listOf(
    "إيه أكتر حاجة نفسك تقولهالي؟" to "What do you wish you could tell me?",
    "رأيك فيا بصراحة في كلمة" to "Describe me in one word",
    "اسألني أي سؤال" to "Ask me anything",
    "إيه أول انطباع خدته عني؟" to "What was your first impression of me?",
    "اقترح عليا فيلم أو أغنية" to "Recommend me a film or a song",
)

/** Extra links, each with its own question, for stories. Messages that come through one show its question. */
@Composable
fun PromptLinks(me: Me) {
    if (!Api.on("promptLinks")) return
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf<List<JSONObject>?>(null) }
    var making by remember { mutableStateOf(false) }
    var note by remember { mutableStateOf("") }
    LaunchedEffect(Unit) { items = runCatching { Api.call("GET", "/prompts").optJSONArray("items").objects() }.getOrDefault(emptyList()) }
    val list = items ?: return
    fun url(p: JSONObject) = "https://${me.link}?q=${p.getLong("id")}"
    Column(Modifier.padding(horizontal = 22.dp).padding(top = 26.dp)) {
        SectionHead(t("لينكات بسؤال", "Links with a question")) { Btn(t("لينك جديد", "New link"), { making = true }, small = true) }
        if (list.isEmpty()) Text(t("اعمل لينك بسؤال معيّن وحطه في الستوري. الرسايل اللي تيجي منه هتعرف إنها من السؤال ده.", "Make a link with its own question for your story. Messages from it show which question they answer."), style = fine, color = l.soft)
        list.forEach { p ->
            Column(Modifier.fillMaxWidth().padding(bottom = 10.dp).border(1.5.dp, l.edge, round).padding(14.dp)) {
                Text(p.getString("text"), style = strong)
                Text(t("${p.optInt("messages")} رسالة", "${p.optInt("messages")} messages"), style = fine, color = l.soft)
                FlowRow(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Btn(t("للستوري", "For your story"), { scope.launch { shareStory(context, drawStory(context, me.theme, p.getString("text"), url = "${me.link}?q=${p.getLong("id")}"), url(p)) } }, small = true, icon = STORY)
                    if (hasInstagram) Btn("Instagram", { scope.launch { shareInstagram(context, drawStory(context, me.theme, p.getString("text"), url = "${me.link}?q=${p.getLong("id")}"), url(p)) } }, small = true, line = true)
                    Btn(t("شارك", "Share"), { shareText(context, url(p)) }, small = true, line = true)
                    Btn(t("امسح", "Delete"), { scope.launch { runCatching { Api.call("DELETE", "/prompts/${p.getLong("id")}", JSONObject()) }.onSuccess { items = list.filter { it.getLong("id") != p.getLong("id") } } } }, small = true, line = true)
                }
            }
        }
        if (note.isNotEmpty()) Err(note)
    }
    if (making) Sheet({ making = false }) {
        var text by remember { mutableStateOf("") }
        var busy by remember { mutableStateOf(false) }
        var error by remember { mutableStateOf("") }
        fun make(q: String) = scope.launch {
            busy = true; error = ""
            try { val p = Api.call("POST", "/prompts", JSONObject().put("text", q)); items = listOf(p) + list; making = false }
            catch (e: Fail) { error = if (e.code == "too_many_prompts") t("عندك 10 لينكات. امسح واحد الأول.", "You have 10 links. Delete one first.") else why(e) }
            finally { busy = false }
        }
        Text(t("لينك بسؤال جديد", "New link with a question"), style = big.copy(fontSize = 28.sp, lineHeight = 34.sp))
        FlowRow(Modifier.padding(vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            IDEAS.forEach { (ar, en) -> Btn(t(ar, en), { make(t(ar, en)) }, small = true, line = true, enabled = !busy) }
        }
        Field(text, { text = it.take(100) }, label = t("أو اكتب سؤالك", "Or write your own"))
        if (error.isNotEmpty()) Err(error)
        Btn(t("اعمل اللينك", "Make the link"), { make(text.trim()) }, enabled = !busy && text.isNotBlank(), wide = true, modifier = Modifier.padding(top = 12.dp))
    }
}

/** On the owner's birthday: a card at the top of Home. */
@Composable
fun BirthdayCard(me: Me) {
    if (!me.birthdayToday || !Api.on("birthdays")) return
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    Column(Modifier.padding(horizontal = 22.dp).padding(top = 22.dp).fillMaxWidth().clip(round).background(look.c).padding(18.dp)) {
        Text(t("كل سنة وإنت طيب، ${me.name}", "Happy birthday, ${me.name}"), style = big.copy(fontSize = 26.sp, lineHeight = 32.sp), color = Color.Black)
        Text(t("حط لينكك في الستوري، وصحابك يبعتولك أمنياتهم من غير أسماء.", "Put your link in your story and let friends send their wishes anonymously."), color = Color.Black, modifier = Modifier.padding(vertical = 8.dp))
        Btn(t("صورة للستوري", "Picture for your story"), { scope.launch { shareStory(context, drawStory(context, me.theme, t("النهارده عيد ميلادي. ابعتلي أمنية", "It’s my birthday. Send me a wish"), url = me.link), "https://${me.link}") } }, icon = STORY)
    }
}

/** When filters hid some messages, say so once at the top of the inbox, with a way to look. */
@Composable
fun HiddenNote(n: Int, onShow: () -> Unit) {
    if (n <= 0) return
    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp).border(1.5.dp, look.edge, round).padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(t("خبّينا ${num(n.toLong())} رسالة فيها كلام مؤذي أو كلمات إنت مش عايزها.", "We hid ${num(n.toLong())} messages with hurtful words or words you muted."), style = fine, modifier = Modifier.weight(1f))
        Btn(t("وريني", "Show me"), onShow, small = true, line = true)
    }
}

/** Explore: send a question to someone picked at random. */
@Composable
fun RandomAsk(onOpen: (String) -> Unit) {
    if (Api.config?.optBoolean("randomAsk", false) != true) return
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    Row(Modifier.padding(horizontal = 22.dp, vertical = 6.dp).fillMaxWidth().clip(round).background(look.off).padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(t("اسأل حد عشوائي", "Ask someone at random"), style = strong)
            Text(if (error.isNotEmpty()) error else t("هنختارلك حد من TellMeToo تبعتله سؤال.", "We pick someone on TellMeToo for you to ask."), style = fine, color = if (error.isNotEmpty()) look.red else look.soft)
        }
        Btn(t("يلا", "Go"), { scope.launch { busy = true; error = ""; try { onOpen(Api.call("GET", "/random-person").getString("handle")) } catch (e: Fail) { error = why(e) } finally { busy = false } } }, enabled = !busy, small = true)
    }
}

/** Settings: which look the story picture has, with a small preview of each. */
@Composable
fun StoryLookPicker(me: Me) {
    if (!Api.on("storyTemplates")) return
    val l = look
    val context = LocalContext.current
    var on by remember { mutableStateOf(StoryLook.current) }
    var shots by remember { mutableStateOf<Map<String, Bitmap>>(emptyMap()) }
    LaunchedEffect(me.theme) {
        shots = withContext(Dispatchers.Default) { StoryLook.all.associateWith { k -> drawStory(context, me.theme, t("قولّي اللي في بالك", "Tell me what you think"), url = me.link, look = k).let { Bitmap.createScaledBitmap(it, 180, 320, true) } } }
    }
    val names = mapOf("poster" to t("ملصق", "Poster"), "night" to t("ليل", "Night"), "frame" to t("إطار", "Frame"))
    Text(t("شكل صورة الستوري", "Story picture style"), style = strong, modifier = Modifier.padding(bottom = 10.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        StoryLook.all.forEach { k ->
            val sel = on == k
            Column(Modifier.weight(1f).selectable(sel, role = Role.RadioButton) { on = k; StoryLook.current = k }, horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.fillMaxWidth().aspectRatio(9f / 16f).clip(round).border(if (sel) 3.dp else 1.dp, if (sel) l.ink else l.edge, round).background(l.off)) {
                    shots[k]?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
                }
                Text(names.getValue(k), style = if (sel) strong else fine, modifier = Modifier.padding(top = 6.dp))
            }
        }
    }
}

/** Settings: an optional birthday, month and day only. */
@Composable
fun BirthdayPicker(me: Me, save: (Pair<String, Any>) -> Unit) {
    if (!Api.on("birthdays")) return
    val l = look
    val (m0, d0) = me.birthday?.split('-')?.map { it.toInt() }?.let { it[0] to it[1] } ?: (0 to 0)
    var month by remember(me.birthday) { mutableIntStateOf(m0) }
    var day by remember(me.birthday) { mutableIntStateOf(d0) }
    val months = if (Lang.ar) listOf("يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر")
        else listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
    val days = intArrayOf(31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)
    Text(t("عيد ميلادك", "Your birthday"), style = strong)
    Text(t("اليوم والشهر بس. في اليوم ده هنفكّرك تحط لينكك في الستوري.", "Day and month only. On the day we’ll remind you to share your link."), style = fine, color = l.soft, modifier = Modifier.padding(bottom = 10.dp))
    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        months.forEachIndexed { i, name -> Chip(name, month == i + 1) { month = i + 1; if (day > days[i]) day = days[i] } }
    }
    if (month > 0) FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        (1..days[month - 1]).forEach { d -> Chip("$d", day == d) { day = d } }
    }
    Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        val v = if (month > 0 && day > 0) "%02d-%02d".format(java.util.Locale.ROOT, month, day) else null
        Btn(t("احفظ", "Save"), { v?.let { save("birthday" to it) } }, enabled = v != null && v != me.birthday, small = true)
        if (me.birthday != null) Btn(t("شيله", "Remove"), { save("birthday" to JSONObject.NULL) }, small = true, line = true)
    }
}

@Composable
private fun Chip(label: String, on: Boolean, onClick: () -> Unit) {
    val l = look
    Text(label, style = fine.copy(fontWeight = FontWeight.SemiBold), color = if (on) l.btnInk else l.ink,
        modifier = Modifier.clip(RoundedCornerShape(20.dp)).background(if (on) l.btn else Color.Transparent).border(1.5.dp, if (on) l.btn else l.edge, RoundedCornerShape(20.dp))
            .selectable(on, role = Role.RadioButton, onClick = onClick).padding(horizontal = 12.dp, vertical = 6.dp))
}
