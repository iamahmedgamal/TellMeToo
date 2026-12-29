package lab.qnasocial.nativeapp

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID

private enum class MainTab { FEED, EXPLORE, INBOX, PROFILE }

private sealed class AppRoute {
    data object Main : AppRoute()
    data class PublicProfile(val username: String) : AppRoute()
    data class MessageDetail(val messageId: String) : AppRoute()
    data object RandomChat : AppRoute()
    data object Notifications : AppRoute()
    data object EditProfile : AppRoute()
    data object Settings : AppRoute()
    data object CreatorStudio : AppRoute()
}

@Composable
internal fun TellMeTooStudioApp() {
    val context = LocalContext.current
    val store = remember(context) { TellMeTooStore(context.applicationContext) }
    var state by remember { mutableStateOf(store.load()) }
    var currentTab by remember { mutableStateOf(MainTab.FEED) }
    var route by remember { mutableStateOf<AppRoute>(AppRoute.Main) }
    var bannerText by remember { mutableStateOf<String?>(null) }
    var bannerError by remember { mutableStateOf(false) }

    val updateState: (AppState) -> Unit = { next ->
        state = next
        store.save(next)
    }

    val showBanner: (String, Boolean) -> Unit = { msg, err ->
        bannerText = msg
        bannerError = err
    }

    // Auto-clear transient status banner
    LaunchedEffect(bannerText) {
        if (bannerText != null) {
            kotlinx.coroutines.delay(4000L)
            bannerText = null
        }
    }

    BackHandler(enabled = route !is AppRoute.Main) {
        route = AppRoute.Main
    }

    val ar = state.arabic
    val t: (String, String) -> String = { a, b -> if (ar) a else b }

    CompositionLocalProvider(
        LocalLayoutDirection provides if (ar) LayoutDirection.Rtl else LayoutDirection.Ltr
    ) {
        BrandTheme(state.themeMode) {
            Surface(
                modifier = Modifier.fillMaxSize(),
                color = MaterialTheme.colorScheme.background
            ) {
                Box(Modifier.fillMaxSize()) {
                    if (!state.onboarded) {
                        OnboardingFlow(
                            ar = ar,
                            onToggleLang = { updateState(state.copy(arabic = !state.arabic)) },
                            onComplete = { displayName, username, bio ->
                                val welcomeMsgs = defaultWelcomeInbox(username)
                                val welcomeNotif = NotificationRecord(
                                    id = "notif-welcome",
                                    kind = "safety",
                                    titleAr = "أهلاً بك في TellMeToo",
                                    titleEn = "Welcome to TellMeToo",
                                    bodyAr = "صفحتك جاهزة الآن! شارك رابطك في الستوري لتبدأ استقبال الأسئلة والمصارحات بأمان.",
                                    bodyEn = "Your page is ready! Share your link to your Story to start receiving questions safely.",
                                    createdAt = System.currentTimeMillis(),
                                    isRead = false
                                )
                                updateState(
                                    state.copy(
                                        onboarded = true,
                                        profile = state.profile.copy(
                                            displayName = displayName,
                                            username = username,
                                            bio = bio
                                        ),
                                        messages = if (state.messages.isEmpty()) welcomeMsgs else state.messages,
                                        notifications = if (state.notifications.isEmpty()) listOf(welcomeNotif) else state.notifications
                                    )
                                )
                            }
                        )
                    } else {
                        when (val r = route) {
                            is AppRoute.Main -> {
                                MainShell(
                                    state = state,
                                    currentTab = currentTab,
                                    onSelectTab = { currentTab = it },
                                    onOpenNotifications = { route = AppRoute.Notifications },
                                    onOpenSettings = { route = AppRoute.Settings },
                                    onOpenEditProfile = { route = AppRoute.EditProfile },
                                    onOpenRandomChat = { route = AppRoute.RandomChat },
                                    onOpenCreatorStudio = { route = AppRoute.CreatorStudio },
                                    onOpenPublicProfile = { username -> route = AppRoute.PublicProfile(username) },
                                    onOpenMessage = { messageId ->
                                        val updatedMsgs = state.messages.map {
                                            if (it.id == messageId) it.copy(isRead = true) else it
                                        }
                                        updateState(state.copy(messages = updatedMsgs))
                                        route = AppRoute.MessageDetail(messageId)
                                    },
                                    onUpdateState = updateState,
                                    onBanner = showBanner
                                )
                            }

                            is AppRoute.PublicProfile -> {
                                val target = state.directory.firstOrNull { it.username.equals(r.username, ignoreCase = true) }
                                if (target == null) {
                                    route = AppRoute.Main
                                } else {
                                    val answers = state.publishedAnswers.filter {
                                        it.authorUsername.equals(target.username, ignoreCase = true)
                                    }
                                    PublicProfileScreen(
                                        profile = target,
                                        answers = answers,
                                        myProfile = state.profile,
                                        ar = ar,
                                        onBack = { route = AppRoute.Main },
                                        onToggleFollow = {
                                            val updated = state.directory.map { p ->
                                                if (p.username == target.username) {
                                                    val nowFollowing = !p.isFollowing
                                                    p.copy(
                                                        isFollowing = nowFollowing,
                                                        followerCount = (p.followerCount + if (nowFollowing) 1 else -1).coerceAtLeast(0)
                                                    )
                                                } else p
                                            }
                                            updateState(state.copy(directory = updated))
                                        },
                                        onReact = { answerId, kind ->
                                            updateState(state.copy(publishedAnswers = toggleAnswerReaction(state.publishedAnswers, answerId, kind)))
                                        },
                                        onSendQuestion = { text, isPrivate, anon ->
                                            val sentMsg = InboxMessage(
                                                id = "sent-${UUID.randomUUID()}",
                                                senderName = if (anon) null else state.profile.displayName,
                                                recipientUsername = target.username,
                                                direction = "sent",
                                                isPrivateConfession = isPrivate,
                                                text = text,
                                                createdAt = System.currentTimeMillis(),
                                                isRead = true
                                            )
                                            updateState(state.copy(messages = listOf(sentMsg) + state.messages))
                                            showBanner(
                                                if (isPrivate) t("تم إرسال مصارحتك الخاصة بأمان.", "Private confession sent safely.")
                                                else t("تم إرسال سؤالك إلى ${target.displayName}.", "Question sent to ${target.displayName}."),
                                                false
                                            )
                                        },
                                        onBanner = showBanner
                                    )
                                }
                            }

                            is AppRoute.MessageDetail -> {
                                val msg = state.messages.firstOrNull { it.id == r.messageId }
                                if (msg == null) {
                                    route = AppRoute.Main
                                } else {
                                    MessageDetailScreen(
                                        message = msg,
                                        ar = ar,
                                        onBack = { route = AppRoute.Main },
                                        onToggleFavorite = {
                                            val updated = state.messages.map {
                                                if (it.id == msg.id) it.copy(isFavorite = !it.isFavorite) else it
                                            }
                                            updateState(state.copy(messages = updated))
                                        },
                                        onSendPrivateReply = { replyText ->
                                            val newReply = PrivateReplyItem(
                                                id = "rep-${UUID.randomUUID()}",
                                                fromOwner = true,
                                                text = replyText,
                                                createdAt = System.currentTimeMillis()
                                            )
                                            val updated = state.messages.map {
                                                if (it.id == msg.id) it.copy(privateReplies = it.privateReplies + newReply) else it
                                            }
                                            updateState(state.copy(messages = updated))
                                            showBanner(t("تم إرسال الرد الخاص 1:1.", "Private 1:1 reply sent."), false)
                                        },
                                        onPublishPublicAnswer = { answerText ->
                                            val updatedMsgs = state.messages.map {
                                                if (it.id == msg.id) it.copy(publicAnswer = answerText) else it
                                            }
                                            val newPub = PublishedAnswerItem(
                                                id = "pub-${msg.id}",
                                                authorUsername = state.profile.username,
                                                authorDisplayName = state.profile.displayName,
                                                senderName = msg.senderName,
                                                question = msg.text,
                                                answer = answerText,
                                                createdAt = System.currentTimeMillis()
                                            )
                                            val filteredPubs = state.publishedAnswers.filterNot { it.id == newPub.id }
                                            updateState(
                                                state.copy(
                                                    messages = updatedMsgs,
                                                    publishedAnswers = listOf(newPub) + filteredPubs
                                                )
                                            )
                                            showBanner(t("تم نشر إجابتك على ملفك الشخصي.", "Answer published to your profile."), false)
                                        },
                                        onReport = {
                                            val updated = state.messages.map {
                                                if (it.id == msg.id) it.copy(isReported = true, isBlocked = true) else it
                                            }
                                            updateState(state.copy(messages = updated))
                                            route = AppRoute.Main
                                            showBanner(t("تم الإبلاغ وإخفاء الرسالة فوراً.", "Reported and hidden immediately."), false)
                                        },
                                        onBlock = {
                                            val updated = state.messages.map {
                                                if (it.id == msg.id) it.copy(isBlocked = true) else it
                                            }
                                            updateState(state.copy(messages = updated))
                                            route = AppRoute.Main
                                            showBanner(t("تم حظر المرسل وإخفاء رسائله.", "Sender blocked and messages hidden."), false)
                                        },
                                        onDelete = {
                                            updateState(state.copy(messages = state.messages.filterNot { it.id == msg.id }))
                                            route = AppRoute.Main
                                            showBanner(t("تم حذف الرسالة.", "Message deleted."), false)
                                        },
                                        onBanner = showBanner
                                    )
                                }
                            }

                            is AppRoute.RandomChat -> {
                                RandomChatScreen(
                                    server = state.server,
                                    ar = ar,
                                    onBack = { route = AppRoute.Main },
                                    onOpenServerSettings = { route = AppRoute.Settings },
                                    onBanner = showBanner
                                )
                            }

                            is AppRoute.Notifications -> {
                                NotificationsScreen(
                                    notifications = state.notifications,
                                    ar = ar,
                                    onBack = { route = AppRoute.Main },
                                    onMarkAllRead = {
                                        updateState(state.copy(notifications = state.notifications.map { it.copy(isRead = true) }))
                                    },
                                    onOpenNotification = { n ->
                                        updateState(
                                            state.copy(
                                                notifications = state.notifications.map {
                                                    if (it.id == n.id) it.copy(isRead = true) else it
                                                }
                                            )
                                        )
                                        if (n.targetMessageId != null) {
                                            route = AppRoute.MessageDetail(n.targetMessageId)
                                        } else {
                                            currentTab = MainTab.INBOX
                                            route = AppRoute.Main
                                        }
                                    }
                                )
                            }

                            is AppRoute.EditProfile -> {
                                EditProfileScreen(
                                    profile = state.profile,
                                    ar = ar,
                                    onBack = { route = AppRoute.Main },
                                    onSave = { name, handle, bio ->
                                        updateState(
                                            state.copy(
                                                profile = state.profile.copy(
                                                    displayName = name,
                                                    username = handle,
                                                    bio = bio
                                                )
                                            )
                                        )
                                        showBanner(t("تم حفظ بيانات ملفك الشخصي.", "Profile updated."), false)
                                    },
                                    onBanner = showBanner
                                )
                            }

                            is AppRoute.Settings -> {
                                SettingsScreen(
                                    state = state,
                                    onBack = { route = AppRoute.Main },
                                    onUpdateState = updateState,
                                    onOpenCreatorStudio = { route = AppRoute.CreatorStudio },
                                    onResetLocalData = {
                                        store.clear()
                                        state = AppState(arabic = ar)
                                        route = AppRoute.Main
                                        currentTab = MainTab.FEED
                                    },
                                    onBanner = showBanner
                                )
                            }

                            is AppRoute.CreatorStudio -> {
                                CreatorStudioScreen(
                                    state = state,
                                    onBack = { route = AppRoute.Main },
                                    onCreateSession = { title ->
                                        val slug = "live-${UUID.randomUUID().toString().take(6)}"
                                        val session = LiveObsSession(
                                            id = UUID.randomUUID().toString(),
                                            title = title,
                                            slug = slug,
                                            isOpen = true
                                        )
                                        updateState(state.copy(liveSessions = listOf(session) + state.liveSessions))
                                        showBanner(t("تم إنشاء جلسة البث وتوليد رابط OBS.", "Live session created."), false)
                                    },
                                    onCloseSession = { sid ->
                                        updateState(
                                            state.copy(
                                                liveSessions = state.liveSessions.map {
                                                    if (it.id == sid) it.copy(isOpen = false, selectedQuestionId = null) else it
                                                }
                                            )
                                        )
                                    },
                                    onSelectQuestion = { sid, qid ->
                                        updateState(
                                            state.copy(
                                                liveSessions = state.liveSessions.map {
                                                    if (it.id == sid) it.copy(selectedQuestionId = qid) else it
                                                }
                                            )
                                        )
                                    },
                                    onBanner = showBanner
                                )
                            }
                        }
                    }

                    // Floating Toast-style Banner
                    bannerText?.let { msg ->
                        Box(
                            Modifier
                                .align(Alignment.TopCenter)
                                .statusBarsPadding()
                                .padding(horizontal = 16.dp, vertical = 12.dp)
                        ) {
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = if (bannerError) MaterialTheme.colorScheme.errorContainer else MaterialTheme.colorScheme.inverseSurface,
                                shadowElevation = 4.dp
                            ) {
                                Text(
                                    msg,
                                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = if (bannerError) MaterialTheme.colorScheme.onErrorContainer else MaterialTheme.colorScheme.inverseOnSurface
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun OnboardingFlow(
    ar: Boolean,
    onToggleLang: () -> Unit,
    onComplete: (displayName: String, username: String, bio: String) -> Unit
) {
    val t: (String, String) -> String = { a, b -> if (ar) a else b }
    var step by remember { mutableIntStateOf(0) }
    var displayName by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var bio by remember { mutableStateOf("") }
    var agreed by remember { mutableStateOf(false) }

    val cleanHandle = username.trim().removePrefix("@").lowercase()
    val handleValid = cleanHandle.matches(Regex("[a-z0-9_]{3,24}"))

    Column(
        Modifier
            .fillMaxSize()
            .safeDrawingPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 22.dp, vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp)
    ) {
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            BrandLockup("", compact = true)
            OutlinedButton(onClick = onToggleLang, shape = RoundedCornerShape(10.dp)) {
                Text(if (ar) "English" else "العربية")
            }
        }

        if (step == 0) {
            Spacer(Modifier.height(8.dp))
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                StudioIllustration(R.drawable.studio_envelope, Modifier.size(136.dp))
            }
            Text(
                t("اسأل. صارح. تواصل باحترام.", "Ask. Confide. Connect Respectfully."),
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth()
            )
            Text(
                t(
                    "مساحة آمنة للأسئلة العامة والمصارحات الخاصة والدردشة المجهولة — بدون أي إزعاج أو كشف لخصوصيتك.",
                    "A safe space for public Q&A, private 1:1 confessions, and anonymous chat — with your privacy always protected."
                ),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth()
            )

            ConversationSurface {
                FeatureRow(
                    AppIcon.GLOBE,
                    t("أسئلة عامة وإجابات للمتابعين", "Public Q&A & Story Sharing"),
                    t("شارك رابط صفحتك وانشر إجاباتك المختارة فقط.", "Share your link and publish only the answers you choose.")
                )
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                FeatureRow(
                    AppIcon.LOCK,
                    t("مصارحات وردود خاصة 1:1", "Private 1:1 Replies"),
                    t("الرسائل الخاصة تبقى خاصة تماماً ولا تُنشر أبداً.", "Private messages stay private and never appear publicly.")
                )
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                FeatureRow(
                    AppIcon.SHIELD,
                    t("مجتمع آمن ومحترم 100%", "Safe & Respectful Community"),
                    t("فلتر أمان تلقائي ضد أي محتوى غير لائق أو مسيء.", "Automated safety filtering against abusive or inappropriate content.")
                )
            }

            Button(
                onClick = { step = 1 },
                colors = brandActionColors(),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp)
            ) {
                Text(t("إنشاء صفحتي", "Create my page"), style = MaterialTheme.typography.titleMedium)
            }
        } else {
            Text(
                t("جهّز صفحتك الشخصية", "Set up your profile"),
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold
            )
            Text(
                t("اختر اسمك واسم المستخدم الذي ستشاركه مع أصدقائك.", "Choose your display name and @username to share."),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            OutlinedTextField(
                value = displayName,
                onValueChange = { if (it.length <= 50) displayName = it },
                label = { Text(t("اسم العرض", "Display name")) },
                placeholder = { Text(t("مثال: أحمد جمال", "e.g. Ahmed Gamal")) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedTextField(
                value = username,
                onValueChange = { if (it.length <= 25) username = it.replace(" ", "") },
                label = { Text(t("اسم المستخدم (@username)", "Username (@handle)")) },
                placeholder = { Text("ahmed_gamal") },
                supportingText = {
                    Text(
                        if (username.isBlank() || handleValid) "tellmetoo.app/@${cleanHandle.ifBlank { "username" }}"
                        else t("حروف إنجليزية صغيرة وأرقام و _ فقط (3 إلى 24)", "3-24 lowercase letters, digits, or _")
                    )
                },
                isError = username.isNotBlank() && !handleValid,
                singleLine = true,
                textStyle = MaterialTheme.typography.bodyLarge.copy(textDirection = TextDirection.Ltr),
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedTextField(
                value = bio,
                onValueChange = { if (it.length <= 160) bio = it },
                label = { Text(t("نبذة مختصرة (اختياري)", "Short bio (optional)")) },
                minLines = 2,
                maxLines = 3,
                modifier = Modifier.fillMaxWidth()
            )

            ConversationSurface {
                ConsentRow(
                    checked = agreed,
                    onChange = { agreed = it },
                    label = t(
                        "أتعهد بالالتزام بقواعد المجتمع الآمن والاحترام المتبادل ومنع أي محتوى غير لائق أو مسيء.",
                        "I agree to follow TellMeToo's safe and respectful community guidelines."
                    )
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(
                    onClick = { step = 0 },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.heightIn(min = 50.dp)
                ) {
                    Text(t("رجوع", "Back"))
                }
                Button(
                    onClick = {
                        onComplete(displayName.trim(), cleanHandle, bio.trim())
                    },
                    enabled = displayName.trim().length >= 2 && handleValid && agreed,
                    colors = brandActionColors(),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.weight(1f).heightIn(min = 50.dp)
                ) {
                    Text(t("ابدأ الآن", "Get started"))
                }
            }
        }
    }
}

@Composable
private fun FeatureRow(icon: AppIcon, title: String, subtitle: String) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Surface(
            shape = CircleShape,
            color = MaterialTheme.colorScheme.primaryContainer,
            modifier = Modifier.size(40.dp)
        ) {
            Box(contentAlignment = Alignment.Center) {
                AppGlyph(icon, size = 20.dp, tint = MaterialTheme.colorScheme.primary)
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun MainShell(
    state: AppState,
    currentTab: MainTab,
    onSelectTab: (MainTab) -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenEditProfile: () -> Unit,
    onOpenRandomChat: () -> Unit,
    onOpenCreatorStudio: () -> Unit,
    onOpenPublicProfile: (String) -> Unit,
    onOpenMessage: (String) -> Unit,
    onUpdateState: (AppState) -> Unit,
    onBanner: (String, Boolean) -> Unit
) {
    val ar = state.arabic
    val t: (String, String) -> String = { a, b -> if (ar) a else b }
    val unreadNotifs = state.notifications.count { !it.isRead }
    val unreadInbox = state.messages.count { it.direction == "incoming" && !it.isRead && !it.isBlocked }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            Surface(color = MaterialTheme.colorScheme.surface, shadowElevation = 1.dp) {
                Column {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .statusBarsPadding()
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        if (currentTab == MainTab.FEED) {
                            BrandLockup("", compact = true)
                        } else {
                            Text(
                                when (currentTab) {
                                    MainTab.EXPLORE -> t("استكشف", "Explore")
                                    MainTab.INBOX -> t("الرسائل", "Inbox")
                                    MainTab.PROFILE -> t("حسابي", "Profile")
                                    else -> "TellMeToo"
                                },
                                style = MaterialTheme.typography.headlineSmall,
                                fontWeight = FontWeight.Bold
                            )
                        }

                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            if (currentTab == MainTab.PROFILE) {
                                IconButton(onClick = onOpenSettings) {
                                    AppGlyph(AppIcon.SETTINGS, size = 22.dp)
                                }
                            } else {
                                IconButton(onClick = onOpenNotifications) {
                                    Box {
                                        AppGlyph(AppIcon.BELL, size = 22.dp)
                                        if (unreadNotifs > 0) {
                                            Box(
                                                Modifier
                                                    .size(9.dp)
                                                    .align(Alignment.TopEnd)
                                                    .clip(CircleShape)
                                                    .background(MaterialTheme.colorScheme.error)
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                }
            }
        },
        bottomBar = {
            Surface(color = MaterialTheme.colorScheme.surface, shadowElevation = 4.dp) {
                Column {
                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .navigationBarsPadding()
                            .padding(horizontal = 8.dp, vertical = 6.dp),
                        horizontalArrangement = Arrangement.SpaceAround,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        BottomNavItem(
                            icon = AppIcon.HOME,
                            label = t("الرئيسية", "Feed"),
                            selected = currentTab == MainTab.FEED,
                            badge = 0,
                            onClick = { onSelectTab(MainTab.FEED) },
                            modifier = Modifier.weight(1f)
                        )
                        BottomNavItem(
                            icon = AppIcon.EXPLORE,
                            label = t("استكشف", "Explore"),
                            selected = currentTab == MainTab.EXPLORE,
                            badge = 0,
                            onClick = { onSelectTab(MainTab.EXPLORE) },
                            modifier = Modifier.weight(1f)
                        )
                        BottomNavItem(
                            icon = AppIcon.INBOX,
                            label = t("الرسائل", "Inbox"),
                            selected = currentTab == MainTab.INBOX,
                            badge = unreadInbox,
                            onClick = { onSelectTab(MainTab.INBOX) },
                            modifier = Modifier.weight(1f)
                        )
                        BottomNavItem(
                            icon = AppIcon.PROFILE,
                            label = t("حسابي", "Profile"),
                            selected = currentTab == MainTab.PROFILE,
                            badge = 0,
                            onClick = { onSelectTab(MainTab.PROFILE) },
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }
        }
    ) { insets ->
        Box(Modifier.fillMaxSize().padding(insets)) {
            when (currentTab) {
                MainTab.FEED -> FeedTab(
                    state = state,
                    onOpenProfile = onOpenPublicProfile,
                    onGoExplore = { onSelectTab(MainTab.EXPLORE) },
                    onUpdateState = onUpdateState,
                    onBanner = onBanner
                )
                MainTab.EXPLORE -> ExploreTab(
                    state = state,
                    onOpenProfile = onOpenPublicProfile,
                    onOpenRandomChat = onOpenRandomChat,
                    onUpdateState = onUpdateState,
                    onBanner = onBanner
                )
                MainTab.INBOX -> InboxTab(
                    state = state,
                    onOpenMessage = onOpenMessage,
                    onUpdateState = onUpdateState
                )
                MainTab.PROFILE -> ProfileTab(
                    state = state,
                    onOpenEditProfile = onOpenEditProfile,
                    onOpenSettings = onOpenSettings,
                    onOpenCreatorStudio = onOpenCreatorStudio,
                    onUpdateState = onUpdateState,
                    onBanner = onBanner
                )
            }
        }
    }
}

@Composable
private fun BottomNavItem(
    icon: AppIcon,
    label: String,
    selected: Boolean,
    badge: Int,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val activeColor = MaterialTheme.colorScheme.primary
    val inactiveColor = MaterialTheme.colorScheme.onSurfaceVariant
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(3.dp)
    ) {
        Box {
            AppGlyph(icon, size = 22.dp, tint = if (selected) activeColor else inactiveColor)
            if (badge > 0) {
                Surface(
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.align(Alignment.TopEnd).offset(x = 6.dp, y = (-4).dp)
                ) {
                    Text(
                        if (badge > 9) "9+" else "$badge",
                        color = Color.White,
                        style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 1.dp)
                    )
                }
            }
        }
        Text(
            label,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            color = if (selected) activeColor else inactiveColor,
            maxLines = 1
        )
    }
}

@Composable
private fun FeedTab(
    state: AppState,
    onOpenProfile: (String) -> Unit,
    onGoExplore: () -> Unit,
    onUpdateState: (AppState) -> Unit,
    onBanner: (String, Boolean) -> Unit
) {
    val ar = state.arabic
    val t: (String, String) -> String = { a, b -> if (ar) a else b }
    val context = LocalContext.current
    val followedHandles = remember(state.directory, state.profile.username) {
        state.directory.filter { it.isFollowing }.map { it.username.lowercase() }.toSet() +
            state.profile.username.lowercase()
    }
    val feedItems = remember(state.publishedAnswers, followedHandles) {
        state.publishedAnswers.filter { it.authorUsername.lowercase() in followedHandles }
    }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // Compact Daily Prompt Card
        if (!state.dailyPromptDismissed) {
            val dailyPrompt = t(
                "سؤال اليوم: إيه أكتر نصيحة سمعتها وفضلت فاكرها لحد النهاردة؟",
                "Daily Prompt: What's one piece of advice you still carry with you?"
            )
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.25f))
            ) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            t("سؤال اليوم", "Daily Prompt"),
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.weight(1f)
                        )
                        IconButton(
                            onClick = { onUpdateState(state.copy(dailyPromptDismissed = true)) },
                            modifier = Modifier.size(28.dp)
                        ) {
                            AppGlyph(AppIcon.CLOSE, size = 16.dp, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    Text(dailyPrompt, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = {
                                shareText(
                                    context,
                                    "$dailyPrompt\n\n${t("جاوبني على TellMeToo:", "Answer me on TellMeToo:")} https://tellmetoo.app/@${state.profile.username}",
                                    t("مشاركة سؤال اليوم", "Share daily prompt")
                                )
                            },
                            colors = brandActionColors(),
                            shape = RoundedCornerShape(10.dp),
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp)
                        ) {
                            AppGlyph(AppIcon.SHARE, size = 16.dp)
                            Spacer(Modifier.width(6.dp))
                            Text(t("شارك في الستوري", "Share to Story"))
                        }
                    }
                }
            }
        }

        if (feedItems.isEmpty()) {
            EmptyConversation(
                ConversationIcon.FEED,
                t("الخلاصة هادئة الآن", "Your feed is quiet"),
                t("تابع أشخاصاً من صفحة استكشف لتظهر إجاباتهم العامة هنا.", "Follow people in Explore to see their public answers here.")
            )
            Button(
                onClick = onGoExplore,
                colors = brandActionColors(),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
            ) {
                Text(t("استكشف الحسابات", "Explore people"))
            }
        } else {
            feedItems.forEach { item ->
                PublishedAnswerCard(
                    item = item,
                    ar = ar,
                    onAuthorClick = {
                        if (!item.authorUsername.equals(state.profile.username, ignoreCase = true)) {
                            onOpenProfile(item.authorUsername)
                        }
                    },
                    onReact = { kind ->
                        onUpdateState(state.copy(publishedAnswers = toggleAnswerReaction(state.publishedAnswers, item.id, kind)))
                    },
                    onShare = {
                        shareText(
                            context,
                            "❓ ${item.question}\n💬 ${item.answer}\n— ${item.authorDisplayName} (TellMeToo)",
                            t("مشاركة الإجابة", "Share answer")
                        )
                    },
                    onReport = {
                        onBanner(t("تم إرسال البلاغ لفريق المراجعة.", "Report submitted to moderation."), false)
                    }
                )
            }
        }
        Spacer(Modifier.height(12.dp))
    }
}

@Composable
private fun ExploreTab(
    state: AppState,
    onOpenProfile: (String) -> Unit,
    onOpenRandomChat: () -> Unit,
    onUpdateState: (AppState) -> Unit,
    onBanner: (String, Boolean) -> Unit
) {
    val ar = state.arabic
    val t: (String, String) -> String = { a, b -> if (ar) a else b }
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var searchingServer by remember { mutableStateOf(false) }

    val filtered = remember(state.directory, query) {
        val q = query.trim().removePrefix("@").lowercase()
        if (q.isEmpty()) state.directory
        else state.directory.filter {
            it.username.lowercase().contains(q) || it.displayName.lowercase().contains(q) || it.bio.lowercase().contains(q)
        }
    }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // Real Search Bar
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            placeholder = { Text(t("ابحث باسم المستخدم (@username) أو الاسم...", "Search @username or name...")) },
            leadingIcon = { AppGlyph(AppIcon.SEARCH, size = 20.dp, tint = MaterialTheme.colorScheme.onSurfaceVariant) },
            trailingIcon = {
                if (query.isNotBlank()) {
                    IconButton(onClick = { query = "" }) {
                        AppGlyph(AppIcon.CLOSE, size = 18.dp)
                    }
                }
            },
            singleLine = true,
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.fillMaxWidth()
        )

        // Live server lookup button when user types a handle not in local list and server is configured
        val cleanQ = query.trim().removePrefix("@").lowercase()
        if (state.server.isConfigured && cleanQ.matches(Regex("[a-z0-9_]{3,24}")) && filtered.none { it.username.equals(cleanQ, true) }) {
            OutlinedButton(
                onClick = {
                    searchingServer = true
                    scope.launch {
                        val res = withContext(Dispatchers.IO) { TellMeTooHttpClient.fetchProfile(state.server, cleanQ) }
                        searchingServer = false
                        if (res.ok && res.body != null) {
                            val p = res.body.optJSONObject("profile")
                            if (p != null) {
                                val remote = CommunityProfile(
                                    username = p.optString("username", cleanQ),
                                    displayName = p.optString("displayName", cleanQ),
                                    bio = p.optString("bio", ""),
                                    followerCount = 0,
                                    isFollowing = res.body.optBoolean("following", false)
                                )
                                val merged = listOf(remote) + state.directory.filterNot { it.username.equals(remote.username, true) }
                                onUpdateState(state.copy(directory = merged))
                                onOpenProfile(remote.username)
                            }
                        } else {
                            onBanner(t("لم يتم العثور على @$cleanQ على الخادم.", "User @$cleanQ not found on server."), true)
                        }
                    }
                },
                enabled = !searchingServer,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(if (searchingServer) t("جاري البحث...", "Searching...") else t("ابحث عن @$cleanQ على الخادم", "Lookup @$cleanQ on server"))
            }
        }

        // Dedicated Anonymous Random Chat Entry Banner
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = MaterialTheme.colorScheme.primaryContainer,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.3f)),
            modifier = Modifier.fillMaxWidth().clickable(onClick = onOpenRandomChat)
        ) {
            Row(
                Modifier.padding(16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Surface(
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(48.dp)
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        AppGlyph(AppIcon.CHAT, size = 24.dp, tint = MaterialTheme.colorScheme.onPrimary)
                    }
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(
                        t("دردشة عشوائية مجهولة", "Anonymous Random Chat"),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onPrimaryContainer
                    )
                    Text(
                        t("تحدث مع شخص عشوائي بدون كشف هويتك وبحماية فلتر الأمان.", "Chat 1:1 anonymously with strict safety protection."),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.85f)
                    )
                }
            }
        }

        Text(
            t("حسابات مقترحة", "Discover people"),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold
        )

        if (filtered.isEmpty()) {
            EmptyConversation(
                ConversationIcon.FEED,
                t("لا توجد نتائج مطابقة", "No matching accounts"),
                t("جرّب البحث باسم مستخدم آخر.", "Try another @username.")
            )
        } else {
            filtered.forEach { person ->
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                    modifier = Modifier.fillMaxWidth().clickable { onOpenProfile(person.username) }
                ) {
                    Row(
                        Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        InitialAvatar(person.displayName, Modifier.size(48.dp))
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(person.displayName, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                            Text(
                                "@${person.username}",
                                style = MaterialTheme.typography.labelMedium.copy(textDirection = TextDirection.Ltr),
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            if (person.bio.isNotBlank()) {
                                Text(
                                    person.bio,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                        if (person.isFollowing) {
                            OutlinedButton(
                                onClick = {
                                    val updated = state.directory.map {
                                        if (it.username == person.username) it.copy(isFollowing = false, followerCount = (it.followerCount - 1).coerceAtLeast(0)) else it
                                    }
                                    onUpdateState(state.copy(directory = updated))
                                },
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)
                            ) {
                                Text(t("متابَع", "Following"), style = MaterialTheme.typography.labelMedium)
                            }
                        } else {
                            Button(
                                onClick = {
                                    val updated = state.directory.map {
                                        if (it.username == person.username) it.copy(isFollowing = true, followerCount = it.followerCount + 1) else it
                                    }
                                    onUpdateState(state.copy(directory = updated))
                                },
                                colors = brandActionColors(),
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp)
                            ) {
                                Text(t("متابعة", "Follow"), style = MaterialTheme.typography.labelMedium)
                            }
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(12.dp))
    }
}

@Composable
private fun InboxTab(
    state: AppState,
    onOpenMessage: (String) -> Unit,
    onUpdateState: (AppState) -> Unit
) {
    val ar = state.arabic
    val t: (String, String) -> String = { a, b -> if (ar) a else b }
    var filter by remember { mutableStateOf("incoming") } // "incoming" | "favorites" | "sent"

    val visibleMessages = remember(state.messages, filter, state.profile.hiddenWords) {
        val active = state.messages.filter { !it.isBlocked && !checkHiddenWords(it.text, state.profile.hiddenWords) }
        when (filter) {
            "favorites" -> active.filter { it.isFavorite }
            "sent" -> active.filter { it.direction == "sent" }
            else -> active.filter { it.direction == "incoming" }
        }
    }

    Column(Modifier.fillMaxSize()) {
        // Clean 3-way Segmented Filter Bar
        Row(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            FilterPill(
                label = t("الواردة", "Incoming"),
                selected = filter == "incoming",
                onClick = { filter = "incoming" },
                modifier = Modifier.weight(1f)
            )
            FilterPill(
                label = t("المفضلة", "Favorites"),
                selected = filter == "favorites",
                onClick = { filter = "favorites" },
                modifier = Modifier.weight(1f)
            )
            FilterPill(
                label = t("المرسلة", "Sent"),
                selected = filter == "sent",
                onClick = { filter = "sent" },
                modifier = Modifier.weight(1f)
            )
        }

        Column(
            Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (visibleMessages.isEmpty()) {
                EmptyConversation(
                    ConversationIcon.INBOX,
                    when (filter) {
                        "favorites" -> t("لا توجد رسائل مفضلة بعد", "No favorite messages yet")
                        "sent" -> t("لم ترسل أي رسائل بعد", "No sent messages yet")
                        else -> t("صندوق الرسائل فارغ", "Your inbox is empty")
                    },
                    t("شارك رابط صفحتك لتستقبل الأسئلة والمصارحات هنا.", "Share your profile link to receive questions and confessions.")
                )
            } else {
                visibleMessages.forEach { msg ->
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = if (!msg.isRead && msg.direction == "incoming")
                            MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.28f)
                        else MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                        modifier = Modifier.fillMaxWidth().clickable { onOpenMessage(msg.id) }
                    ) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(
                                Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    AppGlyph(
                                        if (msg.isPrivateConfession) AppIcon.LOCK else AppIcon.GLOBE,
                                        size = 15.dp,
                                        tint = if (msg.isPrivateConfession) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.primary
                                    )
                                    Text(
                                        if (msg.direction == "sent") t("إلى @${msg.recipientUsername}", "To @${msg.recipientUsername}")
                                        else if (msg.isPrivateConfession) t("مصارحة خاصة", "Private confession")
                                        else t("سؤال عام", "Public question"),
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.Bold,
                                        color = if (msg.isPrivateConfession) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.primary
                                    )
                                    if (!msg.isRead && msg.direction == "incoming") {
                                        Box(Modifier.size(8.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary))
                                    }
                                }
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(
                                        formatRelativeTime(msg.createdAt, ar),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    IconButton(
                                        onClick = {
                                            val updated = state.messages.map {
                                                if (it.id == msg.id) it.copy(isFavorite = !it.isFavorite) else it
                                            }
                                            onUpdateState(state.copy(messages = updated))
                                        },
                                        modifier = Modifier.size(28.dp)
                                    ) {
                                        AppGlyph(
                                            if (msg.isFavorite) AppIcon.STAR_FILLED else AppIcon.STAR,
                                            size = 18.dp,
                                            tint = if (msg.isFavorite) Color(0xFFD97706) else MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                            }

                            Text(
                                msg.text,
                                style = MaterialTheme.typography.bodyLarge,
                                maxLines = 3,
                                overflow = TextOverflow.Ellipsis
                            )

                            Row(
                                Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                val statusLabel = when {
                                    !msg.publicAnswer.isNullOrBlank() -> t("تمت الإجابة ونُشرت", "Answered publicly")
                                    msg.privateReplies.isNotEmpty() -> t("رد خاص (${msg.privateReplies.size})", "Private replies (${msg.privateReplies.size})")
                                    msg.direction == "sent" -> t("تم الإرسال", "Sent")
                                    else -> t("اضغط للرد", "Tap to reply")
                                }
                                Text(
                                    statusLabel,
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}

@Composable
private fun FilterPill(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface,
        contentColor = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
        border = if (selected) null else BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = modifier.heightIn(min = 40.dp).clickable(onClick = onClick)
    ) {
        Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp)) {
            Text(label, style = MaterialTheme.typography.labelLarge, fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium)
        }
    }
}

@Composable
private fun ProfileTab(
    state: AppState,
    onOpenEditProfile: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenCreatorStudio: () -> Unit,
    onUpdateState: (AppState) -> Unit,
    onBanner: (String, Boolean) -> Unit
) {
    val ar = state.arabic
    val t: (String, String) -> String = { a, b -> if (ar) a else b }
    val context = LocalContext.current
    val followingCount = state.directory.count { it.isFollowing }
    val shareUrl = "https://tellmetoo.app/@${state.profile.username}"
    val myAnswers = state.publishedAnswers.filter {
        it.authorUsername.equals(state.profile.username, ignoreCase = true)
    }

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // Clean User Header Card
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    InitialAvatar(state.profile.displayName.ifBlank { state.profile.username }, Modifier.size(60.dp))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            state.profile.displayName.ifBlank { t("مستخدم TellMeToo", "TellMeToo User") },
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            "@${state.profile.username}",
                            style = MaterialTheme.typography.bodyMedium.copy(textDirection = TextDirection.Ltr),
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    OutlinedButton(
                        onClick = onOpenEditProfile,
                        shape = RoundedCornerShape(10.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                    ) {
                        AppGlyph(AppIcon.EDIT, size = 16.dp)
                        Spacer(Modifier.width(6.dp))
                        Text(t("تعديل", "Edit"))
                    }
                }

                if (state.profile.bio.isNotBlank()) {
                    Text(state.profile.bio, style = MaterialTheme.typography.bodyMedium)
                }

                // Private Follower Count Row
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f))
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    AppGlyph(AppIcon.LOCK, size = 16.dp, tint = MaterialTheme.colorScheme.primary)
                    Text(
                        t(
                            "${state.profile.followerCount} متابع · $followingCount تتابعهم (قائمة المتابعين خاصة بك)",
                            "${state.profile.followerCount} Followers · $followingCount Following (List is private)"
                        ),
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }

        // Prominent Cobalt Share-Link Card
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = MaterialTheme.colorScheme.primary,
            contentColor = MaterialTheme.colorScheme.onPrimary
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    t("رابط صفحتك للستوري والسوشيال ميديا", "Your shareable Story & bio link"),
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.85f)
                )
                Text(
                    shareUrl,
                    style = MaterialTheme.typography.titleMedium.copy(textDirection = TextDirection.Ltr),
                    fontWeight = FontWeight.Bold
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(
                        onClick = {
                            copyToClipboard(context, "TellMeToo Link", shareUrl)
                            onBanner(t("تم نسخ رابط صفحتك.", "Profile link copied."), false)
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MaterialTheme.colorScheme.onPrimary,
                            contentColor = MaterialTheme.colorScheme.primary
                        ),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        AppGlyph(AppIcon.COPY, size = 16.dp)
                        Spacer(Modifier.width(6.dp))
                        Text(t("نسخ الرابط", "Copy link"))
                    }
                    OutlinedButton(
                        onClick = {
                            shareText(
                                context,
                                t(
                                    "اسألني أو صارحني بدون اسم على TellMeToo:\n$shareUrl",
                                    "Ask me anything anonymously on TellMeToo:\n$shareUrl"
                                ),
                                t("مشاركة رابط صفحتي", "Share my profile link")
                            )
                        },
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.onPrimary),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.55f)),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        AppGlyph(AppIcon.SHARE, size = 16.dp)
                        Spacer(Modifier.width(6.dp))
                        Text(t("مشاركة", "Share"))
                    }
                }
            }
        }

        // Creator / OBS Studio Card (Only shown if explicitly enabled in Settings!)
        if (state.profile.creatorModeEnabled) {
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.secondaryContainer,
                modifier = Modifier.fillMaxWidth().clickable(onClick = onOpenCreatorStudio)
            ) {
                Row(
                    Modifier.padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    AppGlyph(AppIcon.BROADCAST, size = 22.dp, tint = MaterialTheme.colorScheme.primary)
                    Column(Modifier.weight(1f)) {
                        Text(t("غرفة البث و OBS", "Creator / OBS Room"), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                        Text(t("إدارة أسئلة البث المباشر ورابط OBS", "Manage live Q&A overlay"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }

        // My Published Q&A Wall
        Text(
            t("إجاباتي المنشورة (${myAnswers.size})", "My published answers (${myAnswers.size})"),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold
        )

        if (myAnswers.isEmpty()) {
            EmptyConversation(
                ConversationIcon.FEED,
                t("لم تنشر إجابات عامة بعد", "No published answers yet"),
                t("افتح أي سؤال من صندوق الرسائل واختر (إجابة عامة) ليظهر هنا.", "Open any question in Inbox and publish a public answer to show it here.")
            )
        } else {
            myAnswers.forEach { ans ->
                PublishedAnswerCard(
                    item = ans,
                    ar = ar,
                    onAuthorClick = {},
                    onReact = { kind ->
                        onUpdateState(state.copy(publishedAnswers = toggleAnswerReaction(state.publishedAnswers, ans.id, kind)))
                    },
                    onShare = {
                        shareText(
                            context,
                            "❓ ${ans.question}\n💬 ${ans.answer}\n— TellMeToo ($shareUrl)",
                            t("مشاركة الإجابة", "Share answer")
                        )
                    },
                    onReport = {
                        onBanner(t("يمكنك حذف إجابتك من صندوق الرسائل.", "You can manage answers from Inbox."), false)
                    }
                )
            }
        }
        Spacer(Modifier.height(16.dp))
    }
}

private fun toggleAnswerReaction(
    list: List<PublishedAnswerItem>,
    answerId: String,
    newKind: String
): List<PublishedAnswerItem> = list.map { item ->
    if (item.id != answerId) item
    else {
        val old = item.myReaction
        var h = item.hearts
        var s = item.support
        if (old == "heart") h = (h - 1).coerceAtLeast(0)
        if (old == "support") s = (s - 1).coerceAtLeast(0)
        if (newKind == "heart") h += 1
        if (newKind == "support") s += 1
        item.copy(hearts = h, support = s, myReaction = newKind)
    }
}
