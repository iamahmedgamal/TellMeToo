package com.tellmetoo.app

import android.app.Activity
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject

@Composable
fun Start(onIn: (Me) -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var google by remember { mutableStateOf<Google?>(null) }

    fun enter() = scope.launch {
        busy = true; error = ""
        try {
            val g = signInWithGoogle(context as Activity)
            val r = Api.call("POST", "/login", JSONObject().put("idToken", g.idToken).put("client", "android"), device = Api.device())
            if (r.optBoolean("isNew")) google = g
            else { Api.token = r.getString("token"); onIn(Me.of(r.getJSONObject("me"))) }
        } catch (e: Fail) { error = why(e) } finally { busy = false }
    }

    google?.let { g -> BackHandler { google = null }; Signup(g, onIn); return }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        Ink(l.posterText) {
            Column(Modifier.statusBarsPadding().padding(horizontal = 22.dp, vertical = 14.dp)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                    Logo(32.dp, l.posterText, if (l.dark) l.c else Color.White)
                    Link(if (Lang.ar) "English" else "العربية", { setLang(!Lang.ar) })
                }
                Text(
                    t("خلّي الناس تقولك اللي مش هتقوله في وشك", "Let people tell you what they won’t say to your face"),
                    style = big.copy(fontSize = 52.sp, lineHeight = 55.sp), color = l.posterInk, modifier = Modifier.padding(top = 44.dp),
                )
                Text(
                    t("اعمل لينك وحطه في الستوري. اللي يفتحه يكتبلك من غير اسم ومن غير حساب، وإنت ترد عليه أو تنشر الرد.",
                        "Make a link and put it in your story. Anyone who opens it can write to you with no name and no account. Reply privately, or publish your answer."),
                    modifier = Modifier.padding(top = 16.dp, bottom = 30.dp),
                )
            }
        }
        Paper(Modifier.fillMaxWidth(), flap = if (l.dark) l.c else Color.Black) {
            if (error.isNotEmpty()) Err(error)
            Btn(t("كمّل بحساب جوجل", "Continue with Google"), { enter() }, enabled = !busy, wide = true)
            Text(
                t("جوجل بيثبت إن الحساب ليك. إيميلك مش بيظهر لحد، ومش بننشر حاجة باسمك. ولو عندك لينك، نفس الزرار هيدخّلك عليه.",
                    "Google proves the account is yours. Your email is never shown to anyone and we never post as you. Already have a link? The same button signs you in."),
                style = fine, color = l.soft, modifier = Modifier.padding(top = 14.dp),
            )
            Samples()
        }
        Ink(l.posterText) {
            Row(Modifier.navigationBarsPadding().padding(horizontal = 22.dp, vertical = 10.dp), horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                Link(t("القواعد", "Rules"), { openSite(context, "/terms") })
                Link(t("الخصوصية", "Privacy"), { openSite(context, "/privacy") })
            }
        }
    }
}

@Composable
private fun Signup(g: Google, onIn: (Me) -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var handle by remember { mutableStateOf("") }
    var free by remember { mutableStateOf<String?>(null) }
    var name by remember { mutableStateOf(g.name) }
    var year by remember { mutableStateOf("") }
    var terms by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }

    LaunchedEffect(handle) {
        free = null
        if (handle.length < Handles.min) return@LaunchedEffect
        delay(350)
        free = try { if (Api.free(handle)) "yes" else "handle_taken" } catch (e: Fail) { e.code }
    }
    fun create() = scope.launch {
        busy = true; error = ""
        try {
            val r = Api.call("POST", "/signup", JSONObject().put("idToken", g.idToken).put("handle", handle).put("name", name.trim())
                .put("birthYear", year.toInt()).put("terms", terms).put("client", "android"), device = Api.device())
            Api.token = r.getString("token"); onIn(Me.of(r.getJSONObject("me")))
        } catch (e: Fail) { error = why(e) } finally { busy = false }
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding()) {
        Text(t("فاضل حاجة بسيطة", "Nearly there"), style = big, color = l.posterInk,
            modifier = Modifier.statusBarsPadding().padding(start = 22.dp, end = 22.dp, top = 40.dp, bottom = 28.dp))
        Paper(Modifier.fillMaxWidth(), flap = if (l.dark) l.c else Color.Black) {
            Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
                Column {
                    Field(handle, { handle = it.lowercase().filter { c -> c in 'a'..'z' || c in '0'..'9' || c == '_' }.take(Handles.max) },
                        label = t("اختار اسم اللينك بتاعك", "Choose your link name"), leading = "/", ltr = true,
                        keyboard = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false, keyboardType = KeyboardType.Ascii))
                    Text(
                        when (free) { null -> " "; "yes" -> t("متاح: ", "Available: ") + "\u2066${BuildConfig.API_HOST}/$handle\u2069"; else -> why(Fail(free!!)) },
                        style = fine, color = if (free != null && free != "yes") l.red else l.soft, modifier = Modifier.padding(top = 6.dp),
                    )
                }
                Field(name, { name = it.take(40) }, label = t("اسمك اللي هيظهر للناس", "The name people will see"))
                Field(year, { year = it.map { c -> if (c in '0'..'9') '0' + (c - '0') else c }.filter(Char::isDigit).joinToString("").take(4) },
                    label = t("سنة ميلادك (مش هتظهر لحد ومش هنحفظها)", "Your birth year (never shown or saved)"), ltr = true,
                    keyboard = KeyboardOptions(keyboardType = KeyboardType.Number))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(terms, { terms = it }, colors = CheckboxDefaults.colors(checkedColor = l.btn, checkmarkColor = l.btnInk, uncheckedColor = l.ink))
                    Text(t("موافق على ", "I agree to the "))
                    Link(t("القواعد", "rules"), { openSite(context, "/terms") })
                    Text(t(" و", " and "))
                    Link(t("الخصوصية", "privacy policy"), { openSite(context, "/privacy") })
                }
                if (error.isNotEmpty()) Err(error)
                Btn(t("اعمل اللينك", "Create my link"), { create() }, wide = true,
                    enabled = !busy && free == "yes" && name.isNotBlank() && year.length == 4 && terms)
            }
        }
    }
}

/** What a page owner sees, so the first screen shows the product instead of describing it. The notes fold in once, one after another. */
@Composable
private fun Samples() {
    val notes = listOf(
        Triple("yellow", t("هو إنت لسه بتكتب شعر ولا بطلت؟", "Do you still write poetry, or did you stop?"), t("بطلت من ساعة ما اشتغلت، بس عندي كشكول كامل لو عايز تقرا", "I stopped when I started working, but I have a whole notebook if you want to read it")),
        Triple("pink", t("كنت بقعد في المدرج ورا مخصوص عشان أشوفك بتضحك", "I used to sit at the back of the lecture hall just to see you laugh"), null),
        Triple("blue", t("ردودك في الجروب ناشفة شوية، بس إنت أحن واحد لما حد يقع", "Your replies in the group chat are a bit dry, but you are the kindest when someone falls"), null),
    )
    val still = LocalContext.current.let { c -> remember { android.provider.Settings.Global.getFloat(c.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f } }
    Text(t("كده الرسايل بتوصلك", "This is how messages arrive"), style = big.copy(fontSize = 30.sp, lineHeight = 36.sp), modifier = Modifier.padding(top = 36.dp, bottom = 14.dp))
    notes.forEachIndexed { i, (c, q, r) ->
        val shown = remember { androidx.compose.animation.core.Animatable(if (still) 1f else 0f) }
        LaunchedEffect(Unit) { delay(250L + i * 180L); shown.animateTo(1f, androidx.compose.animation.core.tween(550, easing = androidx.compose.animation.core.CubicBezierEasing(.2f, .7f, .1f, 1f))) }
        Box(Modifier.padding(bottom = 14.dp).fillMaxWidth().graphicsLayer { alpha = shown.value; translationY = (1 - shown.value) * 60f; rotationZ = (1 - shown.value) * -1.5f }) {
            Column(Modifier.fillMaxWidth().clip(PaperShape(36.dp)).background(COLORS.getValue(c)).padding(start = 18.dp, end = 18.dp, top = 16.dp, bottom = 40.dp)) {
                Text(q, style = big.copy(fontSize = 24.sp, lineHeight = 32.sp), color = Color.Black)
                if (r != null) Column(Modifier.padding(top = 12.dp).fillMaxWidth().background(Color.White).border(2.dp, Color.Black).padding(horizontal = 12.dp, vertical = 10.dp)) {
                    Text(t("ردّك المنشور", "Your published reply"), style = fine, color = Color(0xFF444444))
                    Text(r, style = strong, color = Color.Black)
                }
            }
            Canvas(Modifier.align(androidx.compose.ui.AbsoluteAlignment.BottomLeft).size(36.dp)) {
                drawPath(Path().apply { moveTo(0f, 0f); lineTo(size.width, 0f); lineTo(size.width, size.height); close() }, Color.Black)
            }
        }
    }
}
