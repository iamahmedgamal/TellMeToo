package com.tellmetoo.app

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import org.json.JSONObject

/** The one place for who you are: picture, name, page name and bio. Profile and Settings both open it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EditProfile(me: Me, setMe: (Me) -> Unit, onClose: () -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf(me.name) }
    var handle by remember { mutableStateOf(me.handle) }
    var bio by remember { mutableStateOf(me.bio) }
    var busy by remember { mutableStateOf(false) }
    var saved by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    fun change(done: () -> Unit = {}, work: suspend () -> Me) = scope.launch {
        busy = true; error = ""
        try { setMe(work()); done() } catch (e: Fail) { saved = ""; error = why(e) } finally { busy = false }
    }
    val pickFace = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) { saved = t("بنرفع الصورة…", "Uploading…"); change({ saved = t("الصورة اتحفظت", "Picture saved") }) { Me.of(Api.upload("avatar", Pics.shrink(context, uri, "avatar"))) } }
    }
    // Days left before the page name may change again.
    val wait = if (me.handleNext > 0) ((me.handleNext - System.currentTimeMillis() / 1000 + 86399) / 86400).coerceAtLeast(0) else 0L
    ModalBottomSheet(onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = l.paper, contentColor = l.ink, shape = RoundedCornerShape(0.dp)) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 22.dp).padding(bottom = 30.dp).imePadding(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(t("عدّل البروفايل", "Edit profile"), style = big.copy(fontSize = 28.sp, lineHeight = 34.sp))
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Face(me.who, 76.dp)
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (Api.pictures) Btn(if (me.avatar == null) t("حط صورة ليك", "Add your picture") else t("غيّر صورتك", "Change your picture"),
                        { pickFace.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }, enabled = !busy, small = true, icon = PICTURE)
                    if (me.avatar != null) Btn(t("شيل الصورة", "Remove picture"), { change({ saved = t("الصورة اتشالت", "Picture removed") }) { Api.update("avatar" to JSONObject.NULL) } }, enabled = !busy, small = true, line = true)
                }
            }
            if (me.avatarHeld) Text(t("صورتك الجديدة بتتراجع قبل ما تظهر للناس. لحد ما تخلص، هيظهر أول حرف من اسمك.", "Your new picture is being reviewed before people see it. Until then, your initial shows."), style = fine, color = l.soft)
            if (saved.isNotEmpty()) Text(saved, style = strong)
            Field(name, { name = it.take(40) }, label = t("اسمك (اللي بيظهر للناس)", "Your name (what people see)"))
            val fixed = me.handleFixed || wait > 0
            if (fixed) {
                Column {
                    Text(t("اسم الصفحة (اليوزرنيم)", "Username"), style = strong)
                    Text("@${me.handle}", style = bodyStyle)
                    Text(if (me.handleFixed) t("اسم الصفحة ده مش بيتغيّر.", "This username can’t be changed.") else t("تقدر تغيّره تاني بعد ${num(wait)} يوم.", "You can change it again in $wait days."), style = fine, color = l.soft)
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Field(handle, { v -> handle = v.lowercase().filter { it in 'a'..'z' || it in '0'..'9' || it == '_' }.take(Handles.max) }, label = t("اسم الصفحة (اليوزرنيم)", "Username"), ltr = true)
                    Text(t("من ${num(Handles.min.toLong())} لـ ${num(Handles.max.toLong())} حرف: إنجليزي وأرقام و _، ولازم فيه حرف. بتغيّره مرة كل ${num(Handles.days.toLong())} يوم.",
                        "${Handles.min} to ${Handles.max} characters: English letters, numbers and _, with at least one letter. You can change it once every ${Handles.days} days."), style = fine, color = l.soft)
                    if (handle != me.handle) Text(t("خلي بالك: لينكك القديم هيقف، فحط الجديد مكانه في أي حتة شاركته فيها.", "Your old link will stop working, so replace it wherever you shared it."), style = fine, color = l.red)
                }
            }
            Field(bio, { bio = it.replace('\n', ' ').take(160) }, label = t("نبذة عنك", "About you"), hint = t("سطر أو اتنين، زي: بحب الكورة والقهوة", "A line or two about you"), lines = 3)
            Text("${num(bio.length.toLong())}/160", style = fine, color = l.soft)
            if (error.isNotEmpty()) Err(error)
            Btn(t("احفظ", "Save"), {
                change(onClose) {
                    val fields = mutableListOf<Pair<String, Any>>("name" to name.trim(), "bio" to bio.trim())
                    if (!fixed && handle != me.handle) fields += "handle" to handle
                    Api.update(*fields.toTypedArray())
                }
            }, enabled = !busy && name.isNotBlank() && handle.length >= Handles.min, wide = true)
        }
    }
}
