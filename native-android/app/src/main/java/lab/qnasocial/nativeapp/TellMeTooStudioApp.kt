package lab.qnasocial.nativeapp

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.UUID

internal enum class AppTab { FEED, DISCOVER, CHAT, INBOX, PROFILE }
internal enum class SubScreen { NONE, NOTIFICATIONS, CREATOR, MODERATION, SETTINGS }

internal data class UserProfile(
    val username: String,
    val displayName: String,
    val bio: String,
    val followers: Int,
    val following: Int,
    val isFollowed: Boolean = false,
    val acceptQuestions: Boolean = true,
    val allowAnonymous: Boolean = true
)

internal data class FeedPost(
    val id: String,
    val recipientName: String,
    val recipientUsername: String,
    val senderLabel: String,
    val question: String,
    val answer: String,
    val hearts: Int,
    val supports: Int,
    val heartedByMe: Boolean = false,
    val supportedByMe: Boolean = false,
    val timeAgoAr: String,
    val timeAgoEn: String
)

internal data class PrivateReplyItem(
    val id: String,
    val fromMe: Boolean,
    val text: String
)

internal data class StudioInboxItem(
    val id: String,
    val kind: String, // "question" | "confession"
    val isPrivate: Boolean,
    val anonymous: Boolean,
    val senderName: String?,
    val text: String,
    val answer: String? = null,
    val favorited: Boolean = false,
    val replies: List<PrivateReplyItem> = emptyList()
)

internal data class ChatMessage(
    val id: String,
    val fromMe: Boolean,
    val text: String
)

internal data class AppNotification(
    val id: String,
    val kind: String, // "message" | "private_reply" | "follow" | "reaction" | "chat_match"
    val read: Boolean
)

internal data class ModCase(
    val id: String,
    val source: String,
    val reason: String,
    val priority: String,
    val preview: String,
    val status: String = "open"
)

private fun copyToClipboard(ctx: Context, text: String) {
    val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
    cm?.setPrimaryClip(ClipData.newPlainText("TellMeToo", text))
}

private fun shareViaAndroid(ctx: Context, text: String) {
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, text)
    }
    ctx.startActivity(Intent.createChooser(intent, "TellMeToo"))
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun TellMeTooStudioApp() {
    var arabic by rememberSaveable { mutableStateOf(true) }
    var themeMode by rememberSaveable { mutableStateOf(BrandThemeMode.SYSTEM) }
    var entered by rememberSaveable { mutableStateOf(false) }
    var rulesAccepted by rememberSaveable { mutableStateOf(false) }
    var activeTab by rememberSaveable { mutableStateOf(AppTab.FEED) }
    var subScreen by rememberSaveable { mutableStateOf(SubScreen.NONE) }
    var toastMsg by remember { mutableStateOf<String?>(null) }

    val t: (String, String) -> String = { a, b -> if (arabic) a else b }
    val ctx = LocalContext.current

    // Rich, alive initial state
    var myProfile by remember {
        mutableStateOf(
            UserProfile(
                username = "ahmed_g",
                displayName = "أحمد جمال",
                bio = "اسألني أي سؤال أو صارحني بحاجة في بالك · الخاص يفضل خاص",
                followers = 148,
                following = 24
            )
        )
    }
    var people by remember {
        mutableStateOf(
            listOf(
                UserProfile("salma_n", "سلمى نبيل", "قهوة، كتب، وأسئلة صريحة", 312, 41, isFollowed = true),
                UserProfile("omar_k", "عمر خالد", "مبرمج وبحب الحكايات الحقيقية", 205, 19, isFollowed = true),
                UserProfile("mariam_a", "مريم عادل", "تصميم وتصوير · ابعتلي رأيك بصراحة", 489, 63, isFollowed = false),
                UserProfile("youssef_m", "يوسف محمود", "جيمينج وبث مباشر كل جمعة", 620, 35, isFollowed = false)
            )
        )
    }
    var feed by remember {
        mutableStateOf(
            listOf(
                FeedPost(
                    "f1", "سلمى نبيل", "salma_n", "مجهول",
                    "إيه عادة بسيطة فرقت معاك جداً السنة دي؟",
                    "إني أكتب 3 حاجات حلوة حصلت في يومي قبل ما أنام — بتغير المود تماماً.",
                    hearts = 24, supports = 9, timeAgoAr = "منذ 15 دقيقة", timeAgoEn = "15m ago"
                ),
                FeedPost(
                    "f2", "عمر خالد", "omar_k", "سلمى نبيل",
                    "لو عندك يوم فاضي بالكامل من غير موبايل، هتقضيه إزاي؟",
                    "قهوة على البحر مع كتاب حلو ومشي ساعتين من غير استعجال.",
                    hearts = 18, supports = 6, timeAgoAr = "منذ ساعة", timeAgoEn = "1h ago"
                )
            )
        )
    }
    var inbox by remember {
        mutableStateOf(
            listOf(
                StudioInboxItem(
                    "in1", "confession", isPrivate = true, anonymous = true, senderName = null,
                    text = "بصراحة كلامك وطريقتك في المساعدة فرقت معايا جداً الأسبوع ده، شكراً ليك!",
                    favorited = true,
                    replies = listOf(PrivateReplyItem("pr0", true, "كلامك فرحني جداً، ربنا يسعدك!"))
                ),
                StudioInboxItem(
                    "in2", "question", isPrivate = false, anonymous = true, senderName = null,
                    text = "إيه أكتر مشروع فخور إنك اشتغلت عليه الفترة الأخيرة؟"
                ),
                StudioInboxItem(
                    "in3", "question", isPrivate = true, anonymous = false, senderName = "سلمى نبيل",
                    text = "ترشحلي كتاب خفيف أبدأ بيه الأسبوع ده؟"
                )
            )
        )
    }
    var notifications by remember {
        mutableStateOf(
            listOf(
                AppNotification("n1", "message", read = false),
                AppNotification("n2", "follow", read = false),
                AppNotification("n3", "reaction", read = true)
            )
        )
    }
    var modCases by remember {
        mutableStateOf(
            listOf(
                ModCase("mc1", "Random Chat", "sexual", "high", "تم حظر محتوى غير لائق تلقائياً قبل الوصول للطرف التاني")
            )
        )
    }
    var hiddenWords by remember { mutableStateOf(listOf("إعلان", "spam")) }

    // Random Chat state
    var chatActive by remember { mutableStateOf(false) }
    var chatMessages by remember { mutableStateOf<List<ChatMessage>>(emptyList()) }
    var chatNotice by remember { mutableStateOf<String?>(null) }

    // OBS / Creator state
    var obsLive by remember { mutableStateOf(false) }
    var obsTitle by remember { mutableStateOf("جلسة أسئلة اللايف") }
    var obsShownQuestion by remember { mutableStateOf<String?>(null) }

    // Dialog states
    var composeTarget by remember { mutableStateOf<Pair<UserProfile, String>?>(null) } // profile + "question"|"confession"
    var activeStudioInboxItem by remember { mutableStateOf<StudioInboxItem?>(null) }

    val unreadCount = notifications.count { !it.read }

    CompositionLocalProvider(LocalLayoutDirection provides if (arabic) LayoutDirection.Rtl else LayoutDirection.Ltr) {
        BrandTheme(themeMode) {
            Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                if (!entered) {
                    WelcomeScreen(
                        arabic = arabic,
                        themeMode = themeMode,
                        rulesAccepted = rulesAccepted,
                        onToggleRules = { rulesAccepted = it },
                        onToggleLang = { arabic = !arabic },
                        onCycleTheme = { themeMode = themeMode.next() },
                        onEnter = { entered = true },
                        t = t
                    )
                } else {
                    Scaffold(
                        containerColor = MaterialTheme.colorScheme.background,
                        topBar = {
                            StudioTopBar(
                                title = when (subScreen) {
                                    SubScreen.NOTIFICATIONS -> t("الإشعارات", "Notifications")
                                    SubScreen.CREATOR -> t("غرفة البث و OBS", "Creator & OBS")
                                    SubScreen.MODERATION -> t("لوحة المراجعة والأمان", "Moderation & Safety")
                                    SubScreen.SETTINGS -> t("الإعدادات", "Settings")
                                    SubScreen.NONE -> when (activeTab) {
                                        AppTab.FEED -> t("الرئيسية", "Home")
                                        AppTab.DISCOVER -> t("اكتشف واسأل", "Discover & Ask")
                                        AppTab.CHAT -> t("دردشة عشوائية", "Random Chat")
                                        AppTab.INBOX -> t("الرسائل", "Inbox")
                                        AppTab.PROFILE -> t("حسابي", "My Profile")
                                    }
                                },
                                showBack = subScreen != SubScreen.NONE,
                                unreadCount = unreadCount,
                                onBack = { subScreen = SubScreen.NONE },
                                onOpenNotifications = { subScreen = SubScreen.NOTIFICATIONS },
                                t = t
                            )
                        },
                        bottomBar = {
                            if (subScreen == SubScreen.NONE) {
                                StudioBottomNav(
                                    active = activeTab,
                                    inboxCount = inbox.count { it.answer == null },
                                    onSelect = { activeTab = it; toastMsg = null },
                                    t = t
                                )
                            }
                        }
                    ) { insets ->
                        Column(
                            Modifier
                                .fillMaxSize()
                                .padding(insets)
                                .verticalScroll(rememberScrollState())
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalArrangement = Arrangement.spacedBy(14.dp)
                        ) {
                            AnimatedVisibility(visible = toastMsg != null) {
                                toastMsg?.let { msg ->
                                    Surface(
                                        color = MaterialTheme.colorScheme.primaryContainer,
                                        shape = RoundedCornerShape(12.dp),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Row(
                                            Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Text(msg, Modifier.weight(1f), color = MaterialTheme.colorScheme.onPrimaryContainer, style = MaterialTheme.typography.bodyMedium)
                                            TextButton(onClick = { toastMsg = null }) { Text(t("تم", "OK")) }
                                        }
                                    }
                                }
                            }

                            when (subScreen) {
                                SubScreen.NOTIFICATIONS -> NotificationsScreen(
                                    items = notifications,
                                    onMarkAllRead = {
                                        notifications = notifications.map { it.copy(read = true) }
                                        toastMsg = t("تم تحديد كل الإشعارات كمقروءة", "All notifications marked as read")
                                    },
                                    onOpen = { kind ->
                                        subScreen = SubScreen.NONE
                                        activeTab = when (kind) {
                                            "follow" -> AppTab.PROFILE
                                            "chat_match" -> AppTab.CHAT
                                            else -> AppTab.INBOX
                                        }
                                    },
                                    t = t
                                )
                                SubScreen.CREATOR -> CreatorObsScreen(
                                    obsLive = obsLive,
                                    obsTitle = obsTitle,
                                    obsShownQuestion = obsShownQuestion,
                                    questions = inbox.filter { !it.isPrivate },
                                    onTitleChange = { obsTitle = it },
                                    onToggleLive = {
                                        obsLive = !obsLive
                                        if (!obsLive) obsShownQuestion = null
                                    },
                                    onShowQuestion = { obsShownQuestion = it },
                                    onPanicHide = {
                                        obsShownQuestion = null
                                        toastMsg = t("تم إخفاء السؤال من البث فوراً", "Question hidden from OBS immediately")
                                    },
                                    onCopyObs = {
                                        copyToClipboard(ctx, "https://tellmetoo.app/obs/${myProfile.username}?obs=1")
                                        toastMsg = t("تم نسخ رابط OBS الشفاف", "Transparent OBS link copied")
                                    },
                                    t = t
                                )
                                SubScreen.MODERATION -> ModerationDashboardScreen(
                                    cases = modCases,
                                    onResolve = { cid, action ->
                                        modCases = modCases.map { if (it.id == cid) it.copy(status = action) else it }
                                        toastMsg = t("تم تنفيذ القرار وحماية المجتمع", "Moderation action applied")
                                    },
                                    t = t
                                )
                                SubScreen.SETTINGS -> SettingsScreen(
                                    arabic = arabic,
                                    themeMode = themeMode,
                                    profile = myProfile,
                                    hiddenWords = hiddenWords,
                                    onToggleLang = { arabic = !arabic },
                                    onCycleTheme = { themeMode = themeMode.next() },
                                    onToggleAnon = { myProfile = myProfile.copy(allowAnonymous = it) },
                                    onAddHiddenWord = { w ->
                                        val clean = w.trim()
                                        if (clean.isNotEmpty() && !hiddenWords.contains(clean)) {
                                            hiddenWords = hiddenWords + clean
                                        }
                                    },
                                    onRemoveHiddenWord = { w -> hiddenWords = hiddenWords - w },
                                    onSignOut = {
                                        entered = false
                                        subScreen = SubScreen.NONE
                                    },
                                    t = t
                                )
                                SubScreen.NONE -> when (activeTab) {
                                    AppTab.FEED -> FeedTabScreen(
                                        posts = feed,
                                        onAskFriend = { activeTab = AppTab.DISCOVER },
                                        onStartChat = { activeTab = AppTab.CHAT },
                                        onReactHeart = { id ->
                                            feed = feed.map { p ->
                                                if (p.id == id) p.copy(
                                                    heartedByMe = !p.heartedByMe,
                                                    hearts = if (p.heartedByMe) p.hearts - 1 else p.hearts + 1
                                                ) else p
                                            }
                                        },
                                        onReactSupport = { id ->
                                            feed = feed.map { p ->
                                                if (p.id == id) p.copy(
                                                    supportedByMe = !p.supportedByMe,
                                                    supports = if (p.supportedByMe) p.supports - 1 else p.supports + 1
                                                ) else p
                                            }
                                        },
                                        onShare = { p ->
                                            shareViaAndroid(ctx, "${p.question}\n\n${p.answer}\n— @${p.recipientUsername} على TellMeToo")
                                        },
                                        onReport = { p ->
                                            modCases = listOf(ModCase(UUID.randomUUID().toString(), "Feed", "report", "high", p.question)) + modCases
                                            feed = feed.filterNot { it.id == p.id }
                                            toastMsg = t("تم إخفاء المنشور وإرسال البلاغ للمراجعة", "Post hidden and reported for review")
                                        },
                                        t = t
                                    )
                                    AppTab.DISCOVER -> DiscoverTabScreen(
                                        people = people,
                                        onToggleFollow = { uname ->
                                            people = people.map { u ->
                                                if (u.username == uname) u.copy(
                                                    isFollowed = !u.isFollowed,
                                                    followers = if (u.isFollowed) u.followers - 1 else u.followers + 1
                                                ) else u
                                            }
                                        },
                                        onCompose = { person, kind -> composeTarget = person to kind },
                                        t = t
                                    )
                                    AppTab.CHAT -> RandomChatTabScreen(
                                        active = chatActive,
                                        messages = chatMessages,
                                        notice = chatNotice,
                                        onJoin = {
                                            chatActive = true
                                            chatNotice = null
                                            chatMessages = listOf(
                                                ChatMessage(
                                                    UUID.randomUUID().toString(),
                                                    fromMe = false,
                                                    text = t("أهلاً! أنا متصل مجهول. تحب نتكلم في إيه النهاردة؟", "Hey! Anonymous partner here. What's on your mind today?")
                                                )
                                            )
                                        },
                                        onNext = {
                                            chatNotice = t("تم توصيلك بشخص مجهول جديد", "Matched with a new anonymous partner")
                                            chatMessages = listOf(
                                                ChatMessage(
                                                    UUID.randomUUID().toString(),
                                                    fromMe = false,
                                                    text = t("مساء الخير! يومك عامل إيه؟", "Hi there! How's your day going?")
                                                )
                                            )
                                        },
                                        onLeave = {
                                            chatActive = false
                                            chatMessages = emptyList()
                                            chatNotice = t("تم إنهاء المحادثة بنجاح", "Chat ended")
                                        },
                                        onSend = { text ->
                                            val verdict = ContentSafety.check(text)
                                            if (!verdict.safe && verdict.severity == "high") {
                                                chatNotice = t(
                                                    "تم منع الرسالة تلقائياً لمخالفة قواعد المجتمع الآمن (ممنوع أي محتوى جنسي أو مؤذي) وتم تسجيلها للمراجعة.",
                                                    "Message blocked by community safety rules (sexual or harmful content prohibited) and flagged for review."
                                                )
                                                modCases = listOf(
                                                    ModCase(UUID.randomUUID().toString(), "Random Chat", verdict.reason ?: "sexual", "high", text)
                                                ) + modCases
                                                false
                                            } else {
                                                chatNotice = null
                                                chatMessages = chatMessages + ChatMessage(UUID.randomUUID().toString(), true, text)
                                                true
                                            }
                                        },
                                        onReport = { reason ->
                                            modCases = listOf(
                                                ModCase(UUID.randomUUID().toString(), "Random Chat", reason, "high", "بلاغ مباشر من دردشة عشوائية")
                                            ) + modCases
                                            chatActive = false
                                            chatMessages = emptyList()
                                            chatNotice = t("تم استلام البلاغ وإنهاء المحادثة وحظر الطرف التاني نهائياً.", "Report received. Chat ended and partner blocked.")
                                        },
                                        t = t
                                    )
                                    AppTab.INBOX -> InboxTabScreen(
                                        items = inbox,
                                        onToggleFav = { id ->
                                            inbox = inbox.map { if (it.id == id) it.copy(favorited = !it.favorited) else it }
                                        },
                                        onOpenItem = { activeStudioInboxItem = it },
                                        onCopyLink = {
                                            copyToClipboard(ctx, "https://tellmetoo.app/u/${myProfile.username}")
                                            toastMsg = t("تم نسخ رابطك الخاص!", "Your profile link is copied!")
                                        },
                                        t = t
                                    )
                                    AppTab.PROFILE -> ProfileTabScreen(
                                        profile = myProfile,
                                        openCasesCount = modCases.count { it.status == "open" },
                                        onToggleAccept = { myProfile = myProfile.copy(acceptQuestions = it) },
                                        onCopyLink = {
                                            copyToClipboard(ctx, "https://tellmetoo.app/u/${myProfile.username}")
                                            toastMsg = t("تم نسخ رابطك: tellmetoo.app/u/${myProfile.username}", "Copied: tellmetoo.app/u/${myProfile.username}")
                                        },
                                        onShareStory = {
                                            shareViaAndroid(
                                                ctx,
                                                t(
                                                    "اسألني أي سؤال أو صارحني بحاجة في بالك (الخاص يفضل خاص) 👇\nhttps://tellmetoo.app/u/${myProfile.username}",
                                                    "Ask me anything or leave an anonymous note (private stays private) 👇\nhttps://tellmetoo.app/u/${myProfile.username}"
                                                )
                                            )
                                        },
                                        onOpenCreator = { subScreen = SubScreen.CREATOR },
                                        onOpenModeration = { subScreen = SubScreen.MODERATION },
                                        onOpenSettings = { subScreen = SubScreen.SETTINGS },
                                        t = t
                                    )
                                }
                            }
                            Spacer(Modifier.height(16.dp))
                        }
                    }

                    // Compose Question / Confession Dialog
                    composeTarget?.let { (person, initialKind) ->
                        ComposeDialog(
                            person = person,
                            initialKind = initialKind,
                            onDismiss = { composeTarget = null },
                            onSubmit = { text, kind, anon ->
                                val verdict = ContentSafety.check(text)
                                if (!verdict.safe && verdict.severity == "high") {
                                    modCases = listOf(
                                        ModCase(UUID.randomUUID().toString(), "Compose", verdict.reason ?: "sexual", "high", text)
                                    ) + modCases
                                    toastMsg = t(
                                        "تم منع الرسالة تلقائياً لمخالفة قواعد المجتمع الآمن.",
                                        "Blocked automatically by community safety rules."
                                    )
                                    false
                                } else {
                                    toastMsg = t("تم إرسال رسالتك إلى ${person.displayName} بنجاح!", "Sent to ${person.displayName}!")
                                    composeTarget = null
                                    true
                                }
                            },
                            t = t
                        )
                    }

                    // Inbox Message Detail + Private Reply + Public Answer Dialog
                    activeStudioInboxItem?.let { item ->
                        val fresh = inbox.find { it.id == item.id } ?: item
                        InboxDetailDialog(
                            item = fresh,
                            onDismiss = { activeStudioInboxItem = null },
                            onSendPrivateReply = { replyText ->
                                val verdict = ContentSafety.check(replyText)
                                if (!verdict.safe && verdict.severity == "high") {
                                    modCases = listOf(
                                        ModCase(UUID.randomUUID().toString(), "Private Reply", verdict.reason ?: "sexual", "high", replyText)
                                    ) + modCases
                                    toastMsg = t("تم منع الرد لمخالفة قواعد المجتمع الآمن.", "Reply blocked by safety rules.")
                                    false
                                } else {
                                    val newReply = PrivateReplyItem(UUID.randomUUID().toString(), true, replyText)
                                    inbox = inbox.map { if (it.id == fresh.id) it.copy(replies = it.replies + newReply) else it }
                                    true
                                }
                            },
                            onPublishAnswer = { answerText ->
                                inbox = inbox.map { if (it.id == fresh.id) it.copy(answer = answerText) else it }
                                feed = listOf(
                                    FeedPost(
                                        UUID.randomUUID().toString(),
                                        myProfile.displayName,
                                        myProfile.username,
                                        if (fresh.anonymous) t("مجهول", "Anonymous") else fresh.senderName ?: t("مجهول", "Anonymous"),
                                        fresh.text,
                                        answerText,
                                        hearts = 1,
                                        supports = 0,
                                        timeAgoAr = "الآن",
                                        timeAgoEn = "Just now"
                                    )
                                ) + feed
                                toastMsg = t("تم نشر ردك في الصفحة الرئيسية!", "Your answer is now live on the feed!")
                                activeStudioInboxItem = null
                            },
                            onReport = {
                                modCases = listOf(ModCase(UUID.randomUUID().toString(), "Inbox", "report", "high", fresh.text)) + modCases
                                inbox = inbox.filterNot { it.id == fresh.id }
                                activeStudioInboxItem = null
                                toastMsg = t("تم إخفاء الرسالة وإرسال البلاغ وحظر المرسل.", "Message hidden, reported, and sender blocked.")
                            },
                            onDelete = {
                                inbox = inbox.filterNot { it.id == fresh.id }
                                activeStudioInboxItem = null
                                toastMsg = t("تم حذف الرسالة نهائياً.", "Message deleted permanently.")
                            },
                            t = t
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun WelcomeScreen(
    arabic: Boolean,
    themeMode: BrandThemeMode,
    rulesAccepted: Boolean,
    onToggleRules: (Boolean) -> Unit,
    onToggleLang: () -> Unit,
    onCycleTheme: () -> Unit,
    onEnter: () -> Unit,
    t: (String, String) -> String
) {
    Column(
        Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 22.dp, vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            BrandLockup("", compact = true)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                AssistChip(onClick = onToggleLang, label = { Text(if (arabic) "EN" else "عربي") })
                AssistChip(onClick = onCycleTheme, label = { Text(themeMode.label(arabic)) })
            }
        }

        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(24.dp),
            color = MaterialTheme.colorScheme.primaryContainer
        ) {
            Column(
                Modifier.padding(22.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                StudioIllustration(R.drawable.studio_envelope, Modifier.size(120.dp))
                Text(
                    t("اسأل. صارح. اتواصل.", "Ask. Tell. Connect."),
                    style = MaterialTheme.typography.headlineMedium,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                    textAlign = TextAlign.Center
                )
                Text(
                    t(
                        "مساحة اجتماعية آمنة للأسئلة، المصارحة الخاصة، الردود الخاصة، والدردشة العشوائية المجهولة المحترمة.",
                        "A safe social space for Q&A, private confessions, private replies, and respectful anonymous random chat."
                    ),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                    textAlign = TextAlign.Center
                )
            }
        }

        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(
                t("أسئلة ومصارحة", "Q&A"),
                t("رد خاص", "Private Reply"),
                t("دردشة مجهولة", "Random Chat")
            ).forEach { label ->
                Surface(
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                ) {
                    Text(
                        label,
                        modifier = Modifier.padding(vertical = 10.dp, horizontal = 6.dp),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }

        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(18.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
        ) {
            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(t("مجتمع آمن ومحترم", "Safe & Respectful Community"), fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleSmall)
                ConsentRow(
                    checked = rulesAccepted,
                    onChange = onToggleRules,
                    label = t(
                        "أوافق على قواعد المجتمع الآمن (احترام الآخرين، ومنع أي محتوى جنسي أو مسيء أو تحرش).",
                        "I agree to the community safety rules (respectful talk, zero tolerance for sexual or abusive content)."
                    )
                )
            }
        }

        Button(
            onClick = onEnter,
            enabled = rulesAccepted,
            colors = brandActionColors(),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth().height(54.dp)
        ) {
            Text(t("ابدأ الآن", "Get Started"), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun StudioTopBar(
    title: String,
    showBack: Boolean,
    unreadCount: Int,
    onBack: () -> Unit,
    onOpenNotifications: () -> Unit,
    t: (String, String) -> String
) {
    Surface(color = MaterialTheme.colorScheme.surface, shadowElevation = 1.dp) {
        Column(Modifier.fillMaxWidth().statusBarsPadding()) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (showBack) {
                    IconButton(onClick = onBack, modifier = Modifier.size(44.dp)) {
                        ConversationGlyph(ConversationIcon.BACK)
                    }
                }
                Column(Modifier.weight(1f)) {
                    Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                }
                Box {
                    FilledTonalIconButton(onClick = onOpenNotifications) {
                        Text("🔔", fontSize = 18.sp)
                    }
                    if (unreadCount > 0) {
                        Box(
                            Modifier
                                .align(Alignment.TopEnd)
                                .size(20.dp)
                                .clip(CircleShape)
                                .background(MaterialTheme.colorScheme.primary),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                if (unreadCount > 9) "9+" else unreadCount.toString(),
                                color = MaterialTheme.colorScheme.onPrimary,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        }
    }
}

@Composable
private fun StudioBottomNav(
    active: AppTab,
    inboxCount: Int,
    onSelect: (AppTab) -> Unit,
    t: (String, String) -> String
) {
    NavigationBar(containerColor = MaterialTheme.colorScheme.surface, tonalElevation = 3.dp) {
        val items = listOf(
            Triple(AppTab.FEED, ConversationIcon.FEED, t("الرئيسية", "Home")),
            Triple(AppTab.DISCOVER, ConversationIcon.SEND, t("اكتشف", "Ask")),
            Triple(AppTab.CHAT, ConversationIcon.LIVE, t("دردشة", "Chat")),
            Triple(AppTab.INBOX, ConversationIcon.INBOX, t("الرسائل", "Inbox")),
            Triple(AppTab.PROFILE, ConversationIcon.PROFILE, t("حسابي", "Profile"))
        )
        items.forEach { (tab, glyph, label) ->
            NavigationBarItem(
                selected = active == tab,
                onClick = { onSelect(tab) },
                icon = {
                    BadgedBox(badge = {
                        if (tab == AppTab.INBOX && inboxCount > 0) {
                            Badge { Text(inboxCount.toString()) }
                        }
                    }) {
                        ConversationGlyph(glyph)
                    }
                },
                label = { Text(label, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            )
        }
    }
}

@Composable
private fun FeedTabScreen(
    posts: List<FeedPost>,
    onAskFriend: () -> Unit,
    onStartChat: () -> Unit,
    onReactHeart: (String) -> Unit,
    onReactSupport: (String) -> Unit,
    onShare: (FeedPost) -> Unit,
    onReport: (FeedPost) -> Unit,
    t: (String, String) -> String
) {
    // Ask.fm-style Daily Question Hero Card
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        color = MaterialTheme.colorScheme.primaryContainer
    ) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(t("سؤال اليوم ✨", "Question of the Day ✨"), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
            Text(
                t("إيه حاجة صغيرة حصلت لك الأسبوع ده وفرقت في يومك؟", "What small moment made your week better?"),
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onPrimaryContainer
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = onAskFriend, colors = brandActionColors(), shape = RoundedCornerShape(12.dp)) {
                    Text(t("اسأل صحابك", "Ask a friend"))
                }
                OutlinedButton(onClick = onStartChat, shape = RoundedCornerShape(12.dp)) {
                    Text(t("دردشة عشوائية", "Random chat"))
                }
            }
        }
    }

    Text(t("آخر الردود", "Latest Answers"), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)

    posts.forEach { p ->
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(18.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    InitialAvatar(p.recipientName)
                    Column(Modifier.weight(1f)) {
                        Text(p.recipientName, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
                        Text("@${p.recipientUsername} · ${t(p.timeAgoAr, p.timeAgoEn)}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                QuestionInset(p.senderLabel, p.question)
                Text(p.answer, style = MaterialTheme.typography.bodyLarge)
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    TextButton(onClick = { onReactHeart(p.id) }) {
                        Text((if (p.heartedByMe) "❤️ " else "🤍 ") + p.hearts)
                    }
                    TextButton(onClick = { onReactSupport(p.id) }) {
                        Text((if (p.supportedByMe) "✦ " else "✧ ") + p.supports)
                    }
                    TextButton(onClick = { onShare(p) }) {
                        Text(t("مشاركة", "Share"))
                    }
                    TextButton(onClick = { onReport(p) }) {
                        Text(t("إبلاغ", "Report"), color = MaterialTheme.colorScheme.error)
                    }
                }
            }
        }
    }
}

@Composable
private fun DiscoverTabScreen(
    people: List<UserProfile>,
    onToggleFollow: (String) -> Unit,
    onCompose: (UserProfile, String) -> Unit,
    t: (String, String) -> String
) {
    var query by remember { mutableStateOf("") }
    OutlinedTextField(
        value = query,
        onValueChange = { query = it },
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        singleLine = true,
        placeholder = { Text(t("ابحث بالاسم أو @username…", "Search by name or @username…")) }
    )
    val filtered = people.filter {
        query.isBlank() || it.displayName.contains(query, ignoreCase = true) || it.username.contains(query, ignoreCase = true)
    }
    filtered.forEach { person ->
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(18.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    InitialAvatar(person.displayName)
                    Column(Modifier.weight(1f)) {
                        Text(person.displayName, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
                        Text("@${person.username} · ${person.followers} ${t("متابع", "followers")}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    FilledTonalButton(onClick = { onToggleFollow(person.username) }, shape = RoundedCornerShape(12.dp)) {
                        Text(if (person.isFollowed) t("متابَع", "Following") else t("متابعة", "Follow"))
                    }
                }
                Text(person.bio, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = { onCompose(person, "question") },
                        colors = brandActionColors(),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f)
                    ) { Text(t("اسألني", "Ask me")) }
                    OutlinedButton(
                        onClick = { onCompose(person, "confession") },
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f)
                    ) { Text(t("صارحني خاص", "Tell privately")) }
                }
            }
        }
    }
}

@Composable
private fun RandomChatTabScreen(
    active: Boolean,
    messages: List<ChatMessage>,
    notice: String?,
    onJoin: () -> Unit,
    onNext: () -> Unit,
    onLeave: () -> Unit,
    onSend: (String) -> Boolean,
    onReport: (String) -> Unit,
    t: (String, String) -> String
) {
    var draft by remember { mutableStateOf("") }
    var reportOpen by remember { mutableStateOf(false) }

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(t("دردشة عشوائية مجهولة وآمنة", "Safe Anonymous Random Chat"), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text(
                t(
                    "اتكلم مع شخص عشوائي من غير ما حد يعرف التاني. أي محتوى جنسي أو مسيء بيتمنع تلقائياً ويتحوّل للمراجعة.",
                    "Chat with someone random with total mutual anonymity. Sexual or abusive content is auto-blocked and flagged."
                ),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            notice?.let { LocalStatus(it, problem = it.contains("منع") || it.contains("blocked")) }

            if (!active) {
                Button(
                    onClick = onJoin,
                    colors = brandActionColors(),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth().height(52.dp)
                ) {
                    Text(t("ابدأ دردشة عشوائية الآن", "Start Random Chat Now"), fontWeight = FontWeight.Bold)
                }
            } else {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Surface(color = MaterialTheme.colorScheme.tertiaryContainer, shape = RoundedCornerShape(999.dp)) {
                        Text(t("متصل · شخص مجهول", "Connected · Anonymous"), Modifier.padding(horizontal = 10.dp, vertical = 4.dp), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onTertiaryContainer)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        TextButton(onClick = onNext) { Text(t("شخص تاني", "Next")) }
                        TextButton(onClick = { reportOpen = !reportOpen }) { Text(t("إبلاغ", "Report"), color = MaterialTheme.colorScheme.error) }
                        TextButton(onClick = onLeave) { Text(t("إنهاء", "Leave")) }
                    }
                }

                if (reportOpen) {
                    Surface(color = MaterialTheme.colorScheme.errorContainer, shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(t("اختار سبب الإبلاغ (هيتم إنهاء المحادثة وحظره نهائياً):", "Report & permanently block:"), fontWeight = FontWeight.Bold)
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Button(onClick = { reportOpen = false; onReport("sexual") }) { Text(t("جنسي", "Sexual")) }
                                Button(onClick = { reportOpen = false; onReport("harassment") }) { Text(t("مضايقة", "Abuse")) }
                                TextButton(onClick = { reportOpen = false }) { Text(t("إلغاء", "Cancel")) }
                            }
                        }
                    }
                }

                // Chat thread
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(MaterialTheme.colorScheme.background)
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    messages.forEach { m ->
                        Box(Modifier.fillMaxWidth(), contentAlignment = if (m.fromMe) Alignment.CenterEnd else Alignment.CenterStart) {
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = if (m.fromMe) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant,
                                contentColor = if (m.fromMe) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface
                            ) {
                                Text(m.text, Modifier.padding(horizontal = 14.dp, vertical = 10.dp), style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                }

                // Icebreakers
                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(
                        t("أحلى حاجة حصلتلك الأسبوع ده؟", "Best thing this week?"),
                        t("ترشحلي كتاب أو فيلم؟", "Book or movie rec?"),
                        t("لو تسافر أي بلد بكرة؟", "Dream travel spot?")
                    ).forEach { chip ->
                        AssistChip(onClick = { draft = chip }, label = { Text(chip) })
                    }
                }

                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = draft,
                        onValueChange = { draft = it },
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        singleLine = true,
                        placeholder = { Text(t("اكتب رسالة محترمة…", "Write a respectful message…")) }
                    )
                    Button(
                        onClick = {
                            if (draft.isNotBlank() && onSend(draft.trim())) draft = ""
                        },
                        colors = brandActionColors(),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.height(52.dp)
                    ) { Text(t("إرسال", "Send")) }
                }
            }
        }
    }
}

@Composable
private fun InboxTabScreen(
    items: List<StudioInboxItem>,
    onToggleFav: (String) -> Unit,
    onOpenItem: (StudioInboxItem) -> Unit,
    onCopyLink: () -> Unit,
    t: (String, String) -> String
) {
    var filter by remember { mutableStateOf("all") }

    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf(
            "all" to t("الكل (${items.size})", "All (${items.size})"),
            "private" to t("خاص (${items.count { it.isPrivate }})", "Private (${items.count { it.isPrivate }})"),
            "public" to t("للنشر (${items.count { !it.isPrivate }})", "Public (${items.count { !it.isPrivate }})"),
            "fav" to t("المفضلة ★ (${items.count { it.favorited }})", "Favorites ★ (${items.count { it.favorited }})")
        ).forEach { (k, lbl) ->
            FilterChip(selected = filter == k, onClick = { filter = k }, label = { Text(lbl) })
        }
    }

    val shown = items.filter {
        when (filter) {
            "private" -> it.isPrivate
            "public" -> !it.isPrivate
            "fav" -> it.favorited
            else -> true
        }
    }

    if (shown.isEmpty()) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(18.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
        ) {
            Column(Modifier.padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(t("مفيش رسائل في القسم ده دلوقتي", "No messages here right now"), fontWeight = FontWeight.Bold)
                Button(onClick = onCopyLink, colors = brandActionColors()) { Text(t("انسخ رابطك وشاركه", "Copy & share your link")) }
            }
        }
    }

    shown.forEach { q ->
        Surface(
            modifier = Modifier.fillMaxWidth().clickable { onOpenItem(q) },
            shape = RoundedCornerShape(18.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Surface(
                            color = if (q.isPrivate) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.tertiaryContainer,
                            shape = RoundedCornerShape(999.dp)
                        ) {
                            Text(
                                if (q.kind == "confession") t("مصارحة خاصة", "Private confession")
                                else if (q.isPrivate) t("سؤال خاص", "Private question")
                                else t("سؤال للنشر", "Publishable"),
                                Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold
                            )
                        }
                        if (q.replies.isNotEmpty()) {
                            Surface(color = MaterialTheme.colorScheme.primaryContainer, shape = RoundedCornerShape(999.dp)) {
                                Text(t("${q.replies.size} رد خاص", "${q.replies.size} private reply"), Modifier.padding(horizontal = 8.dp, vertical = 4.dp), style = MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                    IconButton(onClick = { onToggleFav(q.id) }) {
                        Text(if (q.favorited) "★" else "☆", fontSize = 20.sp, color = MaterialTheme.colorScheme.primary)
                    }
                }
                Text(if (q.anonymous) t("مرسل مجهول", "Anonymous sender") else q.senderName ?: "", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(q.text, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
                Text(
                    if (q.isPrivate) t("اضغط للرد الخاص (مخفي عن الناس)", "Tap to reply privately") else t("اضغط للرد الخاص أو النشر العام", "Tap to reply privately or publish"),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary
                )
            }
        }
    }
}

@Composable
private fun ProfileTabScreen(
    profile: UserProfile,
    openCasesCount: Int,
    onToggleAccept: (Boolean) -> Unit,
    onCopyLink: () -> Unit,
    onShareStory: () -> Unit,
    onOpenCreator: () -> Unit,
    onOpenModeration: () -> Unit,
    onOpenSettings: () -> Unit,
    t: (String, String) -> String
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Column(Modifier.padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            InitialAvatar(profile.displayName)
            Text(profile.displayName, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            Text("@${profile.username}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary)
            Text(profile.bio, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)

            // Private Follower Counts (count only, never exposes follower list!)
            Surface(color = MaterialTheme.colorScheme.surfaceVariant, shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        "${profile.followers} ${t("متابع", "Followers")}  ·  ${profile.following} ${t("بيتابع", "Following")}",
                        fontWeight = FontWeight.Bold,
                        style = MaterialTheme.typography.titleMedium
                    )
                    Text(
                        t("عدد المتابعين ظاهر بس — محدش يقدر يشوف مين متابعك.", "Count only — who follows you stays completely private."),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = onShareStory, colors = brandActionColors(), shape = RoundedCornerShape(14.dp), modifier = Modifier.weight(1f)) {
                    Text(t("شارك على Story", "Share to Story"))
                }
                OutlinedButton(onClick = onCopyLink, shape = RoundedCornerShape(14.dp), modifier = Modifier.weight(1f)) {
                    Text(t("انسخ الرابط", "Copy Link"))
                }
            }
        }
    }

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
    ) {
        Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
            Column(Modifier.weight(1f)) {
                Text(t("استقبال الأسئلة والمصارحات", "Accept incoming messages"), fontWeight = FontWeight.Bold)
                Text(if (profile.acceptQuestions) t("رابطك مفتوح الآن", "Your link is open") else t("رابطك متوقف مؤقتاً", "Your link is paused"), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Switch(checked = profile.acceptQuestions, onCheckedChange = onToggleAccept)
        }
    }

    // Navigation cards
    listOf(
        Triple(t("غرفة البث و OBS (Streamer)", "Creator & OBS Studio"), t("إدارة أسئلة البث المباشر ورابط OBS الشفاف", "Manage live Q&A and transparent OBS overlay"), onOpenCreator),
        Triple(t("لوحة المراجعة والأمان ($openCasesCount)", "Moderation & Safety ($openCasesCount)"), t("مراجعة البلاغات والمحتوى المحظور تلقائياً", "Review reports & auto-blocked unsafe content"), onOpenModeration),
        Triple(t("الإعدادات والخصوصية", "Settings & Privacy"), t("المظهر، اللغة، الكلمات المخفية، وحذف الحساب", "Theme, language, hidden words & account deletion"), onOpenSettings)
    ).forEach { (title, sub, action) ->
        Surface(
            modifier = Modifier.fillMaxWidth().clickable { action() },
            shape = RoundedCornerShape(16.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
        ) {
            Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(title, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
                    Text(sub, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Text("›", fontSize = 22.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun NotificationsScreen(
    items: List<AppNotification>,
    onMarkAllRead: () -> Unit,
    onOpen: (String) -> Unit,
    t: (String, String) -> String
) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Text(t("الإشعارات (بدون كشف هوية)", "Privacy-Safe Notifications"), fontWeight = FontWeight.Bold)
        TextButton(onClick = onMarkAllRead) { Text(t("تحديد الكل كمقروء", "Mark all read")) }
    }
    items.forEach { n ->
        val label = when (n.kind) {
            "message" -> t("وصلتك رسالة جديدة في صندوقك", "New message in your inbox")
            "private_reply" -> t("في رد خاص جديد على رسالتك", "New private reply")
            "follow" -> t("متابع جديد انضم لعدد متابعينك (الهوية مخفية)", "New follower joined your count (identity hidden)")
            "chat_match" -> t("تم توصيلك بشخص جديد في الدردشة العشوائية", "Matched in Random Chat")
            else -> t("حد اتفاعل مع ردك العام", "Someone reacted to your answer")
        }
        Surface(
            modifier = Modifier.fillMaxWidth().clickable { onOpen(n.kind) },
            shape = RoundedCornerShape(14.dp),
            color = if (n.read) MaterialTheme.colorScheme.surface else MaterialTheme.colorScheme.primaryContainer,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
        ) {
            Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(label, Modifier.weight(1f), fontWeight = if (n.read) FontWeight.Normal else FontWeight.Bold)
                Text(if (n.read) t("مقروء", "Read") else t("جديد", "New"), style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}

@Composable
private fun CreatorObsScreen(
    obsLive: Boolean,
    obsTitle: String,
    obsShownQuestion: String?,
    questions: List<StudioInboxItem>,
    onTitleChange: (String) -> Unit,
    onToggleLive: () -> Unit,
    onShowQuestion: (String) -> Unit,
    onPanicHide: () -> Unit,
    onCopyObs: () -> Unit,
    t: (String, String) -> String
) {
    Surface(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(t("غرفة البث و OBS", "Creator & OBS Overlay"), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text(t("المصارحات الخاصة لا تظهر على البث أبداً. اعرض سؤالاً واحداً معتمداً بضغطة واحدة.", "Private confessions never appear on stream. Show one approved question at a time."), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            OutlinedTextField(value = obsTitle, onValueChange = onTitleChange, modifier = Modifier.fillMaxWidth(), label = { Text(t("عنوان الجلسة", "Session title")) })
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = onToggleLive, colors = brandActionColors(), modifier = Modifier.weight(1f)) {
                    Text(if (obsLive) t("إنهاء الجلسة", "End Session") else t("ابدأ جلسة بث", "Start Live Session"))
                }
                OutlinedButton(onClick = onCopyObs, modifier = Modifier.weight(1f)) { Text(t("نسخ رابط OBS", "Copy OBS URL")) }
            }
            if (obsLive) {
                Surface(color = MaterialTheme.colorScheme.primaryContainer, shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(t("المعروض الآن على OBS:", "Currently on OBS overlay:"), style = MaterialTheme.typography.labelMedium)
                        Text(obsShownQuestion ?: t("لا يوجد سؤال معروض حالياً", "No question on screen right now"), fontWeight = FontWeight.Bold)
                        if (obsShownQuestion != null) {
                            OutlinedButton(onClick = onPanicHide) { Text(t("إخفاء فوري (Panic Hide)", "Panic Hide")) }
                        }
                    }
                }
                questions.forEach { q ->
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(q.text, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                        TextButton(onClick = { onShowQuestion(q.text) }) { Text(t("عرض", "Show")) }
                    }
                }
            }
        }
    }
}

@Composable
private fun ModerationDashboardScreen(
    cases: List<ModCase>,
    onResolve: (String, String) -> Unit,
    t: (String, String) -> String
) {
    Text(t("الحالات المحوّلة تلقائياً والبلاغات", "Auto-Flagged Safety Cases & Reports"), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
    cases.forEach { mc ->
        Surface(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)) {
            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("${mc.source} · ${mc.reason}", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.error)
                    Text(mc.priority.uppercase(), style = MaterialTheme.typography.labelSmall)
                }
                Text(mc.preview, style = MaterialTheme.typography.bodyMedium)
                if (mc.status == "open") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { onResolve(mc.id, "suspended") }, colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error)) {
                            Text(t("حظر الحساب", "Suspend"))
                        }
                        OutlinedButton(onClick = { onResolve(mc.id, "hidden") }) { Text(t("إخفاء وحذف", "Hide")) }
                    }
                } else {
                    Text(t("تم الإجراء: ${mc.status}", "Resolved: ${mc.status}"), color = MaterialTheme.colorScheme.tertiary, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

@Composable
private fun SettingsScreen(
    arabic: Boolean,
    themeMode: BrandThemeMode,
    profile: UserProfile,
    hiddenWords: List<String>,
    onToggleLang: () -> Unit,
    onCycleTheme: () -> Unit,
    onToggleAnon: (Boolean) -> Unit,
    onAddHiddenWord: (String) -> Unit,
    onRemoveHiddenWord: (String) -> Unit,
    onSignOut: () -> Unit,
    t: (String, String) -> String
) {
    var wordDraft by remember { mutableStateOf("") }
    Surface(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            BrandPreferences(themeMode, arabic, onCycleTheme, onToggleLang)
            HorizontalDivider()
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                Text(t("السماح بالرسائل المجهولة", "Allow anonymous messages"), Modifier.weight(1f))
                Switch(checked = profile.allowAnonymous, onCheckedChange = onToggleAnon)
            }
            HorizontalDivider()
            Text(t("الكلمات المخفية (فلتر شخصي)", "Hidden Words Filter"), fontWeight = FontWeight.Bold)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = wordDraft, onValueChange = { wordDraft = it }, modifier = Modifier.weight(1f), singleLine = true, placeholder = { Text(t("أضف كلمة…", "Add word…")) })
                Button(onClick = { onAddHiddenWord(wordDraft); wordDraft = "" }) { Text(t("إضافة", "Add")) }
            }
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                hiddenWords.forEach { w ->
                    InputChip(selected = false, onClick = { onRemoveHiddenWord(w) }, label = { Text("$w ×") })
                }
            }
            HorizontalDivider()
            OutlinedButton(onClick = onSignOut, modifier = Modifier.fillMaxWidth()) { Text(t("تسجيل الخروج", "Sign out")) }
        }
    }
}

@Composable
private fun ComposeDialog(
    person: UserProfile,
    initialKind: String,
    onDismiss: () -> Unit,
    onSubmit: (String, String, Boolean) -> Boolean,
    t: (String, String) -> String
) {
    var kind by remember { mutableStateOf(initialKind) }
    var anonymous by remember { mutableStateOf(true) }
    var text by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(t("ابعت لـ ${person.displayName}", "Send to ${person.displayName}"), fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    FilterChip(selected = kind == "question", onClick = { kind = "question" }, label = { Text(t("سؤال", "Question")) })
                    FilterChip(selected = kind == "confession", onClick = { kind = "confession" }, label = { Text(t("مصارحة خاصة", "Private note")) })
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    FilterChip(selected = anonymous, onClick = { anonymous = true }, label = { Text(t("مجهول", "Anonymous")) })
                    FilterChip(selected = !anonymous, onClick = { anonymous = false }, label = { Text(t("باسمي", "With name")) })
                }
                OutlinedTextField(
                    value = text,
                    onValueChange = { if (it.length <= 500) text = it },
                    modifier = Modifier.fillMaxWidth(),
                    minLines = 3,
                    placeholder = { Text(t("اكتب رسالتك باحترام…", "Write respectfully…")) }
                )
                Text(
                    t("ممنوع أي محتوى جنسي أو مسيء — الفلتر التلقائي شغال لحماية الجميع.", "Sexual or abusive content is automatically blocked."),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { if (text.isNotBlank()) onSubmit(text.trim(), kind, anonymous) },
                enabled = text.isNotBlank(),
                colors = brandActionColors()
            ) { Text(t("إرسال", "Send")) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(t("إلغاء", "Cancel")) } }
    )
}

@Composable
private fun InboxDetailDialog(
    item: StudioInboxItem,
    onDismiss: () -> Unit,
    onSendPrivateReply: (String) -> Boolean,
    onPublishAnswer: (String) -> Unit,
    onReport: () -> Unit,
    onDelete: () -> Unit,
    t: (String, String) -> String
) {
    var replyDraft by remember { mutableStateOf("") }
    var publicDraft by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (item.isPrivate) t("رسالة خاصة · رد خاص", "Private Message") else t("سؤال · رد خاص أو نشر عام", "Question"), fontWeight = FontWeight.Bold) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                QuestionInset(if (item.anonymous) t("مرسل مجهول", "Anonymous") else item.senderName ?: "", item.text)

                Text(t("الرد الخاص (يفضل بينكم ومش بيتنشر)", "Private Reply (stays private)"), fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelLarge)
                item.replies.forEach { r ->
                    Surface(color = MaterialTheme.colorScheme.primaryContainer, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                        Text(r.text, Modifier.padding(10.dp), style = MaterialTheme.typography.bodyMedium)
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(value = replyDraft, onValueChange = { replyDraft = it }, modifier = Modifier.weight(1f), singleLine = true, placeholder = { Text(t("اكتب رد خاص…", "Private reply…")) })
                    Button(onClick = { if (replyDraft.isNotBlank() && onSendPrivateReply(replyDraft.trim())) replyDraft = "" }) { Text(t("رد", "Send")) }
                }

                if (!item.isPrivate) {
                    HorizontalDivider()
                    Text(t("أو انشر رد عام على بروفايلك:", "Or publish public answer:"), fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelLarge)
                    OutlinedTextField(value = publicDraft, onValueChange = { publicDraft = it }, modifier = Modifier.fillMaxWidth(), placeholder = { Text(t("اكتب الرد العام…", "Public answer…")) })
                    Button(onClick = { if (publicDraft.isNotBlank()) onPublishAnswer(publicDraft.trim()) }, enabled = publicDraft.isNotBlank(), colors = brandActionColors(), modifier = Modifier.fillMaxWidth()) {
                        Text(t("نشر الرد العام", "Publish Answer"))
                    }
                }

                HorizontalDivider()
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    TextButton(onClick = onReport) { Text(t("إبلاغ وحظر", "Report & Block"), color = MaterialTheme.colorScheme.error) }
                    TextButton(onClick = onDelete) { Text(t("حذف", "Delete"), color = MaterialTheme.colorScheme.error) }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text(t("إغلاق", "Close")) } }
    )
}
