package com.tellmetoo.app

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// --- small drawn icons, on a 24 grid, so the app carries no icon font ---

private fun icon(d: String) = PathParser().parsePathString(d).toPath()
private val HOME = icon("M3.5 10.5 12 3.5l8.5 7V20.5h-5.5v-6h-6v6H3.5z")
private val LOOK = icon("M10.5 3.5a7 7 0 1 1 0 14a7 7 0 0 1 0-14zM15.6 15.6 20.5 20.5")
private val MAIL = icon("M3 5.5h18v13H3zM3.5 6l8.5 7 8.5-7")
private val SELF = icon("M12 3.5a4 4 0 1 1 0 8a4 4 0 0 1 0-8zM4.5 20.5c0-4.2 3.4-6.5 7.5-6.5s7.5 2.3 7.5 6.5z")
private val HEART = icon("M12 20.3s-7.6-4.7-9.4-9.4C1.4 7.7 3.5 4.4 6.9 4.4c2.1 0 3.7 1.2 5.1 3.1 1.4-1.9 3-3.1 5.1-3.1 3.4 0 5.5 3.3 4.3 6.5-1.8 4.7-9.4 9.4-9.4 9.4z")

@Composable
fun Glyph(path: androidx.compose.ui.graphics.Path, size: Dp, color: Color, filled: Boolean = false, modifier: Modifier = Modifier) =
    Canvas(modifier.size(size)) {
        scale(this.size.width / 24f, Offset.Zero) {
            if (filled) drawPath(path, color, style = Fill)
            drawPath(path, color, style = Stroke(width = 2f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }

// --- the signed-in app: four places along the bottom, and people's profiles over them ---

enum class Tab { Home, Explore, Messages, Profile }

@Composable
fun Shell(me: Me, setMe: (Me) -> Unit, onSettings: () -> Unit, onOut: () -> Unit, onFollowing: () -> Unit) {
    val l = look
    var tab by rememberSaveable { mutableStateOf(Tab.Home) }
    // Profiles opened from anywhere stack up; Back walks down them.
    var people by remember { mutableStateOf(listOf<String>()) }
    var activity by remember { mutableStateOf(false) }
    var answer by remember { mutableStateOf(Links.answer) }
    LaunchedEffect(Links.answer) { Links.answer?.let { answer = it; Links.answer = null } }
    val host = LocalContext.current
    // Once, after a week of real use, Google Play's own rating card.
    LaunchedEffect(me.answers) { delay(4000); (host as? androidx.fragment.app.FragmentActivity)?.let { Rating.maybe(it, me) } }
    LaunchedEffect(Links.place) {
        when (val x = Links.place) { null -> {}; "activity" -> activity = true; "explore" -> tab = Tab.Explore; "home" -> tab = Tab.Home; "messages" -> { activity = false; answer = null; people = emptyList(); tab = Tab.Messages }; else -> if (x.startsWith("@")) people = people + x.drop(1) }
        Links.place = null
    }
    val open: (String) -> Unit = { h -> answer = null; activity = false; if (h == me.handle) { people = emptyList(); tab = Tab.Profile } else people = people + h }
    val bell: () -> Unit = { activity = true }
    val tabs = Tab.entries.filter { (it != Tab.Explore || Api.on("explore")) && (it != Tab.Home || Api.on("follows")) }
    if (tab !in tabs) tab = Tab.Messages

    BackHandler(answer != null || activity || people.isNotEmpty() || tab != tabs.first()) {
        when { answer != null -> answer = null; people.isNotEmpty() -> people = people.dropLast(1); activity -> activity = false; else -> tab = tabs.first() }
    }
    Column(Modifier.fillMaxSize()) {
        Box(Modifier.weight(1f).consumeWindowInsets(WindowInsets.navigationBars)) {
            AnimatedContent(tab, transitionSpec = { fadeIn(tween(160)) togetherWith fadeOut(tween(120)) }, label = "tab") { t ->
                when (t) {
                    Tab.Home -> FeedTab(me, setMe, open, onExplore = { tab = Tab.Explore }, onBell = bell)
                    Tab.Explore -> ExploreTab(me, open, onBell = bell)
                    Tab.Messages -> Home(me, setMe, onOut, onBell = bell, onOpen = open)
                    Tab.Profile -> ProfileTab(me, setMe, open, onSettings, onFollowing, onBell = bell)
                }
            }
            if (activity) ActivityScreen(me, setMe, onOpen = open, onAnswer = { answer = it }, onInbox = { activity = false; tab = Tab.Messages }, onProfile = { activity = false; tab = Tab.Profile }, onBack = { activity = false })
            people.lastOrNull()?.let { h -> key(h, people.size) { Box(Modifier.fillMaxSize().background(l.page)) { PersonScreen(h, me, open, onBack = { people = people.dropLast(1) }) } } }
            answer?.let { id -> key(id) { AnswerScreen(id, open, onBack = { answer = null }) } }
        }
        if (me.acting) ActingBar(setMe)
        HorizontalDivider(color = l.rule, thickness = 1.dp)
        Row(Modifier.fillMaxWidth().background(l.page).navigationBarsPadding().height(64.dp)) {
            for (t in tabs) {
                val chosen = t == tab && people.isEmpty() && !activity && answer == null
                val (path, label) = when (t) {
                    Tab.Home -> HOME to t("الرئيسية", "Home"); Tab.Explore -> LOOK to t("استكشف", "Explore")
                    Tab.Messages -> MAIL to t("رسايلي", "Messages"); Tab.Profile -> SELF to t("بروفايلي", "Profile")
                }
                Column(Modifier.weight(1f).fillMaxHeight().semantics { selected = chosen }.clickable(role = Role.Tab) { people = emptyList(); activity = false; answer = null; tab = t },
                    horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                    Box {
                        Glyph(path, 24.dp, l.ink, filled = chosen && t != Tab.Explore)
                        if (t == Tab.Messages && me.unread > 0) Text(if (me.unread > 99) "99+" else num(me.unread.toLong()), style = fine.copy(fontSize = 11.sp, lineHeight = 14.sp),
                            color = Color.Black, modifier = Modifier.align(Alignment.TopEnd).offset(x = 10.dp, y = (-6).dp).clip(RoundedCornerShape(8.dp)).background(Yellow).border(1.5.dp, l.page, RoundedCornerShape(8.dp)).padding(horizontal = 5.dp))
                    }
                    Text(label, style = fine.copy(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = if (chosen) androidx.compose.ui.text.font.FontWeight.SemiBold else null), color = if (chosen) l.ink else l.soft)
                }
            }
        }
    }
    me.warning?.let { w -> Warning(w, onDone = { setMe(me.copy(warning = null)) }) }
}

// --- pieces shared by every list of answers ---

@Composable
fun LikeButton(a: Answer, onChange: (Answer) -> Unit, onWho: (() -> Unit)? = null) {
    val l = look
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var pop by remember { mutableStateOf(false) }
    val tick = rememberTick()
    val scale by animateFloatAsState(if (pop) 1.3f else 1f, spring(Spring.DampingRatioMediumBouncy, Spring.StiffnessMedium), label = "like", finishedListener = { pop = false })
    if (!Api.on("likes")) return
    Row(Modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(4.dp)).clickable(enabled = !busy && Api.token != null, role = Role.Button) {
        val on = !a.liked
        onChange(a.copy(liked = on, likes = (a.likes + if (on) 1 else -1).coerceAtLeast(0))); if (on) { pop = true; tick() }
        scope.launch { busy = true; try { val (liked, n) = Api.like(a.id, on); onChange(a.copy(liked = liked, likes = n)) } catch (e: Fail) { onChange(a) } finally { busy = false } }
    }.semantics { contentDescription = if (a.liked) t("شيل اللايك، ${a.likes} لايك", "Unlike, ${a.likes} likes") else t("لايك، ${a.likes} لايك", "Like, ${a.likes} likes") }
        .padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Glyph(HEART, 22.dp, if (a.liked) l.red else l.ink, filled = a.liked, modifier = Modifier.graphicsLayer { scaleX = scale; scaleY = scale })
        if (a.likes > 0 && onWho == null) Text(num(a.likes.toLong()), style = fine, color = l.soft)
    }
    // On your own answer the number is its own button: it says who.
    if (a.likes > 0 && onWho != null) Box(Modifier.heightIn(min = 44.dp).widthIn(min = 36.dp).clip(RoundedCornerShape(4.dp)).clickable(role = Role.Button, onClickLabel = t("مين عمل لايك", "Who liked"), onClick = onWho), contentAlignment = Alignment.Center) {
        Text(num(a.likes.toLong()), style = strong.copy(textDecoration = androidx.compose.ui.text.style.TextDecoration.Underline), color = l.ink)
    }
}

@Composable
private fun LikersSheet(id: Long, onOpen: (String) -> Unit, onClose: () -> Unit) {
    val l = look
    var list by remember { mutableStateOf<Pair<List<Person>, Int>?>(null) }
    var error by remember { mutableStateOf("") }
    LaunchedEffect(id) { try { list = Api.likers(id) } catch (e: Fail) { error = why(e) } }
    Sheet(onClose) {
        Text(t("اللي عملوا لايك", "Who liked this"), style = big.copy(fontSize = 26.sp, lineHeight = 32.sp), modifier = Modifier.padding(bottom = 8.dp))
        if (error.isNotEmpty()) Err(error)
        if (list == null && error.isEmpty()) Ghosts(1)
        list?.let { (people, others) ->
            people.forEach { p ->
                HorizontalDivider(color = l.rule, thickness = 1.dp)
                Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { onClose(); onOpen(p.handle) }.padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Face(p, 40.dp); Column(Modifier.weight(1f)) { Who(p); Text("\u2066@${p.handle}\u2069", style = fine, color = l.soft) }; Text("›", style = strong)
                }
            }
            if (others > 0) Text(t("وكمان ${num(others.toLong())} من غير أسماء.", "And $others more without names."), style = fine, color = l.soft, modifier = Modifier.padding(top = 10.dp))
        }
    }
}

/** A published answer: the question as it was sent, the owner's reply under it, and its likes. */
@Composable
fun AnswerCard(a: Answer, showWho: Boolean, onOpen: (String) -> Unit, onChange: (Answer) -> Unit, mine: Boolean = false, pinned: Boolean = false,
               onPin: (() -> Unit)? = null, onGone: (() -> Unit)? = null, onAlone: ((Long) -> Unit)? = { Links.answer = it }, onPass: (() -> Unit)? = null) {
    val l = look
    val context = LocalContext.current
    var menu by remember { mutableStateOf(false) }
    var who by remember { mutableStateOf(false) }
    var gift by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 16.dp)) {
        if (a.promoted) Text(t("مروَّج", "Promoted"), style = fine.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold), color = l.soft, modifier = Modifier.padding(bottom = 8.dp))
        if (pinned) Row(Modifier.padding(bottom = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Glyph(PIN, 16.dp, l.soft); Text(t("رد مثبّت", "Pinned answer"), style = fine.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold), color = l.soft)
        }
        if (showWho) Row(Modifier.padding(bottom = 10.dp).clickable(role = Role.Button) { onOpen(a.handle) }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Face(a.who, 40.dp)
            Column { Who(a.who); Text("\u2066@${a.handle}\u2069", style = fine, color = l.soft) }
        }
        a.from?.let { f -> Row(Modifier.padding(bottom = 6.dp).clickable(role = Role.Button) { onOpen(f.handle) }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Face(f, 20.dp); Text(t("سؤال من ", "Asked by "), style = fine, color = l.soft); Who(f, style = fine.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold))
        } }
        // The question sits on a slip in the page's own colour, as on the website.
        Text(a.text, style = strong, color = Color.Black, modifier = Modifier.fillMaxWidth().clip(PaperShape(18.dp)).background(COLORS[a.theme] ?: Yellow).padding(start = 14.dp, end = 14.dp, top = 10.dp, bottom = 18.dp))
        if (a.reply.isNotEmpty()) Text(a.reply, style = bodyStyle.copy(fontSize = 18.sp, lineHeight = 28.sp), modifier = Modifier.padding(top = 10.dp))
        a.voice?.let { VoicePlayer(it, a.secs) }
        a.pic?.let { ReplyPic(it, t("صورة رد بيها ${a.who.name}", "A picture ${a.who.name} replied with"), Modifier.padding(top = 10.dp)) }
        Row(Modifier.fillMaxWidth().padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            LikeButton(a, onChange, if (mine && Api.on("likers")) ({ who = true }) else null)
            Box(Modifier.padding(start = 4.dp)) { ReactionsBar(a, onChange) }
            When(a.at, Modifier.padding(start = 6.dp).weight(1f))
            if (!mine && Api.opened("gifts")) IconBtn(t("ابعت هدية", "Send a gift"), { gift = true }) { Glyph(GIFTBOX, 21.dp, l.ink) }
            if (mine && !pinned && onPin != null) IconBtn(t("ثبّته فوق صفحتك", "Pin to the top of your page"), { scope.launch { runCatching { Api.pin(a.id, true); onPin() }.onSuccess { android.widget.Toast.makeText(context, t("اتثبّت في أول صفحتك", "Pinned to the top of your page"), android.widget.Toast.LENGTH_SHORT).show() } } }) { Glyph(PIN, 21.dp, l.ink) }
            IconBtn(t("صورة للستوري", "Picture for your story"), { scope.launch {
                val pic = a.pic?.let { runCatching { Api.bytes(it) }.getOrNull() }?.let { android.graphics.BitmapFactory.decodeByteArray(it, 0, it.size) }
                shareStory(context, drawStory(context, a.theme, a.text, note = a.reply.ifEmpty { null }, url = "${BuildConfig.API_HOST}/${a.handle}", pic = pic, answer = true), answerLink(a.id))
            } }) { Glyph(STORY, 21.dp, l.ink) }
            IconBtn(t("شارك الرد", "Share this answer"), { shareText(context, "${a.text}\n${answerLink(a.id)}") }) { Glyph(SHARE, 21.dp, l.ink) }
            IconBtn(t("اختيارات تانية", "More options"), { menu = true }) { Dots(l.ink) }
        }
    }
    if (menu) AnswerMenu(a, mine, pinned, onAlone, onPin, onGone, onClose = { menu = false }, onPass = onPass)
    if (who) LikersSheet(a.id, onOpen, onClose = { who = false })
    if (gift) GiftSheet(a, onClose = { gift = false })
}

/** "3 hours ago" until it is tapped, then the day and the time. */
@Composable
fun When(at: Long, modifier: Modifier = Modifier) {
    var full by remember(at) { mutableStateOf(false) }
    Text(if (full) exact(at) else ago(at), style = fine, color = look.soft, modifier = modifier.clickable(role = Role.Button) { full = !full }.padding(vertical = 8.dp))
}

/** A profile's two parts. Shown only when there is a second part to open. */
@Composable
private fun ProfileTabs(polls: Boolean, count: Int, onPick: (Boolean) -> Unit) {
    val l = look
    Row(Modifier.fillMaxWidth().padding(top = 16.dp)) {
        for ((k, label) in listOf(false to t("الردود", "Answers"), true to t("الاستطلاعات", "Polls") + if (count > 0) " ${num(count.toLong())}" else "")) {
            val on = polls == k
            Column(Modifier.weight(1f).semantics { selected = on }.clickable(role = Role.Tab) { onPick(k) }, horizontalAlignment = Alignment.CenterHorizontally) {
                Text(label, style = strong.copy(fontSize = 18.sp), color = if (on) l.ink else l.soft, modifier = Modifier.padding(vertical = 12.dp))
                Box(Modifier.fillMaxWidth().height(if (on) 4.dp else 1.dp).background(if (on) (if (l.dark) l.c else l.ink) else l.rule))
            }
        }
    }
}

/** Newest or most liked, when the page's owner allows it. */
@Composable
private fun SortChips(byLikes: Boolean, onPick: (Boolean) -> Unit) {
    val l = look
    Row(Modifier.padding(horizontal = 22.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        for ((k, label) in listOf(false to t("الأحدث", "Newest"), true to t("الأكتر لايكات", "Most liked"))) {
            val on = byLikes == k
            Text(label, style = strong, color = if (on) l.btnInk else l.ink, modifier = Modifier.clip(RoundedCornerShape(20.dp)).background(if (on) l.btn else Color.Transparent)
                .border(2.dp, if (on) l.btn else l.edge, RoundedCornerShape(20.dp)).semantics { selected = on }.clickable(role = Role.Tab) { onPick(k) }.padding(horizontal = 14.dp, vertical = 6.dp))
        }
    }
}

@Composable
fun FollowBtn(handle: String, following: Boolean, onChange: (Boolean) -> Unit, modifier: Modifier = Modifier) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    if (!Api.on("follows")) return
    Btn(if (following) t("بتتابعه", "Following") else t("تابِع", "Follow"), {
        scope.launch { busy = true; try { Api.follow(handle, !following); onChange(!following) } catch (_: Fail) {} finally { busy = false } }
    }, modifier = modifier, enabled = !busy, line = following)
}

@Composable
fun PersonRow(s: Somebody, onOpen: (String) -> Unit, onChange: (Somebody) -> Unit) {
    val l = look
    Row(Modifier.fillMaxWidth().clickable(role = Role.Button) { onOpen(s.handle) }.padding(horizontal = 22.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Face(s.who, 48.dp)
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) { Who(s.who); if (s.who.plus) PlusPill() }
            Text("\u2066@${s.handle}\u2069", style = fine, color = l.soft)
            if (s.bio.isNotEmpty()) Text(s.bio, style = fine, maxLines = 2)
        }
        if (Api.token != null) FollowBtn(s.handle, s.following, { onChange(s.copy(following = it)) })
    }
}

/** A round-cornered card for someone to follow, for the row along the top of Explore and the empty home. */
@Composable
private fun PersonCard(s: Somebody, onOpen: (String) -> Unit, onChange: (Somebody) -> Unit) {
    val l = look
    Column(Modifier.width(156.dp).border(2.dp, l.edge, RoundedCornerShape(6.dp)).clickable(role = Role.Button) { onOpen(s.handle) }.padding(14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Face(s.who, 64.dp)
        Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) { Who(s.who) }
        Text("\u2066@${s.handle}\u2069", style = fine, color = l.soft, maxLines = 1)
        Text(s.bio.ifEmpty { " " }, style = fine, maxLines = 2, minLines = 2, textAlign = TextAlign.Center, modifier = Modifier.padding(vertical = 6.dp))
        FollowBtn(s.handle, s.following, { onChange(s.copy(following = it)) }, Modifier.fillMaxWidth())
    }
}

@Composable
private fun PeopleStrip(title: String, list: List<Somebody>, onOpen: (String) -> Unit, onChange: (Somebody) -> Unit) {
    if (list.isEmpty()) return
    Text(title, style = big.copy(fontSize = 24.sp, lineHeight = 30.sp), modifier = Modifier.padding(start = 22.dp, end = 22.dp, top = 18.dp, bottom = 10.dp))
    LazyRow(contentPadding = PaddingValues(horizontal = 22.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        items(list, key = { it.handle }) { s -> PersonCard(s, onOpen, onChange) }
    }
}

@Composable
private fun TopBar(title: String, trailing: @Composable () -> Unit = {}) {
    Row(Modifier.fillMaxWidth().statusBarsPadding().padding(start = 22.dp, end = 22.dp, top = 12.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(title, style = big.copy(fontSize = 34.sp, lineHeight = 40.sp), color = if (look.dark) look.c else look.ink, modifier = Modifier.weight(1f))
        trailing()
    }
}

// --- Home: what the people you follow answered ---

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FeedTab(me: Me, setMe: (Me) -> Unit, onOpen: (String) -> Unit, onExplore: () -> Unit, onBell: () -> Unit) {
    val l = look
    val scope = rememberCoroutineScope()
    var feed by remember { mutableStateOf<List<Answer>?>(null) }
    var next by remember { mutableStateOf<Long?>(null) }
    var people by remember { mutableStateOf<List<Somebody>>(emptyList()) }
    var error by remember { mutableStateOf("") }
    var refreshing by remember { mutableStateOf(false) }
    suspend fun load(more: Boolean = false) {
        error = ""
        try { val (items, n, p) = Api.feed(if (more) next else null); feed = if (more) feed.orEmpty() + items else items; next = n; if (!more) people = p } catch (e: Fail) { error = why(e) }
    }
    LaunchedEffect(Unit) { load() }
    PullToRefreshBox(refreshing, { scope.launch { refreshing = true; load(); refreshing = false } }, Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize()) {
            item { TopBar(t("الرئيسية", "Home")) { Bell(me.activity, l.ink, onBell); Spacer(Modifier.width(8.dp)); Logo(22.dp, l.ink, if (l.dark) l.c else Color.White) } }
            if (error.isNotEmpty()) item { Column(Modifier.padding(horizontal = 22.dp)) { Err(error) } }
            item { StreakMend(me, setMe) }
            item { QuestionsRow(me, setMe, onAnswered = {}) }
            if (feed == null && error.isEmpty()) item { Ghosts() }
            if (feed?.isEmpty() == true) item {
                Empty("feed", t("هنا هتلاقي ردود الناس اللي بتتابعهم أول بأول.", "Replies from the people you follow show up here as they post them."),
                    t("ابدأ بمتابعة كام حد من دول، أو دوّر على صحابك.", "Start by following a few of these, or look for your friends.")) {
                    if (Api.on("explore")) Btn(t("دوّر على ناس", "Find people"), onExplore, line = true)
                }
            }
            if (people.isNotEmpty()) item { PeopleStrip(t("ناس ممكن تعجبك", "People you might like"), people, onOpen) { s -> people = people.map { if (it.handle == s.handle) s else it } }; Spacer(Modifier.height(14.dp)) }
            items(feed.orEmpty(), key = { "f" + it.id }) { a ->
                Column(Modifier.animateItem()) {
                    HorizontalDivider(color = l.rule, thickness = 1.dp)
                    AnswerCard(a, true, onOpen, { x -> feed = feed?.map { if (it.id == x.id) x else it } })
                }
            }
            item {
                if (next != null) Btn(t("ردود أقدم", "Older replies"), { scope.launch { load(true) } }, line = true, wide = true, modifier = Modifier.padding(22.dp))
                Spacer(Modifier.height(30.dp))
            }
        }
    }
}

// --- Explore: what's liked now, what's new, something random, and search ---

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ExploreTab(me: Me, onOpen: (String) -> Unit, onBell: () -> Unit) {
    val l = look
    val scope = rememberCoroutineScope()
    var q by remember { mutableStateOf("") }
    var found by remember { mutableStateOf<List<Somebody>?>(null) }
    var view by rememberSaveable { mutableStateOf("today") }
    var items by remember { mutableStateOf<List<Answer>?>(null) }
    var next by remember { mutableStateOf<Long?>(null) }
    var people by remember { mutableStateOf<List<Somebody>>(emptyList()) }
    var error by remember { mutableStateOf("") }
    var refreshing by remember { mutableStateOf(false) }
    val (tab, range) = when (view) { "today" -> "top" to "day"; "week" -> "top" to "week"; else -> view to "week" }
    suspend fun load(more: Boolean = false) {
        error = ""
        try {
            val (a, n, p) = Api.explore(tab, range, if (more) next else null)
            items = if (more) items.orEmpty() + a else a; next = n; if (!more && p.isNotEmpty()) people = p.filter { !it.following && it.handle != me.handle }
        } catch (e: Fail) { error = why(e) }
    }
    LaunchedEffect(view) { items = null; next = null; load() }
    LaunchedEffect(q) {
        if (q.trim().length < 2) { found = null; return@LaunchedEffect }
        delay(300); found = try { Api.search(q.trim()) } catch (e: Fail) { error = why(e); null }
    }
    Column(Modifier.fillMaxSize()) {
    PullToRefreshBox(refreshing, { scope.launch { refreshing = true; load(); refreshing = false } }, Modifier.weight(1f).fillMaxWidth()) {
        LazyColumn(Modifier.fillMaxSize()) {
            item {
                TopBar(t("استكشف", "Explore")) { Bell(me.activity, look.ink, onBell) }
                Field(q, { q = it.take(40) }, Modifier.padding(horizontal = 22.dp, vertical = 6.dp), hint = t("دوّر باسم أو يوزرنيم", "Search by name or username"),
                    keyboard = KeyboardOptions(imeAction = ImeAction.Search))
            }
            val f = found
            if (f != null) {
                if (f.isEmpty()) item { Text(t("مفيش حد بالاسم ده.", "Nobody by that name."), color = l.soft, modifier = Modifier.padding(22.dp)) }
                items(f, key = { "s" + it.handle }) { s -> PersonRow(s, onOpen) { x -> found = found?.map { if (it.handle == x.handle) x else it } } }
                return@LazyColumn
            }
            item {
                Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 22.dp, vertical = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for ((k, label) in listOf("today" to t("الأشهر النهارده", "Top today"), "week" to t("الأشهر الأسبوع ده", "Top this week"), "new" to t("الجديد", "Newest"), "random" to t("عشوائي", "Random"))) {
                        val on = view == k
                        Text(label, style = strong, color = if (on) l.btnInk else l.ink, modifier = Modifier.clip(RoundedCornerShape(20.dp)).background(if (on) l.btn else Color.Transparent)
                            .border(2.dp, if (on) l.btn else l.edge, RoundedCornerShape(20.dp)).semantics { selected = on }.clickable(role = Role.Tab) { view = k }.padding(horizontal = 14.dp, vertical = 6.dp))
                    }
                }
                Spacer(Modifier.height(12.dp))
                if (error.isNotEmpty()) Column(Modifier.padding(horizontal = 22.dp)) { Err(error) }
                if (items == null && error.isEmpty()) Ghosts()
                if (items?.isEmpty() == true) Text(t("مفيش ردود هنا لسه. جرّب \"الجديد\" أو \"عشوائي\".", "No replies here yet. Try Newest or Random."), color = l.soft, modifier = Modifier.padding(22.dp))
            }
            // Answers first; people to follow come after the first three.
            val card: @Composable androidx.compose.foundation.lazy.LazyItemScope.(Answer) -> Unit = { a ->
                Column(Modifier.animateItem()) {
                    HorizontalDivider(color = l.rule, thickness = 1.dp)
                    AnswerCard(a, true, onOpen, { x -> items = items?.map { if (it.id == x.id) x else it } },
                        onPass = if (a.handle != me.handle) ({ items = items?.filter { it.id != a.id } }) else null)
                }
            }
            items(items.orEmpty().take(3), key = { "e" + it.id }) { card(it) }
            if (items != null) item(key = "people") {
                PeopleStrip(t("ناس تتابعها", "People to follow"), people, onOpen) { s -> people = people.map { if (it.handle == s.handle) s else it } }
                Spacer(Modifier.height(12.dp))
                RandomAsk(onOpen)
                Spacer(Modifier.height(8.dp))
            }
            items(items.orEmpty().drop(3), key = { "e" + it.id }) { card(it) }
            item {
                if (view == "random" && items != null) Btn(t("هات غيرهم", "Show me others"), { scope.launch { load() } }, line = true, wide = true, modifier = Modifier.padding(22.dp))
                else if (next != null) Btn(t("كمان", "More"), { scope.launch { load(true) } }, line = true, wide = true, modifier = Modifier.padding(22.dp))
                Spacer(Modifier.height(30.dp))
            }
        }
    }
    AdBanner(me)
    }
}

// --- profiles: your own, and anyone else's ---

@Composable
private fun RowScope.Stat(n: Int, label: String, onClick: (() -> Unit)? = null) {
    Column(Modifier.weight(1f).then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier).padding(vertical = 4.dp, horizontal = 2.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(num(n.toLong()), style = big.copy(fontSize = 26.sp, lineHeight = 30.sp))
        Text(if (onClick != null) "$label ›" else label, style = if (onClick != null) fine.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold) else fine)
    }
}

@Composable
private fun ProfileHead(who: Person, bio: String, theme: String, stats: @Composable RowScope.() -> Unit, actions: @Composable RowScope.() -> Unit, top: @Composable () -> Unit) {
    val l = look.copy(c = COLORS[theme] ?: Yellow)
    CompositionLocalProvider(LocalLook provides l) {
        Ink(l.posterText) {
            Column(Modifier.fillMaxWidth().background(l.poster).statusBarsPadding().padding(start = 22.dp, end = 22.dp, top = 8.dp, bottom = 22.dp)) {
                top()
                BigFace(who, 96.dp)
                Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Who(who, style = big.copy(fontSize = 30.sp, lineHeight = 36.sp)); if (who.plus) PlusPill()
                }
                Text("\u2066@${who.handle}\u2069", style = strong)
                if (bio.isNotEmpty()) Text(bio, modifier = Modifier.padding(top = 8.dp))
                Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(26.dp), content = stats)
                Row(Modifier.padding(top = 16.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), content = actions)
            }
        }
    }
}

@Composable
fun ProfileTab(me: Me, setMe: (Me) -> Unit, onOpen: (String) -> Unit, onSettings: () -> Unit, onFollowing: () -> Unit, onBell: () -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var p by remember { mutableStateOf<Profile?>(null) }
    var error by remember { mutableStateOf("") }
    var editing by remember { mutableStateOf(false) }
    var qr by remember { mutableStateOf(false) }
    var invite by remember { mutableStateOf(false) }
    var byLikes by remember { mutableStateOf(false) }
    var polls by rememberSaveable { mutableStateOf(false) }
    suspend fun load(more: Boolean = false) {
        try { val x = Api.profile(me.handle, if (more) p?.next else null, byLikes); p = if (more && p != null) x.copy(answers = p!!.answers + x.answers) else x} catch (e: Fail) { error = why(e) }
    }
    fun sort(k: Boolean) { byLikes = k; scope.launch { load() } }
    LaunchedEffect(me.handle) { load(); runCatching { setMe(Api.me()) } }
    val onPolls = polls && Api.on("polls")
    LazyColumn(Modifier.fillMaxSize()) {
        item {
            ProfileHead(me.who, me.bio, me.theme,
                stats = {
                    if (Api.on("follows")) { Stat(me.followers, t("متابع", "followers")); Stat(me.following, t("بتتابعهم", "following"), onFollowing) }
                    Stat(me.answers, t("رد منشور", "answers")); if (Api.on("likes")) Stat(me.likes, t("لايك", "likes"), if (p?.likesSort == true && me.answers > 1) ({ polls = false; sort(true) }) else null)
                },
                actions = {
                    Btn(t("عدّل البروفايل", "Edit profile"), { editing = true }, Modifier.weight(1f))
                    Btn(t("شارك", "Share"), { shareText(context, "https://${me.link}") }, Modifier.weight(1f), line = true)
                },
                top = {
                    Row(Modifier.fillMaxWidth().padding(bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Logo(22.dp, look.posterText, if (look.dark) look.c else Color.White); Spacer(Modifier.weight(1f)); Bell(me.activity, look.posterText, onBell); Spacer(Modifier.width(6.dp)); Btn(t("الإعدادات", "Settings"), onSettings, small = true, line = true)
                    }
                })
            Column(Modifier.padding(horizontal = 22.dp)) {
                PlusOffer(me, setMe)
                BadgesRow(me.badges)
                Row(Modifier.padding(top = 12.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Btn(t("كود صفحتك", "Your QR code"), { qr = true }, small = true, line = true, icon = QRI)
                    if (Api.on("invites")) Btn(t("ادعي صحابك", "Invite friends"), { invite = true }, small = true, line = true)
                }
                WeekCard(me, setMe)
                Visitors(me)
                GiftsRow()
            }
            if (me.followers > 0) Text(t("محدش غيرك بيشوف عدد متابعينك.", "Only you see how many people follow you."), style = fine, color = l.soft, modifier = Modifier.padding(start = 22.dp, end = 22.dp, top = 10.dp))
            if (Api.on("polls")) ProfileTabs(polls, p?.polls?.size ?: 0) { polls = it }
            else Text(t("ردودك المنشورة", "Your published answers"), style = big.copy(fontSize = 26.sp, lineHeight = 32.sp), modifier = Modifier.padding(start = 22.dp, end = 22.dp, top = 20.dp, bottom = 6.dp))
            if (onPolls) { p?.let { x -> PollsSection(x.polls, mine = true) { list -> p = x.copy(polls = list) } }; if (error.isNotEmpty()) Column(Modifier.padding(horizontal = 22.dp)) { Err(error) }; return@item }
            if (p?.likesSort == true && p!!.answerCount > 1) SortChips(byLikes, ::sort)
            if (error.isNotEmpty()) Column(Modifier.padding(horizontal = 22.dp)) { Err(error) }
            if (p == null && error.isEmpty()) Ghosts(2)
            if (p?.answers?.isEmpty() == true && p?.pinned == null) Empty("answers", t("لسه مفيش ردود منشورة.", "No published answers yet."),
                t("لما ترد على رسالة وتنشر الرد، هيظهر هنا وعلى صفحتك.", "When you reply to a message and publish it, it shows here and on your page."))
        }
        if (onPolls) return@LazyColumn
        p?.pinned?.let { pin -> item(key = "pin" + pin.id) {
            HorizontalDivider(color = l.rule, thickness = 2.dp)
            AnswerCard(pin, false, onOpen, { x -> p = p?.copy(pinned = x) }, mine = true, pinned = true, onPin = { scope.launch { load() } }, onGone = { scope.launch { load(); runCatching { setMe(Api.me()) } } })
        } }
        items(p?.answers.orEmpty(), key = { "m" + it.id }) { a ->
            HorizontalDivider(color = l.rule, thickness = 1.dp)
            AnswerCard(a, false, onOpen, { x -> p = p?.copy(answers = p!!.answers.map { if (it.id == x.id) x else it }) }, mine = true,
                onPin = { scope.launch { load() } }, onGone = { scope.launch { load(); runCatching { setMe(Api.me()) } } })
        }
        item {
            if (p?.next != null) Btn(t("ردود أقدم", "Older answers"), { scope.launch { load(true) } }, line = true, wide = true, modifier = Modifier.padding(22.dp))
            Spacer(Modifier.height(30.dp))
        }
    }
    if (editing) EditProfile(me, setMe, onClose = { editing = false })
    if (qr) QRSheet(me, onClose = { qr = false })
    if (invite) InviteSheet(onClose = { invite = false })
}

@Composable
fun PersonScreen(handle: String, me: Me, onOpen: (String) -> Unit, onBack: () -> Unit) {
    val l = look
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var p by remember { mutableStateOf<Profile?>(null) }
    var error by remember { mutableStateOf("") }
    var asking by remember { mutableStateOf(false) }
    var byLikes by remember { mutableStateOf(false) }
    var polls by rememberSaveable { mutableStateOf<Boolean?>(null) }
    suspend fun load(more: Boolean = false) {
        try { val x = Api.profile(handle, if (more) p?.next else null, byLikes); p = if (more && p != null) x.copy(answers = p!!.answers + x.answers) else x } catch (e: Fail) { error = why(e) }
    }
    fun sort(k: Boolean) { byLikes = k; scope.launch { load() } }
    LaunchedEffect(handle) { load() }
    val x = p
    if (x == null) {
        Column(Modifier.fillMaxSize().statusBarsPadding().padding(22.dp)) {
            Link(t("رجوع", "Back"), onBack)
            if (error.isNotEmpty()) Err(if (error == why(Fail("no_page"))) t("مفيش صفحة بالاسم ده.", "There’s no page with this name.") else error)
        }
        return
    }
    val hasPolls = Api.on("polls") && x.polls.isNotEmpty()
    // Someone with polls and no answers yet opens on the polls.
    val onPolls = hasPolls && (polls ?: (x.answers.isEmpty() && x.pinned == null))
    LazyColumn(Modifier.fillMaxSize()) {
        item {
            ProfileHead(x.who, x.bio, x.theme,
                stats = { Stat(x.answerCount, t("رد منشور", "answers")); if (Api.on("likes")) Stat(x.likes, t("لايك", "likes"), if (x.likesSort && x.answerCount > 1) ({ polls = false; sort(true) }) else null) },
                actions = {
                    Btn(t("اسأله", "Ask"), { asking = true }, Modifier.weight(1f), enabled = !x.paused)
                    if (x.following != null) FollowBtn(x.handle, x.following, { p = x.copy(following = it) }, Modifier.weight(1f))
                },
                top = {
                    Row(Modifier.fillMaxWidth().padding(bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Btn(t("رجوع", "Back"), onBack, small = true, line = true); Spacer(Modifier.weight(1f)); Btn(t("شارك", "Share"), { shareText(context, "https://${BuildConfig.API_HOST}/${x.handle}") }, small = true, line = true, icon = SHARE)
                    }
                })
            Column(Modifier.padding(horizontal = 22.dp)) { BadgesRow(x.badges) }
            if (x.paused) Text(t("${x.who.name} واقف استقبال الرسايل دلوقتي.", "${x.who.name} isn’t taking messages right now."), style = strong, modifier = Modifier.padding(22.dp))
            if (hasPolls) ProfileTabs(onPolls, x.polls.size) { polls = it }
            else Text(t("ردوده", "Answers"), style = big.copy(fontSize = 26.sp, lineHeight = 32.sp), modifier = Modifier.padding(start = 22.dp, end = 22.dp, top = 20.dp, bottom = 6.dp))
            if (onPolls) { PollsSection(x.polls, mine = false) { list -> p = x.copy(polls = list) }; return@item }
            if (x.likesSort && x.answerCount > 1) SortChips(byLikes, ::sort)
            if (x.answers.isEmpty() && x.pinned == null) Empty("answers", t("لسه مانشرش ردود.", "No published answers yet."), t("ابعتله أول سؤال، يمكن يرد عليه وينشره.", "Send the first question. They might answer it here."))
        }
        if (onPolls) return@LazyColumn
        x.pinned?.let { pin -> item(key = "pin" + pin.id) {
            HorizontalDivider(color = l.rule, thickness = 2.dp)
            AnswerCard(pin, false, onOpen, { y -> p = x.copy(pinned = y) }, pinned = true)
        } }
        items(x.answers, key = { "p" + it.id }) { a ->
            HorizontalDivider(color = l.rule, thickness = 1.dp)
            AnswerCard(a, false, onOpen, { y -> p = x.copy(answers = x.answers.map { if (it.id == y.id) y else it }) })
        }
        item {
            if (x.next != null) Btn(t("ردود أقدم", "Older answers"), { scope.launch { load(true) } }, line = true, wide = true, modifier = Modifier.padding(22.dp))
            Spacer(Modifier.height(30.dp))
        }
    }
    if (asking) AskSheet(x, onClose = { asking = false })
}

/** Writing to someone from inside the app. It goes without a name, exactly like the website. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AskSheet(p: Profile, onClose: () -> Unit) {
    val l = look
    val scope = rememberCoroutineScope()
    var text by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var sent by remember { mutableStateOf<Boolean?>(null) }
    var named by remember { mutableStateOf(p.namedOnly) }
    var receipt by remember { mutableStateOf<String?>(null) }
    var sentText by remember { mutableStateOf("") }
    val max = Api.config?.optInt("maxMessage", 500)?.takeIf { it > 0 } ?: 500
    ModalBottomSheet(onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = l.paper, contentColor = l.ink, shape = RoundedCornerShape(0.dp)) {
        Column(Modifier.padding(horizontal = 22.dp).padding(bottom = 30.dp).imePadding()) {
            if (sent != null) {
                Text(t("وصلت.", "Sent."), style = big)
                receipt?.let { r -> UndoBar(r, onUndone = { text = sentText; sent = null; receipt = null }); TellMe(r) }
                Text(if (named) t("${p.who.name} هيشوف إنها منك. لو رد ونشر الرد، هيظهر على صفحته باسمك.", "${p.who.name} will see it’s from you. If they publish a reply, it shows on their page with your name.")
                    else t("${p.who.name} مش هيعرف إنها منك. لو رد ونشر الرد، هيظهر على صفحته.", "${p.who.name} won’t know it’s from you. If they publish a reply, it shows on their page."), modifier = Modifier.padding(vertical = 10.dp))
                if (sent == true) Text(t("لو إنت مضايق أو محتاج حد تكلمه، كلّم حد بتثق فيه.", "If you’re going through something, talk to someone you trust."), style = fine, color = l.soft)
                Btn(t("اكتب واحدة تانية", "Write another"), { text = ""; sent = null }, line = true, wide = true, modifier = Modifier.padding(top = 14.dp))
                return@Column
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) { Face(p.who, 36.dp); Text(t("رسالة لـ ", "To ") + p.who.name, style = strong) }
            Text(p.ask, style = big.copy(fontSize = 28.sp, lineHeight = 34.sp), modifier = Modifier.padding(vertical = 12.dp))
            Field(text, { text = it.take(max) }, hint = t("اكتب هنا…", "Write here…"), lines = 5)
            // Anonymous unless the asker chooses otherwise, one message at a time.
            if (p.namedOnly) Text(t("${p.who.name} بيستقبل رسايل بأسماء بس، فاسمك هيظهر.", "${p.who.name} only takes messages with a name, so yours will show."), style = strong, modifier = Modifier.padding(top = 10.dp))
            else Row(Modifier.fillMaxWidth().padding(top = 10.dp).clickable(role = Role.Switch) { named = !named }, verticalAlignment = Alignment.CenterVertically) {
                Text(if (named) t("${p.who.name} هيشوف اسمك", "${p.who.name} will see your name") else t("ابعت باسمي بدل ما تبقى مجهول", "Send with my name instead"), style = strong, modifier = Modifier.weight(1f))
                androidx.compose.material3.Switch(named, { named = it }, colors = androidx.compose.material3.SwitchDefaults.colors(checkedTrackColor = l.btn, checkedThumbColor = l.btnInk))
            }
            Row(Modifier.fillMaxWidth().padding(top = 6.dp)) {
                Text(if (named) t("اسمك هيظهر مع الرسالة.", "Your name shows with it.") else t("اسمك مش هيظهر.", "Your name won’t show."), style = fine, color = l.soft, modifier = Modifier.weight(1f))
                Text("${num(text.length.toLong())}/${num(max.toLong())}", style = fine, color = l.soft)
            }
            if (error.isNotEmpty()) Err(error)
            Btn(t("ابعت", "Send"), {
                scope.launch { busy = true; error = ""; try { val (care, r) = Api.ask(p.handle, text.trim(), named); sentText = text.trim(); receipt = r; sent = care } catch (e: Fail) { error = why(e) } finally { busy = false } }
            }, enabled = !busy && text.isNotBlank(), wide = true, modifier = Modifier.padding(top = 12.dp))
        }
    }
}

/** A notice from staff stays over everything until the owner says they read it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Warning(w: org.json.JSONObject, onDone: () -> Unit) {
    val l = look
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    ModalBottomSheet({}, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true, confirmValueChange = { false }), containerColor = l.paper, contentColor = l.ink, shape = RoundedCornerShape(0.dp)) {
        Column(Modifier.padding(horizontal = 22.dp).padding(bottom = 30.dp)) {
            Text(t("تنبيه من فريق TellMeToo", "A notice from the TellMeToo team"), style = big.copy(fontSize = 28.sp, lineHeight = 34.sp))
            Text(w.optString("text"), modifier = Modifier.padding(vertical = 14.dp))
            Btn(t("فهمت", "I understand"), { scope.launch { busy = true; runCatching { Api.understood(w.optLong("id")) }; busy = false; onDone() } }, enabled = !busy, wide = true)
        }
    }
}

/** Shown when staff set a newer oldest-allowed build than this one. */
@Composable
fun UpdateNeeded() {
    val context = LocalContext.current
    val said = Api.config?.optJSONObject("updateText")
    Column(Modifier.fillMaxSize().safeDrawingPadding().padding(24.dp), verticalArrangement = Arrangement.Center) {
        Mark(72.dp)
        Text(t("حدّث TellMeToo", "Update TellMeToo"), style = big, modifier = Modifier.padding(top = 20.dp))
        Text(said?.let { t(it.optString("ar").ifEmpty { it.optString("en") }, it.optString("en").ifEmpty { it.optString("ar") }) }
            ?: t("في نسخة جديدة من TellMeToo لازم تنزّلها علشان تكمّل.", "There’s a new version of TellMeToo. Update to keep going."), modifier = Modifier.padding(vertical = 14.dp))
        Btn(t("حدّث من Google Play", "Update on Google Play"), {
            runCatching { context.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("market://details?id=${context.packageName}"))) }
                .onFailure { openSite(context, "/") }
        }, wide = true)
    }
}
