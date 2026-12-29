package lab.qnasocial.nativeapp

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

internal data class UserProfile(
    val displayName: String = "",
    val username: String = "",
    val bio: String = "",
    val followerCount: Int = 0, // Private count only; follower list is never exposed.
    val acceptQuestions: Boolean = true,
    val allowAnonymous: Boolean = true,
    val allowGuestLinks: Boolean = true,
    val creatorModeEnabled: Boolean = false,
    val hiddenWords: List<String> = emptyList()
)

internal data class CommunityProfile(
    val username: String,
    val displayName: String,
    val bio: String,
    val followerCount: Int,
    val isFollowing: Boolean = false,
    val acceptQuestions: Boolean = true
)

internal data class PrivateReplyItem(
    val id: String,
    val fromOwner: Boolean,
    val text: String,
    val createdAt: Long
)

internal data class InboxMessage(
    val id: String,
    val senderName: String?, // null = anonymous
    val recipientUsername: String,
    val direction: String, // "incoming" | "sent"
    val isPrivateConfession: Boolean,
    val text: String,
    val createdAt: Long,
    val isRead: Boolean = false,
    val isFavorite: Boolean = false,
    val publicAnswer: String? = null,
    val privateReplies: List<PrivateReplyItem> = emptyList(),
    val isBlocked: Boolean = false,
    val isReported: Boolean = false
)

internal data class PublishedAnswerItem(
    val id: String,
    val authorUsername: String,
    val authorDisplayName: String,
    val senderName: String?, // null = anonymous
    val question: String,
    val answer: String,
    val createdAt: Long,
    val hearts: Int = 0,
    val support: Int = 0,
    val myReaction: String = "none" // "none" | "heart" | "support"
)

internal data class NotificationRecord(
    val id: String,
    val kind: String, // "question" | "private_reply" | "milestone" | "safety"
    val titleAr: String,
    val titleEn: String,
    val bodyAr: String,
    val bodyEn: String,
    val targetMessageId: String? = null,
    val createdAt: Long,
    val isRead: Boolean = false
)

internal data class RandomChatMsg(
    val id: String,
    val isMine: Boolean,
    val text: String,
    val createdAt: Long
)

internal data class LiveObsSession(
    val id: String,
    val title: String,
    val slug: String,
    val isOpen: Boolean = true,
    val selectedQuestionId: String? = null
)

internal data class ServerConfig(
    val baseUrl: String = "",
    val bearerToken: String = ""
) {
    val isConfigured: Boolean
        get() = baseUrl.trim().startsWith("https://") || baseUrl.trim().startsWith("http://")
}

internal data class AppState(
    val onboarded: Boolean = false,
    val arabic: Boolean = true,
    val themeMode: BrandThemeMode = BrandThemeMode.SYSTEM,
    val profile: UserProfile = UserProfile(),
    val directory: List<CommunityProfile> = defaultCommunityProfiles(),
    val messages: List<InboxMessage> = emptyList(),
    val publishedAnswers: List<PublishedAnswerItem> = defaultPublishedAnswers(),
    val notifications: List<NotificationRecord> = emptyList(),
    val blockedHandles: Set<String> = emptySet(),
    val liveSessions: List<LiveObsSession> = emptyList(),
    val server: ServerConfig = ServerConfig(),
    val dailyPromptDismissed: Boolean = false
)

internal fun defaultCommunityProfiles(): List<CommunityProfile> = listOf(
    CommunityProfile(
        username = "noor_writes",
        displayName = "نور محمود",
        bio = "كاتبة قصص قصيرة · بحب الأسئلة العميقة والنقاشات الهادية",
        followerCount = 124,
        isFollowing = true
    ),
    CommunityProfile(
        username = "karim_tech",
        displayName = "كريم عادل",
        bio = "مهندس برمجيات ومهتم بتجربة المستخدم · اسألني في الشغل أو التقنية",
        followerCount = 89,
        isFollowing = true
    ),
    CommunityProfile(
        username = "salma_studio",
        displayName = "سلمى حسن",
        bio = "مصممة جرافيك · بشارك يوميات التصميم وبرد على أسئلتكم هنا",
        followerCount = 67,
        isFollowing = false
    ),
    CommunityProfile(
        username = "omar_live",
        displayName = "عمر طارق",
        bio = "صانع محتوى وبودكاست أسبوعي · أسئلة الحلقة الجاية مفتوحة",
        followerCount = 210,
        isFollowing = false
    )
)

internal fun defaultPublishedAnswers(): List<PublishedAnswerItem> {
    val now = System.currentTimeMillis()
    return listOf(
        PublishedAnswerItem(
            id = "pub-seed-1",
            authorUsername = "noor_writes",
            authorDisplayName = "نور محمود",
            senderName = null,
            question = "إيه أكتر عادة صغيرة فرقت في يومك السنة دي؟",
            answer = "إني أكتب 3 سطور بس قبل النوم عن أحسن حاجة حصلت في اليوم. بسيطة جداً بس غيرت نظرتي للأيام الصعبة.",
            createdAt = now - 3_600_000L * 2,
            hearts = 18,
            support = 7
        ),
        PublishedAnswerItem(
            id = "pub-seed-2",
            authorUsername = "karim_tech",
            authorDisplayName = "كريم عادل",
            senderName = "يوسف",
            question = "لو بتبدأ تتعلم برمجة النهاردة من الصفر، تبدأ بإيه؟",
            answer = "هبدأ بمشروع واحد صغير أحل بيه مشكلة حقيقية عندي، بدل ما أتفرج على 50 كورس من غير تطبيق.",
            createdAt = now - 3_600_000L * 5,
            hearts = 24,
            support = 11
        ),
        PublishedAnswerItem(
            id = "pub-seed-3",
            authorUsername = "salma_studio",
            authorDisplayName = "سلمى حسن",
            senderName = null,
            question = "إزاي بتتعاملي مع النقد على شغلك من غير ما يحبطك؟",
            answer = "بفصل بين النقد اللي بيطور الشغل والنقد الشخصي. الأول بكتبه في نوتة وأتعلم منه، والتاني بعدّيه بهدوء.",
            createdAt = now - 3_600_000L * 9,
            hearts = 14,
            support = 9
        )
    )
}

internal fun defaultWelcomeInbox(username: String): List<InboxMessage> {
    val now = System.currentTimeMillis()
    return listOf(
        InboxMessage(
            id = "msg-welcome-q",
            senderName = null,
            recipientUsername = username,
            direction = "incoming",
            isPrivateConfession = false,
            text = "إيه أكتر حاجة نفسك تحققها خلال الشهور الجاية؟",
            createdAt = now - 900_000L,
            isRead = false
        ),
        InboxMessage(
            id = "msg-welcome-p",
            senderName = null,
            recipientUsername = username,
            direction = "incoming",
            isPrivateConfession = true,
            text = "مصارحة خاصة للتجربة: تقدر ترد هنا رد خاص 1:1 من غير ما تظهر للعامة أبداً.",
            createdAt = now - 1_800_000L,
            isRead = false
        )
    )
}

/**
 * Local persistent storage using Android SharedPreferences + JSON.
 * Ensures profile, inbox, answers, follows, hidden words, and server config survive restarts.
 */
internal class TellMeTooStore(context: Context) {
    private val prefs = context.getSharedPreferences("tellmetoo_app_state_v2", Context.MODE_PRIVATE)

    fun load(): AppState {
        val raw = prefs.getString(KEY_STATE, null) ?: return AppState()
        return try {
            decodeState(JSONObject(raw))
        } catch (_: Exception) {
            AppState()
        }
    }

    fun save(state: AppState) {
        try {
            prefs.edit().putString(KEY_STATE, encodeState(state).toString()).apply()
        } catch (_: Exception) {
            // Keep UI responsive even if serialization fails unexpectedly.
        }
    }

    fun clear() {
        prefs.edit().remove(KEY_STATE).apply()
    }

    private fun encodeState(s: AppState): JSONObject = JSONObject().apply {
        put("onboarded", s.onboarded)
        put("arabic", s.arabic)
        put("themeMode", s.themeMode.name)
        put("dailyPromptDismissed", s.dailyPromptDismissed)
        put("profile", JSONObject().apply {
            put("displayName", s.profile.displayName)
            put("username", s.profile.username)
            put("bio", s.profile.bio)
            put("followerCount", s.profile.followerCount)
            put("acceptQuestions", s.profile.acceptQuestions)
            put("allowAnonymous", s.profile.allowAnonymous)
            put("allowGuestLinks", s.profile.allowGuestLinks)
            put("creatorModeEnabled", s.profile.creatorModeEnabled)
            put("hiddenWords", JSONArray(s.profile.hiddenWords))
        })
        put("server", JSONObject().apply {
            put("baseUrl", s.server.baseUrl)
            put("bearerToken", s.server.bearerToken)
        })
        put("blockedHandles", JSONArray(s.blockedHandles.toList()))
        put("directory", JSONArray().apply {
            s.directory.forEach { p ->
                put(JSONObject().apply {
                    put("username", p.username)
                    put("displayName", p.displayName)
                    put("bio", p.bio)
                    put("followerCount", p.followerCount)
                    put("isFollowing", p.isFollowing)
                    put("acceptQuestions", p.acceptQuestions)
                })
            }
        })
        put("messages", JSONArray().apply {
            s.messages.forEach { m ->
                put(JSONObject().apply {
                    put("id", m.id)
                    put("senderName", m.senderName ?: JSONObject.NULL)
                    put("recipientUsername", m.recipientUsername)
                    put("direction", m.direction)
                    put("isPrivateConfession", m.isPrivateConfession)
                    put("text", m.text)
                    put("createdAt", m.createdAt)
                    put("isRead", m.isRead)
                    put("isFavorite", m.isFavorite)
                    put("publicAnswer", m.publicAnswer ?: JSONObject.NULL)
                    put("isBlocked", m.isBlocked)
                    put("isReported", m.isReported)
                    put("privateReplies", JSONArray().apply {
                        m.privateReplies.forEach { r ->
                            put(JSONObject().apply {
                                put("id", r.id)
                                put("fromOwner", r.fromOwner)
                                put("text", r.text)
                                put("createdAt", r.createdAt)
                            })
                        }
                    })
                })
            }
        })
        put("publishedAnswers", JSONArray().apply {
            s.publishedAnswers.forEach { a ->
                put(JSONObject().apply {
                    put("id", a.id)
                    put("authorUsername", a.authorUsername)
                    put("authorDisplayName", a.authorDisplayName)
                    put("senderName", a.senderName ?: JSONObject.NULL)
                    put("question", a.question)
                    put("answer", a.answer)
                    put("createdAt", a.createdAt)
                    put("hearts", a.hearts)
                    put("support", a.support)
                    put("myReaction", a.myReaction)
                })
            }
        })
        put("notifications", JSONArray().apply {
            s.notifications.forEach { n ->
                put(JSONObject().apply {
                    put("id", n.id)
                    put("kind", n.kind)
                    put("titleAr", n.titleAr)
                    put("titleEn", n.titleEn)
                    put("bodyAr", n.bodyAr)
                    put("bodyEn", n.bodyEn)
                    put("targetMessageId", n.targetMessageId ?: JSONObject.NULL)
                    put("createdAt", n.createdAt)
                    put("isRead", n.isRead)
                })
            }
        })
        put("liveSessions", JSONArray().apply {
            s.liveSessions.forEach { l ->
                put(JSONObject().apply {
                    put("id", l.id)
                    put("title", l.title)
                    put("slug", l.slug)
                    put("isOpen", l.isOpen)
                    put("selectedQuestionId", l.selectedQuestionId ?: JSONObject.NULL)
                })
            }
        })
    }

    private fun decodeState(o: JSONObject): AppState {
        val pObj = o.optJSONObject("profile") ?: JSONObject()
        val hiddenArr = pObj.optJSONArray("hiddenWords") ?: JSONArray()
        val hiddenWords = List(hiddenArr.length()) { hiddenArr.optString(it) }.filter { it.isNotBlank() }
        val profile = UserProfile(
            displayName = pObj.optString("displayName", ""),
            username = pObj.optString("username", ""),
            bio = pObj.optString("bio", ""),
            followerCount = pObj.optInt("followerCount", 0),
            acceptQuestions = pObj.optBoolean("acceptQuestions", true),
            allowAnonymous = pObj.optBoolean("allowAnonymous", true),
            allowGuestLinks = pObj.optBoolean("allowGuestLinks", true),
            creatorModeEnabled = pObj.optBoolean("creatorModeEnabled", false),
            hiddenWords = hiddenWords
        )
        val sObj = o.optJSONObject("server") ?: JSONObject()
        val server = ServerConfig(
            baseUrl = sObj.optString("baseUrl", ""),
            bearerToken = sObj.optString("bearerToken", "")
        )
        val blockedArr = o.optJSONArray("blockedHandles") ?: JSONArray()
        val blocked = mutableSetOf<String>()
        for (i in 0 until blockedArr.length()) blocked.add(blockedArr.optString(i))

        val dirArr = o.optJSONArray("directory")
        val directory = if (dirArr == null) defaultCommunityProfiles() else List(dirArr.length()) { idx ->
            val d = dirArr.getJSONObject(idx)
            CommunityProfile(
                username = d.optString("username"),
                displayName = d.optString("displayName"),
                bio = d.optString("bio"),
                followerCount = d.optInt("followerCount", 0),
                isFollowing = d.optBoolean("isFollowing", false),
                acceptQuestions = d.optBoolean("acceptQuestions", true)
            )
        }

        val msgArr = o.optJSONArray("messages") ?: JSONArray()
        val messages = List(msgArr.length()) { idx ->
            val m = msgArr.getJSONObject(idx)
            val repArr = m.optJSONArray("privateReplies") ?: JSONArray()
            val replies = List(repArr.length()) { rIdx ->
                val r = repArr.getJSONObject(rIdx)
                PrivateReplyItem(
                    id = r.optString("id"),
                    fromOwner = r.optBoolean("fromOwner", true),
                    text = r.optString("text"),
                    createdAt = r.optLong("createdAt", System.currentTimeMillis())
                )
            }
            InboxMessage(
                id = m.optString("id"),
                senderName = if (m.isNull("senderName")) null else m.optString("senderName"),
                recipientUsername = m.optString("recipientUsername"),
                direction = m.optString("direction", "incoming"),
                isPrivateConfession = m.optBoolean("isPrivateConfession", false),
                text = m.optString("text"),
                createdAt = m.optLong("createdAt", System.currentTimeMillis()),
                isRead = m.optBoolean("isRead", false),
                isFavorite = m.optBoolean("isFavorite", false),
                publicAnswer = if (m.isNull("publicAnswer")) null else m.optString("publicAnswer"),
                privateReplies = replies,
                isBlocked = m.optBoolean("isBlocked", false),
                isReported = m.optBoolean("isReported", false)
            )
        }

        val pubArr = o.optJSONArray("publishedAnswers")
        val published = if (pubArr == null) defaultPublishedAnswers() else List(pubArr.length()) { idx ->
            val a = pubArr.getJSONObject(idx)
            PublishedAnswerItem(
                id = a.optString("id"),
                authorUsername = a.optString("authorUsername"),
                authorDisplayName = a.optString("authorDisplayName"),
                senderName = if (a.isNull("senderName")) null else a.optString("senderName"),
                question = a.optString("question"),
                answer = a.optString("answer"),
                createdAt = a.optLong("createdAt", System.currentTimeMillis()),
                hearts = a.optInt("hearts", 0),
                support = a.optInt("support", 0),
                myReaction = a.optString("myReaction", "none")
            )
        }

        val notifArr = o.optJSONArray("notifications") ?: JSONArray()
        val notifications = List(notifArr.length()) { idx ->
            val n = notifArr.getJSONObject(idx)
            NotificationRecord(
                id = n.optString("id"),
                kind = n.optString("kind", "question"),
                titleAr = n.optString("titleAr"),
                titleEn = n.optString("titleEn"),
                bodyAr = n.optString("bodyAr"),
                bodyEn = n.optString("bodyEn"),
                targetMessageId = if (n.isNull("targetMessageId")) null else n.optString("targetMessageId"),
                createdAt = n.optLong("createdAt", System.currentTimeMillis()),
                isRead = n.optBoolean("isRead", false)
            )
        }

        val liveArr = o.optJSONArray("liveSessions") ?: JSONArray()
        val sessions = List(liveArr.length()) { idx ->
            val l = liveArr.getJSONObject(idx)
            LiveObsSession(
                id = l.optString("id"),
                title = l.optString("title"),
                slug = l.optString("slug"),
                isOpen = l.optBoolean("isOpen", true),
                selectedQuestionId = if (l.isNull("selectedQuestionId")) null else l.optString("selectedQuestionId")
            )
        }

        val theme = try {
            BrandThemeMode.valueOf(o.optString("themeMode", BrandThemeMode.SYSTEM.name))
        } catch (_: Exception) {
            BrandThemeMode.SYSTEM
        }

        return AppState(
            onboarded = o.optBoolean("onboarded", false),
            arabic = o.optBoolean("arabic", true),
            themeMode = theme,
            profile = profile,
            directory = directory,
            messages = messages,
            publishedAnswers = published,
            notifications = notifications,
            blockedHandles = blocked,
            liveSessions = sessions,
            server = server,
            dailyPromptDismissed = o.optBoolean("dailyPromptDismissed", false)
        )
    }

    companion object {
        private const val KEY_STATE = "state_json"
    }
}

/**
 * Lightweight, zero-extra-dependency HTTP client for TellMeToo worker-d1 API.
 * Used when the user configures a live server URL in Settings.
 */
internal object TellMeTooHttpClient {
    data class HttpResult(val ok: Boolean, val status: Int, val body: JSONObject?, val error: String? = null)

    private fun normalizeBase(baseUrl: String): String = baseUrl.trim().trimEnd('/')

    private fun request(
        baseUrl: String,
        method: String,
        path: String,
        bearerToken: String = "",
        payload: JSONObject? = null
    ): HttpResult {
        val cleanBase = normalizeBase(baseUrl)
        if (!cleanBase.startsWith("https://") && !cleanBase.startsWith("http://")) {
            return HttpResult(false, 0, null, "invalid_url")
        }
        var conn: HttpURLConnection? = null
        return try {
            val url = URL("$cleanBase$path")
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = method
                connectTimeout = 7000
                readTimeout = 8000
                setRequestProperty("Accept", "application/json")
                if (bearerToken.isNotBlank()) {
                    setRequestProperty("Authorization", "Bearer ${bearerToken.trim()}")
                }
                if (method != "GET") {
                    setRequestProperty("Idempotency-Key", UUID.randomUUID().toString())
                }
                if (payload != null) {
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json; charset=utf-8")
                    OutputStreamWriter(outputStream, Charsets.UTF_8).use { it.write(payload.toString()) }
                }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.let { BufferedReader(InputStreamReader(it, Charsets.UTF_8)).use(BufferedReader::readText) }.orEmpty()
            val json = try { if (text.isNotBlank()) JSONObject(text) else null } catch (_: Exception) { null }
            HttpResult(code in 200..299, code, json, json?.optString("error"))
        } catch (e: Exception) {
            HttpResult(false, 0, null, e.javaClass.simpleName)
        } finally {
            conn?.disconnect()
        }
    }

    fun checkHealth(config: ServerConfig): HttpResult =
        request(config.baseUrl, "GET", "/v1/health", config.bearerToken)

    fun fetchProfile(config: ServerConfig, username: String): HttpResult =
        request(config.baseUrl, "GET", "/v1/profiles/${username.trim().lowercase()}", config.bearerToken)

    fun joinRandomChat(config: ServerConfig): HttpResult =
        request(config.baseUrl, "POST", "/v1/random-chat/join", config.bearerToken, JSONObject())

    fun pollRandomChat(config: ServerConfig): HttpResult =
        request(config.baseUrl, "GET", "/v1/random-chat/session", config.bearerToken)

    fun sendRandomChatMessage(config: ServerConfig, text: String): HttpResult =
        request(config.baseUrl, "POST", "/v1/random-chat/messages", config.bearerToken, JSONObject().put("text", text))

    fun leaveRandomChat(config: ServerConfig): HttpResult =
        request(config.baseUrl, "POST", "/v1/random-chat/leave", config.bearerToken, JSONObject())

    fun reportRandomChat(config: ServerConfig, reason: String): HttpResult =
        request(config.baseUrl, "POST", "/v1/random-chat/report", config.bearerToken, JSONObject().put("reason", reason))

    fun fetchPrivateReplies(config: ServerConfig, questionId: String): HttpResult =
        request(config.baseUrl, "GET", "/v1/questions/${questionId.trim()}/private-replies", config.bearerToken)

    fun sendPrivateReply(config: ServerConfig, questionId: String, text: String): HttpResult =
        request(config.baseUrl, "POST", "/v1/questions/${questionId.trim()}/private-reply", config.bearerToken, JSONObject().put("text", text))

    fun fetchNotifications(config: ServerConfig): HttpResult =
        request(config.baseUrl, "GET", "/v1/notifications", config.bearerToken)

    fun markNotificationsRead(config: ServerConfig, id: String? = null): HttpResult =
        request(config.baseUrl, "POST", "/v1/notifications/read", config.bearerToken, JSONObject().apply { if (!id.isNullOrBlank()) put("id", id) })

    fun fetchSentHistory(config: ServerConfig, limit: Int = 20): HttpResult =
        request(config.baseUrl, "GET", "/v1/me/sent?limit=$limit", config.bearerToken)
}
