package com.tellmetoo.app

import android.Manifest
import android.content.Intent
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File

@Composable
fun Settings(me: Me, mode: String, setMode: (String) -> Unit, setMe: (Me) -> Unit, onBack: () -> Unit, onOut: () -> Unit, onSupport: () -> Unit = {}) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var editing by remember { mutableStateOf(false) }
    var words by remember { mutableStateOf(me.hiddenWords.joinToString("\n")) }
    var saved by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var bye by remember { mutableStateOf<String?>(null) }
    var notify by remember { mutableStateOf(Checker.on && Checker.allowed(context)) }

    // A short list first; each part opens on its own, and Back returns to the list.
    var part by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf("") }
    val back = { if (part.isEmpty()) onBack() else { part = ""; saved = ""; error = ""; bye = null } }
    androidx.activity.compose.BackHandler(part.isNotEmpty()) { back() }
    val titles = mapOf("account" to t("حسابك", "Your account"), "privacy" to t("الخصوصية والأمان", "Privacy and safety"), "notifications" to t("الإشعارات", "Notifications"), "look" to t("الشكل", "Appearance"), "help" to t("المساعدة وعن التطبيق", "Help and about"))

    fun save(vararg p: Pair<String, Any>) = scope.launch {
        error = ""; saved = ""
        try { setMe(Api.update(*p)); saved = t("اتحفظ", "Saved") } catch (e: Fail) { error = why(e) }
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> Checker.set(context, ok); notify = ok }
    fun toggleNotify(on: Boolean) {
        if (on && Build.VERSION.SDK_INT >= 33 && !Checker.allowed(context)) ask.launch(Manifest.permission.POST_NOTIFICATIONS)
        else { Checker.set(context, on); notify = on }
    }
    fun download() = scope.launch {
        try {
            val data = Api.call("GET", "/me/export").toString(2)
            val file = withContext(Dispatchers.IO) { File(context.cacheDir, "pictures").apply { mkdirs() }.resolve("tellmetoo.json").apply { writeText(data) } }
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
            context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("application/json").putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), t("بياناتك", "Your data")))
        } catch (e: Fail) { error = why(e) }
    }

    key(part) { Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).safeDrawingPadding().padding(horizontal = 22.dp, vertical = 10.dp)) {
        Btn(t("رجوع", "Back"), back, small = true, line = true)
        Text(titles[part] ?: t("الإعدادات", "Settings"), style = big, color = if (l.dark) l.c else l.ink, modifier = Modifier.padding(top = 8.dp))
        if (saved.isNotEmpty()) Text(saved, style = strong)
        if (error.isNotEmpty()) Err(error)
        if (part.isEmpty()) ActAsCard(me, setMe)

        if (part.isEmpty()) {
            Entry(me.name, t("الصورة والاسم ولون صفحتك", "Picture, name and page colour"), { Face(me.who, 52.dp) }) { part = "account" }
            Entry(titles.getValue("privacy"), if (me.namedOnly) t("رسايل بأسماء بس", "Named messages only") else t("أي حد يقدر يكتبلك", "Anyone can write to you")) { part = "privacy" }
            Entry(titles.getValue("notifications"), if (notify) t("شغالة", "On") else t("مقفولة", "Off")) { part = "notifications" }
            Entry(titles.getValue("look"), t("فاتح أو غامق، حجم الكلام، صورة الستوري", "Light or dark, text size, story picture")) { part = "look" }
            Entry(titles.getValue("help"), t("كلّمنا، اللغة، القواعد", "Contact us, language, rules") + if (me.support > 0) " (${me.support})" else "") { part = "help" }
            Spacer(Modifier.height(20.dp))
            Btn(t("اخرج من حسابك", "Sign out"), { scope.launch { Checker.set(context, false); Api.logout(); onOut() } }, line = true, wide = true)
        }
        if (part == "account") {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Face(me.who, 64.dp)
            Column(Modifier.weight(1f)) {
                Text(me.name, style = strong)
                Text("\u2066@${me.handle}\u2069", style = fine, color = l.soft)
            }
        }
        Btn(t("عدّل الصورة والاسم واليوزرنيم", "Edit picture, name and username"), { editing = true }, line = true, wide = true, modifier = Modifier.padding(top = 12.dp))
        if (editing) EditProfile(me, setMe, onClose = { editing = false })
        Part {
            Text(t("لون صفحتك", "Your page colour"), style = strong, modifier = Modifier.padding(bottom = 10.dp))
            val names = mapOf("yellow" to t("أصفر", "Yellow"), "red" to t("أحمر", "Red"), "green" to t("أخضر", "Green"), "blue" to t("أزرق", "Blue"), "pink" to t("بمبي", "Pink"))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                COLORS.forEach { (k, c) ->
                    val on = me.theme == k
                    Text(names.getValue(k), color = Color.Black, style = if (on) strong else bodyStyle,
                        modifier = Modifier.background(c).border(2.dp, if (on) Color.Black else Color.Transparent)
                            .selectable(on, role = Role.RadioButton) { save("theme" to k) }.padding(horizontal = 12.dp, vertical = 10.dp))
                }
            }
        }
        if (Api.on("birthdays")) Part { BirthdayPicker(me) { save(it) } }
        Part {
            if (bye == null) Btn(t("امسح حسابك", "Delete your account"), { bye = "" }, line = true, wide = true, danger = true)
            else {
                Field(bye!!, { bye = it }, label = t("كل رسايلك وردودك هتتمسح ومش هترجع. اكتب اسم اللينك بتاعك (${me.handle}) عشان تأكد.",
                    "All your messages and replies will be deleted for good. Type your link name (${me.handle}) to confirm."), ltr = true)
                Btn(t("امسح حسابي", "Delete my account"), {
                    scope.launch {
                        try { Api.call("DELETE", "/me", JSONObject().put("confirm", bye!!.trim())); Checker.set(context, false); Api.token = null; onOut() }
                        catch (e: Fail) { error = why(e) }
                    }
                }, danger = true, enabled = bye!!.trim() == me.handle, modifier = Modifier.padding(top = 10.dp))
            }
        }
        }
        if (part == "privacy") {
        Part(first = true) {
            Text(t("مين يقدر يكتبلك", "Who can write to you"), style = strong)
            listOf(false to t("أي حد، مجهول أو باسمه", "Anyone, anonymous or with their name"), true to t("اللي يكتب باسمه بس", "Only people who show their name")).forEach { (k, label) ->
                Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).selectable(me.namedOnly == k, role = Role.RadioButton) { save("namedOnly" to k) }, verticalAlignment = Alignment.CenterVertically) {
                    RadioButton(me.namedOnly == k, null, colors = RadioButtonDefaults.colors(selectedColor = l.btn, unselectedColor = l.ink))
                    Text(label, modifier = Modifier.padding(start = 10.dp))
                }
            }
            Text(if (me.namedOnly) t("اللي عايز يكتبلك لازم يدخل بحسابه، واسمه هيظهر عندك.", "People have to sign in to write to you, and you’ll see who they are.") else t("كل واحد بيختار يظهر اسمه أو يفضل مجهول.", "Each person chooses to show their name or stay anonymous."), style = fine, color = l.soft)
        }
        if (Api.on("likesSort") && Api.on("likes")) Part {
            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(me.likesSort, role = Role.Switch) { save("likesSort" to it) }, verticalAlignment = Alignment.CenterVertically) {
                Text(t("الناس تقدر ترتّب ردودك بعدد اللايكات", "Visitors can sort your answers by likes"), modifier = Modifier.weight(1f).padding(end = 10.dp))
                Switch(me.likesSort, null)
            }
        }
        if (Api.on("hiddenWords")) Part {
            Field(words, { words = it }, label = t("كلمات مش عايز تشوفها", "Words you don’t want to see"), lines = 3)
            Text(t("أي رسالة فيها كلمة منهم هتروح للمتفلتر. كلمة في كل سطر.", "Messages containing any of these go to Filtered. One word per line."), style = fine, color = l.soft, modifier = Modifier.padding(top = 6.dp))
            Btn(t("احفظ الكلمات", "Save words"), { save("hiddenWords" to words.split('\n', ',', '،').map { it.trim() }.filter { it.isNotEmpty() }) }, modifier = Modifier.padding(top = 10.dp))
        }
        if (AppLock.shown && AppLock.can(context)) Part {
            var locked by remember { mutableStateOf(AppLock.on) }
            Toggle(t("اقفل التطبيق بالبصمة", "Lock the app with your fingerprint"), locked) { v ->
                val a = context as? androidx.fragment.app.FragmentActivity
                if (a != null) AppLock.ask(a) { ok -> if (ok) { AppLock.on = v; locked = v } }
            }
            Text(t("لما تسيب التطبيق أكتر من دقيقة، هيطلب بصمتك أو رقمك السري عشان يفتح.", "After a minute away, the app asks for your fingerprint or PIN to open."), style = fine, color = l.soft)
        }
        Row_(t("نزّل بياناتك", "Download your data"), { download() })
        }
        if (part == "notifications") {
        Column {
            if (me.paused) Toggle(t("استقبال رسايل جديدة", "Accept new messages"), !me.paused) { save("paused" to !it) }
            Toggle(t("إشعار لما توصل رسالة", "Notify me about new messages"), notify) { toggleNotify(it) }
            if (notify) {
                var act by remember { mutableStateOf(Checker.activityOn) }
                var news by remember { mutableStateOf(Checker.newsOn) }
                Toggle(t("لايكات ومتابعين جداد", "New likes and followers"), act) { Checker.setActivity(it); act = it }
                Toggle(t("أخبار وإعلانات من TellMeToo", "News and announcements from TellMeToo"), news) { Checker.setNews(it); news = it }
                var streakNote by remember { mutableStateOf(Checker.streakOn) }
                Toggle(t("فكّرني بالليل لو أيامي ورا بعض هتضيع", "Remind me in the evening before my streak breaks"), streakNote) { Checker.setStreak(it); streakNote = it }
                Text(t("التطبيق بيبص على الجديد كل ربع ساعة تقريبًا. محتوى رسايلك عمره ما بيظهر في الإشعار.", "The app checks about every 15 minutes. What a message says never shows in the notification."), style = fine, color = l.soft)
            }
        }
        }
        if (part == "look") {
        Part(first = true) {
            Text(t("شكل التطبيق عندك", "How the app looks to you"), style = strong)
            listOf("auto" to t("زي إعدادات الجهاز", "Same as your device"), "light" to t("فاتح", "Light"), "dark" to t("غامق", "Dark")).forEach { (k, label) ->
                Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).selectable(mode == k, role = Role.RadioButton) { setMode(k) }, verticalAlignment = Alignment.CenterVertically) {
                    RadioButton(mode == k, null, colors = RadioButtonDefaults.colors(selectedColor = l.btn, unselectedColor = l.ink))
                    Text(label, modifier = Modifier.padding(start = 10.dp))
                }
            }
        }
        Part {
            Text(t("حجم الكلام", "Text size"), style = strong, modifier = Modifier.padding(bottom = 10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                listOf("small" to (t("صغير", "Small") to 15), "normal" to (t("عادي", "Normal") to 17), "large" to (t("كبير", "Large") to 20)).forEach { (k, v) ->
                    val on = TextSize.value == k
                    Column(Modifier.weight(1f).border(2.dp, if (on) l.ink else l.edge, androidx.compose.foundation.shape.RoundedCornerShape(6.dp)).background(if (on) l.c else Color.Transparent, androidx.compose.foundation.shape.RoundedCornerShape(6.dp))
                        .selectable(on, role = Role.RadioButton) { TextSize.set(context, k) }.padding(vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(t("أ", "A"), fontSize = v.second.sp, fontWeight = FontWeight.Bold, color = if (on) Color.Black else l.ink)
                        Text(v.first, style = fine, color = if (on) Color.Black else l.ink)
                    }
                }
            }
        }
        if (Api.on("storyTemplates")) Part { StoryLookPicker(me) }
        }
        if (part == "help") {
        if (Api.on("support")) Row_(t("كلّم فريق TellMeToo", "Talk to the TellMeToo team") + if (me.support > 0) " (${me.support})" else "", onSupport)
        Row_(if (Lang.ar) "English" else "العربية", { setLang(!Lang.ar) })
        Row_(t("القواعد", "Rules"), { openSite(context, "/terms") })
        Row_(t("الخصوصية", "Privacy"), { openSite(context, "/privacy") })
        if (Ads.canChangeConsent(context)) Row_(t("اختيارات خصوصية الإعلانات", "Ad privacy choices"), { Ads.changeConsent(context) })
        if (me.admin) Row_(t("البلاغات", "Reports"), { openSite(context, "/admin") })
        Text("TellMeToo ${BuildConfig.VERSION_NAME}", style = fine, color = l.soft, modifier = Modifier.padding(top = 10.dp))
        }
        Spacer(Modifier.height(30.dp))
    } }
}

/** One part of the settings in the first list: its name, what is chosen now, and an arrow. */
@Composable
private fun Entry(title: String, hint: String, lead: (@Composable () -> Unit)? = null, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 68.dp).clickable(role = Role.Button, onClick = onClick).padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        lead?.invoke()
        Column(Modifier.weight(1f)) { Text(title, style = strong); Text(hint, style = fine, color = look.soft) }
        Text("›", style = strong.copy(fontSize = 24.sp), color = look.soft)
    }
    HorizontalDivider(color = look.rule, thickness = 1.dp)
}

/** One setting inside a group; a thin line keeps it apart from the one above. */
@Composable
private fun Part(first: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    if (!first) HorizontalDivider(color = look.rule, thickness = 1.dp, modifier = Modifier.padding(top = 16.dp))
    Column(Modifier.padding(top = if (first) 6.dp else 16.dp), content = content)
}

/** A row that opens something: the whole width is the button. */
@Composable
private fun Row_(label: String, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 54.dp).clickable(role = Role.Button, onClick = onClick), verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = strong, modifier = Modifier.weight(1f))
        Text("›", style = strong.copy(fontSize = 24.sp), color = look.soft)
    }
    HorizontalDivider(color = look.rule, thickness = 1.dp)
}

@Composable
private fun Toggle(label: String, on: Boolean, set: (Boolean) -> Unit) {
    val l = look
    Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).toggleable(on, role = Role.Switch, onValueChange = set), verticalAlignment = Alignment.CenterVertically) {
        Text(label, modifier = Modifier.weight(1f))
        Switch(on, null, colors = SwitchDefaults.colors(checkedTrackColor = l.btn, checkedThumbColor = l.btnInk, uncheckedBorderColor = l.ink, uncheckedThumbColor = l.ink, uncheckedTrackColor = l.page))
    }
}

/** The person's text size, on top of the phone's own. */
object TextSize {
    var value by mutableStateOf("normal")
    val scale get() = when (value) { "small" -> 0.9f; "large" -> 1.15f; else -> 1f }
    fun load(context: android.content.Context) { value = context.getSharedPreferences("look", 0).getString("size", "normal") ?: "normal" }
    fun set(context: android.content.Context, v: String) { value = v; context.getSharedPreferences("look", 0).edit().putString("size", v).apply() }
}
