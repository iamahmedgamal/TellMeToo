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
fun Settings(me: Me, mode: String, setMode: (String) -> Unit, setMe: (Me) -> Unit, onBack: () -> Unit, onOut: () -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf(me.name) }
    var words by remember { mutableStateOf(me.hiddenWords.joinToString("\n")) }
    var saved by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var bye by remember { mutableStateOf<String?>(null) }
    var notify by remember { mutableStateOf(Checker.on && Checker.allowed(context)) }

    fun save(vararg p: Pair<String, Any>) = scope.launch {
        error = ""; saved = ""
        try { setMe(Api.update(*p)); saved = t("اتحفظ", "Saved") } catch (e: Fail) { error = why(e) }
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> Checker.set(context, ok); notify = ok }
    val pickFace = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) scope.launch {
            error = ""; saved = t("بنرفع الصورة…", "Uploading…")
            try { setMe(Me.of(Api.upload("avatar", Pics.shrink(context, uri, "avatar")))); saved = t("اتحفظ", "Saved") } catch (e: Fail) { saved = ""; error = why(e) }
        }
    }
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

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).safeDrawingPadding().padding(horizontal = 22.dp, vertical = 10.dp)) {
        Link(t("رجوع لرسايلك", "Back to your messages"), onBack)
        Text(t("الإعدادات", "Settings"), style = big, color = if (l.dark) l.c else l.ink, modifier = Modifier.padding(top = 8.dp))
        if (saved.isNotEmpty()) Text(saved, style = strong)
        if (error.isNotEmpty()) Err(error)

        Section {
            Toggle(t("استقبال رسايل جديدة", "Accept new messages"), !me.paused) { save("paused" to !it) }
            Toggle(t("إشعار لما توصل رسالة", "Notify me about new messages"), notify) { toggleNotify(it) }
            if (notify) {
                var act by remember { mutableStateOf(Checker.activityOn) }
                var news by remember { mutableStateOf(Checker.newsOn) }
                Toggle(t("لايكات ومتابعين جداد", "New likes and followers"), act) { Checker.setActivity(it); act = it }
                Toggle(t("أخبار وإعلانات من TellMeToo", "News and announcements from TellMeToo"), news) { Checker.setNews(it); news = it }
                Text(t("التطبيق بيبص على الجديد كل ربع ساعة تقريبًا. محتوى رسايلك عمره ما بيظهر في الإشعار.", "The app checks about every 15 minutes. What a message says never shows in the notification."), style = fine, color = l.soft)
            }
        }
        Section {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Face(me.who, 88.dp)
                Column {
                    if (Api.pictures) Link(if (me.avatar == null) t("حط صورة ليك", "Add your picture") else t("غيّر صورتك", "Change your picture"),
                        { pickFace.launch(androidx.activity.result.PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) })
                    if (me.avatar != null) Link(t("شيل الصورة", "Remove picture"), { save("avatar" to JSONObject.NULL) })
                }
            }
        }
        Section {
            Field(name, { name = it.take(40) }, label = t("اسمك", "Your name"))
            Btn(t("احفظ", "Save"), { save("name" to name.trim()) }, enabled = name.isNotBlank() && name.trim() != me.name, modifier = Modifier.padding(top = 10.dp))
        }
        Section {
            Text(t("لون صفحتك", "Your page colour"), style = strong, modifier = Modifier.padding(bottom = 10.dp))
            val names = mapOf("yellow" to t("أصفر", "Yellow"), "red" to t("أحمر", "Red"), "green" to t("أخضر", "Green"), "blue" to t("أزرق", "Blue"), "pink" to t("بمبي", "Pink"))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                COLORS.forEach { (k, c) ->
                    val on = me.theme == k
                    Text(names.getValue(k), color = Color.Black, style = if (on) strong else bodyStyle,
                        modifier = Modifier.background(c).border(2.dp, if (on) Color.Black else Color.Transparent)
                            .selectable(on, role = Role.RadioButton) { save("theme" to k) }.padding(horizontal = 16.dp, vertical = 10.dp))
                }
            }
        }
        Section {
            Text(t("شكل التطبيق عندك", "How the app looks to you"), style = strong)
            listOf("auto" to t("زي إعدادات الجهاز", "Same as your device"), "light" to t("فاتح", "Light"), "dark" to t("غامق", "Dark")).forEach { (k, label) ->
                Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).selectable(mode == k, role = Role.RadioButton) { setMode(k) }, verticalAlignment = Alignment.CenterVertically) {
                    RadioButton(mode == k, null, colors = RadioButtonDefaults.colors(selectedColor = l.btn, unselectedColor = l.ink))
                    Text(label, modifier = Modifier.padding(start = 10.dp))
                }
            }
        }
        Section {
            Field(words, { words = it }, label = t("كلمات مش عايز تشوفها", "Words you don’t want to see"), lines = 3)
            Text(t("أي رسالة فيها كلمة منهم هتروح للمتفلتر. كلمة في كل سطر.", "Messages containing any of these go to Filtered. One word per line."), style = fine, color = l.soft, modifier = Modifier.padding(top = 6.dp))
            Btn(t("احفظ الكلمات", "Save words"), { save("hiddenWords" to words.split('\n', ',', '،').map { it.trim() }.filter { it.isNotEmpty() }) }, modifier = Modifier.padding(top = 10.dp))
        }
        Section {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                Link(if (Lang.ar) "English" else "العربية", { setLang(!Lang.ar) })
                Link(t("القواعد", "Rules"), { openSite(context, "/terms") })
                Link(t("الخصوصية", "Privacy"), { openSite(context, "/privacy") })
                Link(t("نزّل بياناتك", "Download your data"), { download() })
                if (me.admin) Link(t("البلاغات", "Reports"), { openSite(context, "/admin") })
                Link(t("اخرج", "Sign out"), { scope.launch { Checker.set(context, false); Api.logout(); onOut() } })
            }
        }
        Section {
            if (bye == null) Link(t("امسح حسابك", "Delete your account"), { bye = "" }, color = l.red)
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
        Spacer(Modifier.height(30.dp))
    }
}

@Composable
private fun Section(content: @Composable ColumnScope.() -> Unit) {
    HorizontalDivider(color = look.ink, thickness = 1.dp, modifier = Modifier.padding(top = 20.dp))
    Column(Modifier.padding(top = 16.dp), content = content)
}

@Composable
private fun Toggle(label: String, on: Boolean, set: (Boolean) -> Unit) {
    val l = look
    Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).toggleable(on, role = Role.Switch, onValueChange = set), verticalAlignment = Alignment.CenterVertically) {
        Text(label, modifier = Modifier.weight(1f))
        Switch(on, null, colors = SwitchDefaults.colors(checkedTrackColor = l.btn, checkedThumbColor = l.btnInk, uncheckedBorderColor = l.ink, uncheckedThumbColor = l.ink, uncheckedTrackColor = l.page))
    }
}
