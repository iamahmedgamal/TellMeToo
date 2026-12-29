package lab.qnasocial.nativeapp

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID

internal fun copyToClipboard(context: Context, label: String, text: String) {
    val cb = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    cb.setPrimaryClip(ClipData.newPlainText(label, text))
}

internal fun shareText(context: Context, text: String, title: String) {
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, text)
    }
    context.startActivity(Intent.createChooser(intent, title))
}

internal fun formatRelativeTime(createdAt: Long, ar: Boolean): String {
    val diffSec = ((System.currentTimeMillis() - createdAt) / 1000L).coerceAtLeast(0L)
    return when {
        diffSec < 60 -> if (ar) "الآن" else "Just now"
        diffSec < 3600 -> {
            val m = diffSec / 60
            if (ar) "منذ $m د" else "${m}m ago"
        }
        diffSec < 86400 -> {
            val h = diffSec / 3600
            if (ar) "منذ $h س" else "${h}h ago"
        }
        else -> {
            val d = diffSec / 86400
            if (ar) "منذ $d ي" else "${d}d ago"
        }
    }
}

internal fun checkHiddenWords(text: String, hiddenWords: List<String>): Boolean {
    if (hiddenWords.isEmpty()) return false
    val lower = text.lowercase()
    return hiddenWords.any { w -> w.isNotBlank() && lower.contains(w.trim().lowercase()) }
}

@Composable
internal fun SubScreenTopBar(
    title: String,
    subtitle: String? = null,
    onBack: () -> Unit,
    actions: @Composable RowScope.() -> Unit = {}
) {
    Surface(
        color = MaterialTheme.colorScheme.surface,
        shadowElevation = 1.dp
    ) {
        Column {
            Row(
                Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .padding(horizontal = 8.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                IconButton(onClick = onBack, modifier = Modifier.size(44.dp)) {
                    AppGlyph(AppIcon.BACK, size = 22.dp)
                }
                Column(Modifier.weight(1f)) {
                    Text(
                        title,
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (!subtitle.isNullOrBlank()) {
                        Text(
                            subtitle,
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                actions()
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        }
    }
}

@Composable
internal fun PublicProfileScreen(
    profile: CommunityProfile,
    answers: List<PublishedAnswerItem>,
    myProfile: UserProfile,
    ar: Boolean,
    onBack: () -> Unit,
    onToggleFollow: () -> Unit,
    onReact: (String, String) -> Unit,
    onSendQuestion: (text: String, isPrivate: Boolean, anonymous: Boolean) -> Unit,
    onBanner: (String, Boolean) -> Unit
) {
    val t: (String, String) -> String = { a, b -> if (ar) a else b }
    val context = LocalContext.current
    var composerMode by remember { mutableStateOf<String?>(null) } // null | "public" | "private"
    var draftText by remember { mutableStateOf("") }
    var sendAnon by remember { mutableStateOf(true) }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        SubScreenTopBar(
            title = profile.displayName,
            subtitle = "@${profile.username}",
            onBack = onBack,
            actions = {
                IconButton(
                    onClick = {
                        shareText(
                            context,
                            t(
                                "اسأل ${profile.displayName} على TellMeToo: https://tellmetoo.app/@${profile.username}",
                                "Ask ${profile.displayName} on TellMeToo: https://tellmetoo.app/@${profile.username}"
                            ),
                            t("مشاركة الصفحة", "Share profile")
                        )
                    }
                ) {
                    AppGlyph(AppIcon.SHARE, size = 20.dp)
                }
            }
        )

        Column(
            Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Profile Header Card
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
                        InitialAvatar(profile.displayName, Modifier.size(60.dp))
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(profile.displayName, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                            Text(
                                "@${profile.username}",
                                style = MaterialTheme.typography.bodyMedium.copy(textDirection = TextDirection.Ltr),
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        if (profile.isFollowing) {
                            OutlinedButton(onClick = onToggleFollow, shape = RoundedCornerShape(12.dp)) {
                                Text(t("متابَع", "Following"))
                            }
                        } else {
                            Button(
                                onClick = onToggleFollow,
                                colors = brandActionColors(),
                                shape = RoundedCornerShape(12.dp)
                            ) {
                                Text(t("متابعة", "Follow"))
                            }
                        }
                    }

                    if (profile.bio.isNotBlank()) {
                        Text(profile.bio, style = MaterialTheme.typography.bodyMedium)
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        AppGlyph(AppIcon.LOCK, size = 14.dp, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            t(
                                "${profile.followerCount} متابع · المتابعة خاصة ولا تظهر قائمة المتابعين",
                                "${profile.followerCount} followers · Follower list is always private"
                            ),
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }

                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Button(
                            onClick = { composerMode = "public"; draftText = "" },
                            colors = brandActionColors(),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(1f).heightIn(min = 46.dp)
                        ) {
                            AppGlyph(AppIcon.GLOBE, size = 18.dp)
                            Spacer(Modifier.width(6.dp))
                            Text(t("سؤال عام", "Public Q"))
                        }
                        OutlinedButton(
                            onClick = { composerMode = "private"; draftText = "" },
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(1f).heightIn(min = 46.dp)
                        ) {
                            AppGlyph(AppIcon.LOCK, size = 18.dp)
                            Spacer(Modifier.width(6.dp))
                            Text(t("مصارحة خاصة", "Confess"))
                        }
                    }
                }
            }

            // Inline Clean Composer when opened
            if (composerMode != null) {
                val isPrivate = composerMode == "private"
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.35f),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.4f))
                ) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            AppGlyph(
                                if (isPrivate) AppIcon.LOCK else AppIcon.GLOBE,
                                size = 18.dp,
                                tint = MaterialTheme.colorScheme.primary
                            )
                            Spacer(Modifier.width(8.dp))
                            Text(
                                if (isPrivate) t("مصارحة خاصة لـ ${profile.displayName}", "Private confession to ${profile.displayName}")
                                else t("سؤال عام لـ ${profile.displayName}", "Public question to ${profile.displayName}"),
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.weight(1f)
                            )
                            IconButton(onClick = { composerMode = null }, modifier = Modifier.size(32.dp)) {
                                AppGlyph(AppIcon.CLOSE, size = 18.dp)
                            }
                        }
                        Text(
                            if (isPrivate) t("لن تظهر للعامة أبداً — يمكن الرد عليك برسالة خاصة 1:1 فقط.", "Never shown publicly — can only be answered privately 1:1.")
                            else t("يمكن لصاحب الصفحة نشر الإجابة على ملفه ومشاركتها.", "Owner may publish the answer on their profile."),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        OutlinedTextField(
                            value = draftText,
                            onValueChange = { if (it.length <= 500) draftText = it },
                            placeholder = {
                                Text(
                                    if (isPrivate) t("اكتب مصارحتك باحترام...", "Write your private message respectfully...")
                                    else t("اكتب سؤالك هنا...", "Write your question here...")
                                )
                            },
                            minLines = 3,
                            maxLines = 5,
                            modifier = Modifier.fillMaxWidth()
                        )
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.clickable { sendAnon = !sendAnon }
                            ) {
                                Checkbox(checked = sendAnon, onCheckedChange = { sendAnon = it })
                                Text(t("إخفاء اسمي (مجهول)", "Hide my name (Anonymous)"), style = MaterialTheme.typography.bodySmall)
                            }
                            Text("${draftText.length}/500", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Button(
                            onClick = {
                                val clean = draftText.trim()
                                val verdict = ContentSafety.check(clean)
                                if (!verdict.safe) {
                                    onBanner(
                                        t(
                                            "تم حجب الرسالة بواسطة فلتر الأمان: المحتوى غير اللائق أو المسيء ممنوع تماماً.",
                                            "Message blocked by safety filter: inappropriate or abusive content is not allowed."
                                        ),
                                        true
                                    )
                                } else {
                                    onSendQuestion(clean, isPrivate, sendAnon)
                                    draftText = ""
                                    composerMode = null
                                }
                            },
                            enabled = draftText.trim().length >= 2,
                            colors = brandActionColors(),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth().heightIn(min = 46.dp)
                        ) {
                            AppGlyph(AppIcon.SEND, size = 18.dp)
                            Spacer(Modifier.width(8.dp))
                            Text(t("إرسال الآن", "Send now"))
                        }
                    }
                }
            }

            // Published Q&A Wall
            Text(
                t("الإجابات المنشورة (${answers.size})", "Published answers (${answers.size})"),
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold
            )

            if (answers.isEmpty()) {
                EmptyConversation(
                    ConversationIcon.FEED,
                    t("لا توجد إجابات منشورة بعد", "No published answers yet"),
                    t("كن أول من يطرح سؤالاً محترماً على هذه الصفحة.", "Be the first to ask a respectful question here.")
                )
            } else {
                answers.forEach { item ->
                    PublishedAnswerCard(
                        item = item,
                        ar = ar,
                        onAuthorClick = {},
                        onReact = { kind -> onReact(item.id, kind) },
                        onShare = {
                            shareText(
                                context,
                                "Q: ${item.question}\nA (${item.authorDisplayName}): ${item.answer}\n— TellMeToo",
                                t("مشاركة الإجابة", "Share answer")
                            )
                        },
                        onReport = {
                            onBanner(t("تم إرسال البلاغ للمراجعة.", "Report submitted for review."), false)
                        }
                    )
                }
            }
            Spacer(Modifier.height(16.dp))
        }
    }
}

@Composable
internal fun MessageDetailScreen(
    message: InboxMessage,
    ar: Boolean,
    onBack: () -> Unit,
    onToggleFavorite: () -> Unit,
    onSendPrivateReply: (String) -> Unit,
    onPublishPublicAnswer: (String) -> Unit,
    onReport: (String) -> Unit,
    onBlock: () -> Unit,
    onDelete: () -> Unit,
    onBanner: (String, Boolean) -> Unit
) {
    val t: (String, String) -> String = { a, b -> if (ar) a else b }
    val context = LocalContext.current
    var replyMode by remember(message.id) {
        mutableStateOf(if (message.isPrivateConfession) "private" else "public")
    }
    var draft by remember(message.id) { mutableStateOf("") }
    var showReportDialog by remember { mutableStateOf(false) }
    var showBlockDialog by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        SubScreenTopBar(
            title = if (message.isPrivateConfession) t("مصارحة خاصة", "Private confession")
            else t("سؤال وارد", "Incoming question"),
            subtitle = formatRelativeTime(message.createdAt, ar),
            onBack = onBack,
            actions = {
                IconButton(onClick = onToggleFavorite) {
                    AppGlyph(
                        if (message.isFavorite) AppIcon.STAR_FILLED else AppIcon.STAR,
                        size = 20.dp,
                        tint = if (message.isFavorite) Color(0xFFD97706) else MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                IconButton(onClick = { showReportDialog = true }) {
                    AppGlyph(AppIcon.SHIELD, size = 20.dp, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        )

        Column(
            Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Privacy Clarity Banner
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = if (message.isPrivateConfession) MaterialTheme.colorScheme.secondaryContainer
                else MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f)
            ) {
                Row(
                    Modifier.fillMaxWidth().padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    AppGlyph(
                        if (message.isPrivateConfession) AppIcon.LOCK else AppIcon.GLOBE,
                        size = 18.dp,
                        tint = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        if (message.isPrivateConfession)
                            t("رسالة خاصة 100% — لا يمكن نشرها على الملف الشخصي أو في البث.", "100% private — can never be published publicly or on live stream.")
                        else
                            t("يمكنك الرد برسالة خاصة 1:1 أو نشر إجابة عامة على صفحتك ومشاركتها.", "You can reply privately 1:1 or publish a public answer to your profile."),
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }

            // Original Question / Confession Card
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
            ) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            message.senderName ?: t("مرسل مجهول", "Anonymous sender"),
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary
                        )
                        StateLabel(
                            text = if (message.isPrivateConfession) t("خاص", "Private") else t("سؤال", "Question"),
                            positive = !message.isPrivateConfession
                        )
                    }
                    Text(
                        message.text,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }

            // Already published answer display + Story share
            if (!message.publicAnswer.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.55f),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.tertiary.copy(alpha = 0.4f))
                ) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            AppGlyph(AppIcon.CHECK, size = 18.dp, tint = MaterialTheme.colorScheme.tertiary)
                            Text(
                                t("إجابتك المنشورة", "Your published answer"),
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onTertiaryContainer
                            )
                        }
                        Text(message.publicAnswer, style = MaterialTheme.typography.bodyLarge)
                        OutlinedButton(
                            onClick = {
                                shareText(
                                    context,
                                    "❓ ${message.text}\n💬 ${message.publicAnswer}\n\n${t("اسألني على TellMeToo", "Ask me on TellMeToo")}",
                                    t("مشاركة في الستوري", "Share to Story")
                                )
                            },
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            AppGlyph(AppIcon.SHARE, size = 18.dp)
                            Spacer(Modifier.width(8.dp))
                            Text(t("مشاركة كبطاقة في الستوري", "Share as Story card"))
                        }
                    }
                }
            }

            // Private Reply 1:1 Thread
            if (message.privateReplies.isNotEmpty()) {
                Text(
                    t("سجل الردود الخاصة (1:1)", "Private 1:1 reply thread"),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold
                )
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    message.privateReplies.forEach { r ->
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = if (r.fromOwner) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(
                                    if (r.fromOwner) t("ردك الخاص", "Your private reply") else t("المرسل المجهول", "Anonymous sender"),
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.primary
                                )
                                Text(r.text, style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                }
            }

            // Mode Switcher (only for incoming non-private questions that haven't been published yet)
            if (message.direction == "incoming") {
                if (!message.isPrivateConfession) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        ChoiceBlock(
                            selected = replyMode == "public",
                            onClick = { replyMode = "public" },
                            label = t("إجابة عامة", "Public answer"),
                            modifier = Modifier.weight(1f)
                        )
                        ChoiceBlock(
                            selected = replyMode == "private",
                            onClick = { replyMode = "private" },
                            label = t("رد خاص 1:1", "Private 1:1"),
                            modifier = Modifier.weight(1f)
                        )
                    }
                }

                // Composer Box
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant)
                ) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedTextField(
                            value = draft,
                            onValueChange = { if (it.length <= 600) draft = it },
                            label = {
                                Text(
                                    if (replyMode == "private") t("اكتب ردك الخاص (لن يظهر للعامة)", "Write private reply (never public)")
                                    else t("اكتب إجابتك للنشر على ملفك", "Write your public answer")
                                )
                            },
                            minLines = 3,
                            maxLines = 6,
                            modifier = Modifier.fillMaxWidth()
                        )
                        Button(
                            onClick = {
                                val clean = draft.trim()
                                val verdict = ContentSafety.check(clean)
                                if (!verdict.safe) {
                                    onBanner(
                                        t("تم حجب الرد بواسطة فلتر الأمان.", "Reply blocked by safety filter."),
                                        true
                                    )
                                } else {
                                    if (replyMode == "private") onSendPrivateReply(clean)
                                    else onPublishPublicAnswer(clean)
                                    draft = ""
                                }
                            },
                            enabled = draft.trim().length >= 2,
                            colors = brandActionColors(),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
                        ) {
                            AppGlyph(if (replyMode == "private") AppIcon.LOCK else AppIcon.GLOBE, size = 18.dp)
                            Spacer(Modifier.width(8.dp))
                            Text(
                                if (replyMode == "private") t("إرسال رد خاص 1:1", "Send private 1:1 reply")
                                else t("نشر الإجابة على صفحتي", "Publish answer to profile")
                            )
                        }
                    }
                }

                // Moderation & Safety Actions Row
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedButton(
                        onClick = { showBlockDialog = true },
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        AppGlyph(AppIcon.BLOCK, size = 16.dp)
                        Spacer(Modifier.width(6.dp))
                        Text(t("حظر المرسل", "Block"), maxLines = 1)
                    }
                    OutlinedButton(
                        onClick = onDelete,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        AppGlyph(AppIcon.TRASH, size = 16.dp)
                        Spacer(Modifier.width(6.dp))
                        Text(t("حذف", "Delete"), maxLines = 1)
                    }
                }
            }
            Spacer(Modifier.height(16.dp))
        }
    }

    if (showReportDialog) {
        AlertDialog(
            onDismissRequest = { showReportDialog = false },
            title = { Text(t("إبلاغ عن رسالة مخالفة", "Report message")) },
            text = {
                Text(
                    t(
                        "سيتم إرسال الرسالة لفريق المراجعة وإخفاؤها من صندوقك فوراً.",
                        "This message will be escalated to moderation and hidden immediately."
                    )
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    showReportDialog = false
                    onReport("inappropriate_content")
                }) { Text(t("إرسال البلاغ", "Submit report")) }
            },
            dismissButton = {
                TextButton(onClick = { showReportDialog = false }) { Text(t("إلغاء", "Cancel")) }
            }
        )
    }

    if (showBlockDialog) {
        AlertDialog(
            onDismissRequest = { showBlockDialog = false },
            title = { Text(t("حظر هذا المرسل؟", "Block this sender?")) },
            text = {
                Text(
                    t(
                        "لن يتمكن من مراسلتك مرة أخرى، مع الحفاظ على عدم كشف الهوية.",
                        "They will no longer be able to message you, without revealing identity."
                    )
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    showBlockDialog = false
                    onBlock()
                }) { Text(t("حظر", "Block")) }
            },
            dismissButton = {
                TextButton(onClick = { showBlockDialog = false }) { Text(t("إلغاء", "Cancel")) }
            }
        )
    }
}

@Composable
internal fun RandomChatScreen(
    server: ServerConfig,
    ar: Boolean,
    onBack: () -> Unit,
    onOpenServerSettings: () -> Unit,
    onBanner: (String, Boolean) -> Unit
) {
    val t: (String, String) -> String = { a, b -> if (ar) a else b }
    val scope = rememberCoroutineScope()
    var status by remember { mutableStateOf("idle") } // "idle" | "queued" | "active" | "offline_info"
    var messages by remember { mutableStateOf<List<RandomChatMsg>>(emptyList()) }
    var draft by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }

    val icebreakers = if (ar) listOf(
        "إيه أحسن حاجة حصلت معاك الأسبوع ده؟",
        "لو تقدر تتعلم مهارة جديدة في يوم واحد، تختار إيه؟",
        "ترشحلي كتاب أو فيلم غير نظرتك لحاجة؟"
    ) else listOf(
        "What's the best thing that happened this week?",
        "If you could master one skill in a day, what would it be?",
        "Any book or movie recommendation that stayed with you?"
    )

    // Poll live session while queued or active on a real server
    LaunchedEffect(status, server.baseUrl, server.bearerToken) {
        while ((status == "queued" || status == "active") && server.isConfigured) {
            delay(3500L)
            val res = withContext(Dispatchers.IO) { TellMeTooHttpClient.pollRandomChat(server) }
            if (res.ok && res.body != null) {
                val s = res.body.optString("status", "idle")
                status = s
                val arr = res.body.optJSONArray("messages")
                if (arr != null) {
                    messages = List(arr.length()) { i ->
                        val o = arr.getJSONObject(i)
                        RandomChatMsg(
                            id = o.optString("id", UUID.randomUUID().toString()),
                            isMine = o.optBoolean("mine", false),
                            text = o.optString("text", ""),
                            createdAt = o.optLong("createdAt", System.currentTimeMillis())
                        )
                    }
                }
            }
        }
    }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        SubScreenTopBar(
            title = t("دردشة عشوائية مجهولة", "Anonymous Random Chat"),
            subtitle = when (status) {
                "active" -> t("متصل بشريك مجهول", "Connected to an anonymous partner")
                "queued" -> t("جاري البحث عن شريك متاح...", "Matching with an available partner...")
                else -> t("محادثة 1:1 بدون كشف هوية", "Mutual anonymity · Safety protected")
            },
            onBack = onBack,
            actions = {
                if (status == "active" || status == "queued") {
                    TextButton(onClick = {
                        scope.launch {
                            if (server.isConfigured) {
                                withContext(Dispatchers.IO) { TellMeTooHttpClient.leaveRandomChat(server) }
                            }
                            status = "idle"
                            messages = emptyList()
                        }
                    }) {
                        Text(t("إنهاء", "End"), color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold)
                    }
                }
            }
        )

        // Strict Safety Strip
        Surface(
            color = MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.65f),
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                AppGlyph(AppIcon.SHIELD, size = 16.dp, tint = MaterialTheme.colorScheme.tertiary)
                Text(
                    t("فلتر أمان نشط: أي محتوى جنسي أو مسيء يُمنع فوراً ويُحظر.", "Safety filter active: sexual or abusive content is blocked immediately."),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onTertiaryContainer
                )
            }
        }

        if (!server.isConfigured) {
            // Honest, real state — no fake bots!
            Column(
                Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                Surface(
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.primaryContainer,
                    modifier = Modifier.size(72.dp)
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        AppGlyph(AppIcon.CHAT, size = 34.dp, tint = MaterialTheme.colorScheme.primary)
                    }
                }
                Spacer(Modifier.height(16.dp))
                Text(
                    t("الدردشة العشوائية تحتاج خادم TellMeToo متصل", "Random Chat requires a live TellMeToo server"),
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    t(
                        "بدلاً من محادثات وهمية غير حقيقية، اربط التطبيق برابط خادم TellMeToo (Cloudflare Worker) من الإعدادات لتفعيل المطابقة الفورية مع مستخدمين حقيقيين.",
                        "Instead of fake bot chats, connect your live TellMeToo server URL in Settings to match with real people."
                    ),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(20.dp))
                Button(
                    onClick = onOpenServerSettings,
                    colors = brandActionColors(),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
                ) {
                    AppGlyph(AppIcon.SETTINGS, size = 18.dp)
                    Spacer(Modifier.width(8.dp))
                    Text(t("إعداد رابط الخادم", "Configure server URL"))
                }
            }
        } else if (status == "idle") {
            Column(
                Modifier
                    .weight(1f)
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                Surface(
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.primaryContainer,
                    modifier = Modifier.size(72.dp)
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        AppGlyph(AppIcon.CHAT, size = 34.dp, tint = MaterialTheme.colorScheme.primary)
                    }
                }
                Spacer(Modifier.height(16.dp))
                Text(
                    t("ابدأ محادثة مجهولة محترمة", "Start a respectful anonymous chat"),
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    t("لا أحد يرى اسمك أو حسابك. يمكنك الانتقال لشريك آخر أو الإبلاغ في أي لحظة.", "Neither side sees the other's profile. Skip or report anytime."),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center
                )
                Spacer(Modifier.height(20.dp))
                Button(
                    onClick = {
                        busy = true
                        scope.launch {
                            val res = withContext(Dispatchers.IO) { TellMeTooHttpClient.joinRandomChat(server) }
                            busy = false
                            if (res.ok && res.body != null) {
                                status = res.body.optString("status", "queued")
                            } else {
                                onBanner(
                                    t("تعذر الاتصال بخادم الدردشة (${res.error ?: res.status}). تأكد من الرابط والتوكن.", "Could not reach chat server (${res.error ?: res.status})."),
                                    true
                                )
                            }
                        }
                    },
                    enabled = !busy,
                    colors = brandActionColors(),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 50.dp)
                ) {
                    Text(if (busy) t("جاري الاتصال...", "Connecting...") else t("ابحث عن شريك الآن", "Find a partner now"))
                }
            }
        } else {
            // Active / Queued chat view
            Column(
                Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (status == "queued") {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            Modifier.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                            Text(t("في انتظار دخول مستخدم آخر...", "Waiting for another user to join..."))
                        }
                    }
                }

                if (messages.isEmpty() && status == "active") {
                    Text(
                        t("اقترح بداية للمحادثة:", "Quick icebreakers:"),
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Row(
                        Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        icebreakers.forEach { chip ->
                            SuggestionChip(
                                onClick = { draft = chip },
                                label = { Text(chip, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                            )
                        }
                    }
                }

                messages.forEach { m ->
                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = if (m.isMine) Arrangement.End else Arrangement.Start
                    ) {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = if (m.isMine) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant,
                            contentColor = if (m.isMine) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.widthIn(max = 280.dp)
                        ) {
                            Text(
                                m.text,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                                style = MaterialTheme.typography.bodyMedium
                            )
                        }
                    }
                }
            }

            if (status == "active") {
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                Row(
                    Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    IconButton(
                        onClick = {
                            scope.launch {
                                withContext(Dispatchers.IO) { TellMeTooHttpClient.reportRandomChat(server, "safety_report") }
                                status = "idle"
                                messages = emptyList()
                                onBanner(t("تم الإبلاغ وحظر الشريك وإنهاء الجلسة.", "Partner reported, blocked, and session ended."), false)
                            }
                        }
                    ) {
                        AppGlyph(AppIcon.SHIELD, size = 20.dp, tint = MaterialTheme.colorScheme.error)
                    }
                    OutlinedTextField(
                        value = draft,
                        onValueChange = { if (it.length <= 400) draft = it },
                        placeholder = { Text(t("اكتب رسالتك...", "Type a message...")) },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                    IconButton(
                        onClick = {
                            val clean = draft.trim()
                            if (clean.isEmpty()) return@IconButton
                            val verdict = ContentSafety.check(clean)
                            if (!verdict.safe) {
                                onBanner(t("تم منع الرسالة بواسطة فلتر الأمان.", "Blocked by safety filter."), true)
                                return@IconButton
                            }
                            draft = ""
                            scope.launch {
                                val res = withContext(Dispatchers.IO) { TellMeTooHttpClient.sendRandomChatMessage(server, clean) }
                                if (res.ok) {
                                    messages = messages + RandomChatMsg(UUID.randomUUID().toString(), true, clean, System.currentTimeMillis())
                                } else {
                                    onBanner(t("فشل إرسال الرسالة.", "Failed to send message."), true)
                                }
                            }
                        }
                    ) {
                        AppGlyph(AppIcon.SEND, size = 22.dp, tint = MaterialTheme.colorScheme.primary)
                    }
                }
            }
        }
    }
}

@Composable
internal fun NotificationsScreen(
    notifications: List<NotificationRecord>,
    ar: Boolean,
    onBack: () -> Unit,
    onMarkAllRead: () -> Unit,
    onOpenNotification: (NotificationRecord) -> Unit
) {
    val t: (String, String) -> String = { a, b -> if (ar) a else b }
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        SubScreenTopBar(
            title = t("الإشعارات", "Notifications"),
            subtitle = t("إشعارات تحترم خصوصيتك بدون كشف الهويات", "Privacy-safe · Never reveals anonymous senders"),
            onBack = onBack,
            actions = {
                if (notifications.any { !it.isRead }) {
                    TextButton(onClick = onMarkAllRead) {
                        Text(t("قراءة الكل", "Mark read"))
                    }
                }
            }
        )

        Column(
            Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (notifications.isEmpty()) {
                EmptyConversation(
                    ConversationIcon.INBOX,
                    t("لا توجد إشعارات جديدة", "No notifications yet"),
                    t("ستظهر هنا تنبيهات الأسئلة والردود الخاصة وتحديثات الأمان.", "New questions, private replies, and safety updates appear here.")
                )
            } else {
                notifications.forEach { n ->
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = if (n.isRead) MaterialTheme.colorScheme.surface else MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.35f),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                        modifier = Modifier.fillMaxWidth().clickable { onOpenNotification(n) }
                    ) {
                        Row(
                            Modifier.padding(14.dp),
                            verticalAlignment = Alignment.Top,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Surface(
                                shape = CircleShape,
                                color = MaterialTheme.colorScheme.primaryContainer,
                                modifier = Modifier.size(38.dp)
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    AppGlyph(
                                        when (n.kind) {
                                            "private_reply" -> AppIcon.LOCK
                                            "safety" -> AppIcon.SHIELD
                                            else -> AppIcon.BELL
                                        },
                                        size = 18.dp,
                                        tint = MaterialTheme.colorScheme.primary
                                    )
                                }
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text(
                                        if (ar) n.titleAr else n.titleEn,
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.Bold
                                    )
                                    Text(
                                        formatRelativeTime(n.createdAt, ar),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                                Text(
                                    if (ar) n.bodyAr else n.bodyEn,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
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
internal fun EditProfileScreen(
    profile: UserProfile,
    ar: Boolean,
    onBack: () -> Unit,
    onSave: (displayName: String, username: String, bio: String) -> Unit,
    onBanner: (String, Boolean) -> Unit
) {
    val t: (String, String) -> String = { a, b -> if (ar) a else b }
    var displayName by remember { mutableStateOf(profile.displayName) }
    var username by remember { mutableStateOf(profile.username) }
    var bio by remember { mutableStateOf(profile.bio) }

    val cleanHandle = username.trim().removePrefix("@").lowercase()
    val handleValid = cleanHandle.matches(Regex("[a-z0-9_]{3,24}"))

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        SubScreenTopBar(
            title = t("تعديل الملف الشخصي", "Edit Profile"),
            onBack = onBack
        )
        Column(
            Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            OutlinedTextField(
                value = displayName,
                onValueChange = { if (it.length <= 50) displayName = it },
                label = { Text(t("اسم العرض", "Display name")) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedTextField(
                value = username,
                onValueChange = { if (it.length <= 25) username = it.replace(" ", "") },
                label = { Text(t("اسم المستخدم (@username)", "Username (@handle)")) },
                supportingText = {
                    Text(
                        if (handleValid) "tellmetoo.app/@$cleanHandle"
                        else t("استخدم حروف إنجليزية وأرقام و _ فقط (3 إلى 24 حرف)", "Use 3-24 lowercase letters, digits, or _")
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
                label = { Text(t("نبذة عنك", "Bio")) },
                minLines = 3,
                maxLines = 4,
                supportingText = { Text("${bio.length}/160") },
                modifier = Modifier.fillMaxWidth()
            )
            Button(
                onClick = {
                    val safety = ContentSafety.check("$displayName $bio")
                    if (!safety.safe) {
                        onBanner(t("الاسم أو النبذة تحتوي على كلمات غير مسموح بها.", "Name or bio contains restricted content."), true)
                    } else {
                        onSave(displayName.trim(), cleanHandle, bio.trim())
                        onBack()
                    }
                },
                enabled = displayName.trim().length >= 2 && handleValid,
                colors = brandActionColors(),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth().heightIn(min = 50.dp)
            ) {
                Text(t("حفظ التغييرات", "Save changes"))
            }
        }
    }
}

@Composable
internal fun SettingsScreen(
    state: AppState,
    onBack: () -> Unit,
    onUpdateState: (AppState) -> Unit,
    onOpenCreatorStudio: () -> Unit,
    onResetLocalData: () -> Unit,
    onBanner: (String, Boolean) -> Unit
) {
    val ar = state.arabic
    val t: (String, String) -> String = { a, b -> if (ar) a else b }
    val scope = rememberCoroutineScope()
    var newHiddenWord by remember { mutableStateOf("") }
    var serverUrl by remember { mutableStateOf(state.server.baseUrl) }
    var serverToken by remember { mutableStateOf(state.server.bearerToken) }
    var pingStatus by remember { mutableStateOf<String?>(null) }
    var showResetConfirm by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        SubScreenTopBar(
            title = t("الإعدادات والخصوصية", "Settings & Privacy"),
            onBack = onBack
        )

        Column(
            Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // 1. Privacy & Messaging Controls
            SectionHeading(t("الخصوصية والرسائل", "Privacy & Messaging"))
            ConversationSurface {
                SettingSwitchRow(
                    title = t("استقبال الرسائل والأسئلة", "Accept incoming messages"),
                    subtitle = t("أوقفها مؤقتاً إذا أردت استراحة", "Pause incoming questions anytime"),
                    checked = state.profile.acceptQuestions,
                    onCheckedChange = {
                        onUpdateState(state.copy(profile = state.profile.copy(acceptQuestions = it)))
                    }
                )
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                SettingSwitchRow(
                    title = t("السماح بالأسئلة المجهولة", "Allow anonymous questions"),
                    subtitle = t("إخفاء اسم المرسل مع استمرار فلتر الأمان", "Hide sender name while keeping safety filters active"),
                    checked = state.profile.allowAnonymous,
                    onCheckedChange = {
                        onUpdateState(state.copy(profile = state.profile.copy(allowAnonymous = it)))
                    }
                )
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                SettingSwitchRow(
                    title = t("تفعيل رابط الضيوف (Story Link)", "Allow guest link messages"),
                    subtitle = t("يسمح لمن يفتح رابطك بمراسلتك بدون تسجيل", "Lets visitors from Stories message you"),
                    checked = state.profile.allowGuestLinks,
                    onCheckedChange = {
                        onUpdateState(state.copy(profile = state.profile.copy(allowGuestLinks = it)))
                    }
                )
            }

            // 2. Custom Hidden Words Filter
            SectionHeading(
                t("الكلمات المكتومة (فلتر شخصي)", "Hidden Words Filter"),
                t("أي رسالة تحتوي على هذه الكلمات تُحجب تلقائياً قبل وصولها لصندوقك.", "Messages containing these words are automatically filtered out.")
            )
            ConversationSurface {
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedTextField(
                        value = newHiddenWord,
                        onValueChange = { if (it.length <= 40) newHiddenWord = it },
                        placeholder = { Text(t("أضف كلمة لحجبها...", "Add word to mute...")) },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                    Button(
                        onClick = {
                            val w = newHiddenWord.trim()
                            if (w.isNotEmpty() && state.profile.hiddenWords.size < 20 && !state.profile.hiddenWords.contains(w)) {
                                onUpdateState(state.copy(profile = state.profile.copy(hiddenWords = state.profile.hiddenWords + w)))
                                newHiddenWord = ""
                            }
                        },
                        colors = brandActionColors(),
                        shape = RoundedCornerShape(10.dp)
                    ) {
                        Text(t("إضافة", "Add"))
                    }
                }
                if (state.profile.hiddenWords.isNotEmpty()) {
                    Row(
                        Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        state.profile.hiddenWords.forEach { w ->
                            InputChip(
                                selected = false,
                                onClick = {
                                    onUpdateState(state.copy(profile = state.profile.copy(hiddenWords = state.profile.hiddenWords - w)))
                                },
                                label = { Text("$w  ×") }
                            )
                        }
                    }
                }
            }

            // 3. Appearance & Language
            SectionHeading(t("المظهر واللغة", "Appearance & Language"))
            ConversationSurface {
                BrandPreferences(
                    mode = state.themeMode,
                    ar = ar,
                    onTheme = { onUpdateState(state.copy(themeMode = state.themeMode.next())) },
                    onLanguage = { onUpdateState(state.copy(arabic = !state.arabic)) }
                )
            }

            // 4. Creator / OBS Mode (Opt-in so regular users stay uncluttered)
            SectionHeading(t("أدوات صناع المحتوى (OBS)", "Creator / OBS Studio"))
            ConversationSurface {
                SettingSwitchRow(
                    title = t("تفعيل وضع صانع المحتوى", "Enable Creator / OBS Mode"),
                    subtitle = t("إدارة جلسات الأسئلة المباشرة ورابط OBS للبث", "Manage live Q&A sessions and OBS overlay link"),
                    checked = state.profile.creatorModeEnabled,
                    onCheckedChange = {
                        onUpdateState(state.copy(profile = state.profile.copy(creatorModeEnabled = it)))
                    }
                )
                if (state.profile.creatorModeEnabled) {
                    OutlinedButton(
                        onClick = onOpenCreatorStudio,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        AppGlyph(AppIcon.BROADCAST, size = 18.dp)
                        Spacer(Modifier.width(8.dp))
                        Text(t("فتح غرفة البث و OBS", "Open Creator / OBS Room"))
                    }
                }
            }

            // 5. Live Server Sync (Cloudflare Worker)
            SectionHeading(
                t("الاتصال بالخادم المباشر (Server Sync)", "Live Server Sync"),
                t("اربط التطبيق بخادم TellMeToo (Cloudflare Worker) لتفعيل المزامنة والدردشة الحية.", "Connect your TellMeToo Cloudflare Worker URL for live sync & random chat.")
            )
            ConversationSurface {
                OutlinedTextField(
                    value = serverUrl,
                    onValueChange = { serverUrl = it },
                    label = { Text(t("رابط الخادم (HTTPS)", "Server URL (HTTPS)")) },
                    placeholder = { Text("https://tellmetoo-api.workers.dev") },
                    singleLine = true,
                    textStyle = MaterialTheme.typography.bodyMedium.copy(textDirection = TextDirection.Ltr),
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = serverToken,
                    onValueChange = { serverToken = it },
                    label = { Text(t("رمز الجلسة (اختياري)", "Session Token (Optional)")) },
                    singleLine = true,
                    textStyle = MaterialTheme.typography.bodyMedium.copy(textDirection = TextDirection.Ltr),
                    modifier = Modifier.fillMaxWidth()
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = {
                            val cfg = ServerConfig(serverUrl.trim(), serverToken.trim())
                            onUpdateState(state.copy(server = cfg))
                            scope.launch {
                                pingStatus = t("جاري فحص الاتصال...", "Checking connection...")
                                val res = withContext(Dispatchers.IO) { TellMeTooHttpClient.checkHealth(cfg) }
                                pingStatus = if (res.ok) t("تم الاتصال بالخادم بنجاح (HTTP ${res.status})", "Connected successfully (HTTP ${res.status})")
                                else t("تعذر الوصول للخادم (${res.error ?: res.status})", "Server unreachable (${res.error ?: res.status})")
                            }
                        },
                        colors = brandActionColors(),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text(t("حفظ واختبار", "Save & Test"))
                    }
                    if (state.server.isConfigured) {
                        OutlinedButton(
                            onClick = {
                                serverUrl = ""
                                serverToken = ""
                                pingStatus = null
                                onUpdateState(state.copy(server = ServerConfig()))
                                onBanner(t("تم فصل الخادم والعودة للوضع المحلي.", "Disconnected server."), false)
                            },
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Text(t("فصل", "Disconnect"))
                        }
                    }
                }
                pingStatus?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                }
            }

            // 6. Safety & Account Deletion
            SectionHeading(t("الأمان وإدارة البيانات", "Safety & Data"))
            ConversationSurface {
                Text(
                    t(
                        "تطبيق TellMeToo مجتمع آمن ومحترم. يُمنع تماماً أي محتوى جنسي أو مسيء أو يهدد سلامة المستخدمين. يمكنك حذف حسابك وبياناتك بالكامل في أي وقت.",
                        "TellMeToo is a safe and respectful community. Sexual, abusive, or harmful content is strictly prohibited. You can delete your account and data anytime."
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                OutlinedButton(
                    onClick = { showResetConfirm = true },
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    AppGlyph(AppIcon.TRASH, size = 16.dp, tint = MaterialTheme.colorScheme.error)
                    Spacer(Modifier.width(8.dp))
                    Text(t("حذف البيانات المحلية وإعادة البدء", "Clear local data & reset"), color = MaterialTheme.colorScheme.error)
                }
            }

            Spacer(Modifier.height(24.dp))
        }
    }

    if (showResetConfirm) {
        AlertDialog(
            onDismissRequest = { showResetConfirm = false },
            title = { Text(t("حذف البيانات المحلية؟", "Reset local data?")) },
            text = { Text(t("سيتم مسح ملفك ورسائلك المحفوظة على هذا الجهاز والعودة لشاشة البداية.", "This clears your local profile and messages on this device.")) },
            confirmButton = {
                TextButton(onClick = {
                    showResetConfirm = false
                    onResetLocalData()
                }) { Text(t("حذف", "Reset"), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = {
                TextButton(onClick = { showResetConfirm = false }) { Text(t("إلغاء", "Cancel")) }
            }
        )
    }
}

@Composable
internal fun CreatorStudioScreen(
    state: AppState,
    onBack: () -> Unit,
    onCreateSession: (String) -> Unit,
    onCloseSession: (String) -> Unit,
    onSelectQuestion: (String, String?) -> Unit,
    onBanner: (String, Boolean) -> Unit
) {
    val ar = state.arabic
    val t: (String, String) -> String = { a, b -> if (ar) a else b }
    val context = LocalContext.current
    var newTitle by remember { mutableStateOf("") }
    val publicQuestions = state.messages.filter { it.direction == "incoming" && !it.isPrivateConfession && !it.isBlocked }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        SubScreenTopBar(
            title = t("غرفة البث و OBS", "Creator / OBS Room"),
            subtitle = t("عرض الأسئلة العامة المعتمدة فقط على البث", "Public approved questions only · Never private confessions"),
            onBack = onBack
        )
        Column(
            Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            ConversationSurface {
                Text(t("إنشاء جلسة بث جديدة", "Start new live Q&A session"), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                OutlinedTextField(
                    value = newTitle,
                    onValueChange = { if (it.length <= 60) newTitle = it },
                    label = { Text(t("عنوان الحلقة أو البث", "Session title")) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Button(
                    onClick = {
                        onCreateSession(newTitle.trim())
                        newTitle = ""
                    },
                    enabled = newTitle.trim().length >= 2,
                    colors = brandActionColors(),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(t("إنشاء جلسة وتوليد رابط OBS", "Create session & OBS URL"))
                }
            }

            if (state.liveSessions.isEmpty()) {
                EmptyConversation(
                    ConversationIcon.LIVE,
                    t("لا توجد جلسات بث بعد", "No live sessions yet"),
                    t("أنشئ جلسة للحصول على رابط Browser Source لـ OBS.", "Create a session to get your OBS Browser Source URL.")
                )
            } else {
                state.liveSessions.forEach { session ->
                    val obsUrl = "${state.server.baseUrl.ifBlank { "https://tellmetoo.app" }}/overlay/${session.slug}"
                    val activeMsg = publicQuestions.firstOrNull { it.id == session.selectedQuestionId }
                    ConversationSurface {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text(session.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                            StateLabel(if (session.isOpen) t("مفتوحة", "Live") else t("مغلقة", "Closed"), positive = session.isOpen)
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = {
                                    copyToClipboard(context, "OBS Overlay URL", obsUrl)
                                    onBanner(t("تم نسخ رابط OBS بنجاح.", "OBS overlay URL copied."), false)
                                },
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(10.dp)
                            ) {
                                AppGlyph(AppIcon.COPY, size = 16.dp)
                                Spacer(Modifier.width(6.dp))
                                Text(t("نسخ رابط OBS", "Copy OBS URL"))
                            }
                            if (session.isOpen) {
                                OutlinedButton(
                                    onClick = { onCloseSession(session.id) },
                                    shape = RoundedCornerShape(10.dp)
                                ) {
                                    Text(t("إغلاق", "Close"))
                                }
                            }
                        }
                        if (activeMsg != null) {
                            Surface(
                                color = MaterialTheme.colorScheme.inverseSurface,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(t("معروض الآن على OBS:", "Currently on OBS overlay:"), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.inverseOnSurface.copy(alpha = 0.7f))
                                    Text(activeMsg.text, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.inverseOnSurface)
                                }
                            }
                            TextButton(onClick = { onSelectQuestion(session.id, null) }) {
                                Text(t("إخفاء من الشاشة", "Hide from overlay"))
                            }
                        }
                        if (session.isOpen && publicQuestions.isNotEmpty()) {
                            Text(t("اختر سؤالاً للعرض:", "Pick a public question to display:"), style = MaterialTheme.typography.labelMedium)
                            publicQuestions.take(5).forEach { q ->
                                Row(
                                    Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(8.dp))
                                        .clickable { onSelectQuestion(session.id, q.id) }
                                        .padding(vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    RadioButton(selected = session.selectedQuestionId == q.id, onClick = null)
                                    Text(q.text, style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun SettingSwitchRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        Modifier
            .fillMaxWidth()
            .clickable { onCheckedChange(!checked) }
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}

@Composable
internal fun PublishedAnswerCard(
    item: PublishedAnswerItem,
    ar: Boolean,
    onAuthorClick: () -> Unit,
    onReact: (String) -> Unit,
    onShare: () -> Unit,
    onReport: () -> Unit
) {
    val t: (String, String) -> String = { a, b -> if (ar) a else b }
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            // Author Header
            Row(
                Modifier
                    .fillMaxWidth()
                    .clickable(onClick = onAuthorClick),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                InitialAvatar(item.authorDisplayName, Modifier.size(42.dp))
                Column(Modifier.weight(1f)) {
                    Text(item.authorDisplayName, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Text(
                        "@${item.authorUsername} · ${formatRelativeTime(item.createdAt, ar)}",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            // Question Box
            QuestionInset(
                label = item.senderName ?: t("سؤال مجهول", "Anonymous question"),
                text = item.question
            )

            // Answer Body
            Text(
                item.answer,
                style = MaterialTheme.typography.bodyLarge
            )

            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.7f))

            // Clean Action Bar
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    val heartActive = item.myReaction == "heart"
                    TextButton(
                        onClick = { onReact(if (heartActive) "none" else "heart") },
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                    ) {
                        AppGlyph(
                            if (heartActive) AppIcon.HEART_FILLED else AppIcon.HEART,
                            size = 18.dp,
                            tint = if (heartActive) Color(0xFFDC2626) else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(Modifier.width(5.dp))
                        Text("${item.hearts}", color = if (heartActive) Color(0xFFDC2626) else MaterialTheme.colorScheme.onSurfaceVariant)
                    }

                    val supportActive = item.myReaction == "support"
                    TextButton(
                        onClick = { onReact(if (supportActive) "none" else "support") },
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                    ) {
                        AppGlyph(
                            AppIcon.SUPPORT,
                            size = 18.dp,
                            tint = if (supportActive) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Spacer(Modifier.width(5.dp))
                        Text("${item.support}", color = if (supportActive) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                    IconButton(onClick = onShare, modifier = Modifier.size(38.dp)) {
                        AppGlyph(AppIcon.SHARE, size = 18.dp, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    IconButton(onClick = onReport, modifier = Modifier.size(38.dp)) {
                        AppGlyph(AppIcon.SHIELD, size = 18.dp, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }
}
