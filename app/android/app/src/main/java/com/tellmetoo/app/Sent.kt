package com.tellmetoo.app

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import org.json.JSONObject

/** Under "sent": how to hear about the reply. With notifications on there is nothing to press. */
@Composable
fun TellMe(receipt: String) {
    if (!Api.on("replyPush")) return
    val context = LocalContext.current
    var on by remember { mutableStateOf(Checker.on && Checker.allowed(context)) }
    fun turnOn() { Checker.set(context, true); Phone.watch(receipt); on = true }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { if (it) turnOn() }
    if (on) Text(t("هنبعتلك إشعار لو اترد عليك.", "We’ll notify you if they reply."), style = strong, modifier = Modifier.padding(vertical = 8.dp))
    else Btn(t("بلّغني لما يترد", "Tell me when they reply"), {
        if (Checker.allowed(context) || Build.VERSION.SDK_INT < 33) turnOn() else ask.launch(Manifest.permission.POST_NOTIFICATIONS)
    }, wide = true, modifier = Modifier.padding(vertical = 8.dp))
}

/** Replies to what was sent from this phone, newest reply first, each with the message it answers. */
@Composable
fun SentScreen(onBack: () -> Unit) {
    val l = look
    var items by remember { mutableStateOf<List<JSONObject>?>(null) }
    var error by remember { mutableStateOf("") }
    var tries by remember { mutableIntStateOf(0) }
    LaunchedEffect(tries) {
        error = ""
        items = coroutineScope {
            Api.sent().chunked(8).flatMap { some ->
                some.map { r -> async { try { Api.receipt(r) } catch (e: Fail) { if (e.code == "no_message") Api.forgetSent(r) else error = why(e); null } } }.awaitAll()
            }.filterNotNull().filter { !it.isNull("repliedAt") }.sortedByDescending { it.optLong("repliedAt") }
        }
    }
    Column(Modifier.fillMaxSize().safeDrawingPadding().padding(horizontal = 22.dp, vertical = 10.dp)) {
        Link(t("رجوع", "Back"), onBack)
        Text(t("الردود اللي جاتلك", "Replies to you"), style = big.copy(fontSize = 32.sp, lineHeight = 38.sp), color = if (l.dark) l.c else l.ink)
        Text(t("على اللي بعتّه من التليفون ده. محدش غيرك شايفها.", "To what you sent from this phone. Only you see them."), style = fine, color = l.soft)
        if (error.isNotEmpty()) { Err(error); Btn(t("جرّب تاني", "Try again"), { tries++ }, small = true, line = true) }
        val list = items
        if (list == null) Text(t("بنحمّل…", "Loading…"), style = fine, color = l.soft, modifier = Modifier.padding(top = 16.dp))
        else if (list.isEmpty() && error.isEmpty()) Text(t("لسه مفيش ردود. لما حد بعتّ له يرد، هتلاقي رسالتك ورده هنا.", "No replies yet. When someone you wrote to answers, your message and their reply show here."), modifier = Modifier.padding(top = 16.dp))
        else LazyColumn(Modifier.fillMaxSize().padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(list) { m ->
                Column(Modifier.fillMaxWidth().border(2.dp, l.edge, RoundedCornerShape(6.dp)).padding(14.dp)) {
                    Text(t("لـ ", "To ") + m.optString("name"), style = fine, color = l.soft)
                    Text(m.optString("text"), style = strong, modifier = Modifier.padding(vertical = 4.dp))
                    val reply = m.str("reply"); val pic = m.str("pic")
                    Box(Modifier.padding(vertical = 6.dp).fillMaxWidth().height(2.dp).background(l.edge))
                    reply?.let { Text(it) }
                    pic?.let { ReplyPic(it, t("صورة في الرد", "A picture in the reply"), Modifier.padding(top = 8.dp)) }
                    Text(ago(m.optLong("repliedAt")), style = fine, color = l.soft, modifier = Modifier.padding(top = 6.dp))
                }
            }
        }
    }
}
