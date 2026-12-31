package com.tellmetoo.app

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

/** Published replies from the pages you follow, newest first, and the pages themselves. */
@Composable
fun Following(onBack: () -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var feed by remember { mutableStateOf<List<Answer>?>(null) }
    var next by remember { mutableStateOf<Long?>(null) }
    var pages by remember { mutableStateOf<List<Followed>?>(null) }
    var error by remember { mutableStateOf("") }
    suspend fun load(more: Boolean = false) {
        try { val (items, n) = Api.feed(if (more) next else null); feed = if (more) feed.orEmpty() + items else items; next = n } catch (e: Fail) { error = why(e) }
    }
    LaunchedEffect(Unit) { load(); try { pages = Api.following() } catch (e: Fail) { error = why(e) } }

    LazyColumn(Modifier.fillMaxSize(), contentPadding = WindowInsets.safeDrawing.asPaddingValues()) {
        item {
            Column(Modifier.padding(horizontal = 22.dp, vertical = 10.dp)) {
                Link(t("رجوع لرسايلك", "Back to your messages"), onBack)
                Text(t("اللي بتتابعهم", "People you follow"), style = big, color = if (l.dark) l.c else l.ink, modifier = Modifier.padding(top = 8.dp, bottom = 10.dp))
                if (error.isNotEmpty()) Err(error)
                if (pages?.isEmpty() == true) Text(t("لسه مش بتتابع حد. افتح لينك أي حد ودوس \"تابِع\"، وردوده المنشورة هتظهر هنا.",
                    "You don’t follow anyone yet. Open someone’s link and tap Follow, and their published replies will show up here."))
            }
        }
        items(feed.orEmpty(), key = { "a" + it.id }) { a ->
            HorizontalDivider(color = l.rule, thickness = 1.dp)
            Column(Modifier.padding(horizontal = 22.dp, vertical = 14.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Face(a.who, 40.dp)
                    Who(a.who, onClick = { openSite(context, "/${a.handle}") })
                    Text(ago(a.at), style = fine, color = l.soft)
                }
                Text(a.text, modifier = Modifier.padding(top = 4.dp))
                if (a.reply.isNotEmpty()) Text(a.reply, style = strong, modifier = Modifier.padding(top = 6.dp))
                a.pic?.let { ReplyPic(it, t("صورة رد بيها ${a.who.name}", "A picture ${a.who.name} replied with"), Modifier.padding(top = 8.dp)) }
            }
        }
        item {
            if (next != null) Btn(t("ردود أقدم", "Older replies"), { scope.launch { load(true) } }, line = true, wide = true, modifier = Modifier.padding(22.dp))
            if (!pages.isNullOrEmpty()) Text(t("الصفحات", "Pages"), style = big.copy(fontSize = 26.sp), modifier = Modifier.padding(start = 22.dp, end = 22.dp, top = 26.dp, bottom = 6.dp))
        }
        items(pages.orEmpty(), key = { "p" + it.handle }) { p ->
            HorizontalDivider(color = l.rule, thickness = 1.dp)
            Row(Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Face(p.who, 40.dp)
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Who(p.who, onClick = { openSite(context, "/${p.handle}") })
                    Text("\u2066/${p.handle}\u2069", style = fine, color = l.soft)
                }
                Link(t("إلغاء المتابعة", "Unfollow"), {
                    scope.launch {
                        try { Api.unfollow(p.handle); pages = pages?.filter { it.handle != p.handle }; feed = feed?.filter { it.handle != p.handle } } catch (e: Fail) { error = why(e) }
                    }
                })
            }
        }
        item { Spacer(Modifier.height(40.dp)) }
    }
}
