package com.tellmetoo.app

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

data class Me(
    val handle: String, val name: String, val prompt: String, val theme: String,
    val paused: Boolean, val hiddenWords: List<String>, val unread: Int, val admin: Boolean, val followers: Int = 0,
    val avatar: String? = null, val verified: Boolean = false, val plus: Boolean = false,
    val bio: String = "", val following: Int = 0, val answers: Int = 0, val likes: Int = 0, val warning: JSONObject? = null, val activity: Int = 0, val notices: Int = 0,
    val streak: Int = 0, val streakToday: Boolean = false, val namedOnly: Boolean = false, val welcome: Boolean = false, val likesSort: Boolean = true,
    val badges: List<Badge> = emptyList(), val week: Boolean = false, val support: Int = 0,
    val official: Boolean = false, val staff: Boolean = false, val actAs: Boolean = false, val acting: Boolean = false, val avatarHeld: Boolean = false,
    val birthday: String? = null, val birthdayToday: Boolean = false, val coins: Int = 0,
    val handleNext: Long = 0, val handleFixed: Boolean = false,
    val newest: Long = 0, val newestFrom: String? = null, val likedBy: String? = null, val newLikes: Int = 0, val likedAnswer: Long = 0, val newFollows: Int = 0, val likedAt: Long = 0, val followedAt: Long = 0,
) {
    val link get() = "${BuildConfig.API_HOST}/$handle"
    val who get() = Person(handle, name, avatar, verified, plus, official, staff)
    val ask get() = prompt.ifBlank { t("قولّي اللي في بالك بصراحة", "Tell me what you really think") }

    companion object {
        fun of(j: JSONObject) = Me(
            j.getString("handle"), j.getString("name"), j.optString("prompt"), j.optString("theme", "yellow"),
            j.optBoolean("paused"), j.optJSONArray("hiddenWords").strings(), j.optInt("unread"), j.optBoolean("admin"), j.optInt("followers"),
            j.str("avatar"), j.optBoolean("verified"), j.optBoolean("plus"),
            j.optString("bio"), j.optInt("following"), j.optInt("answers"), j.optInt("likes"), j.optJSONObject("warning"), j.optInt("activity"), j.optInt("notices"),
            j.optInt("streak"), j.optBoolean("streakToday"), j.optBoolean("namedOnly"), j.optBoolean("welcome"), j.optBoolean("likesSort", true),
            j.optJSONArray("badges").objects().map { Badge.of(it) }, j.optBoolean("week"), j.optInt("support"),
            j.optBoolean("official"), j.optBoolean("staff"), j.has("actAs"), j.has("acting"), j.optBoolean("avatarHeld"),
            j.str("birthday"), j.optBoolean("birthdayToday"), j.optInt("coins"),
            j.optLong("handleNext"), j.optBoolean("handleFixed"),
            j.optJSONObject("newest")?.optLong("id") ?: 0, j.optJSONObject("newest")?.str("from"), j.str("likedBy"), j.optInt("newLikes"), j.optLong("likedAnswer"), j.optInt("newFollows"), j.optLong("likedAt"), j.optLong("followedAt"),
        )
    }
}

data class Message(
    val id: Long, val text: String, val read: Boolean, val at: Long,
    val reply: String?, val public: Boolean, val filtered: Boolean, val pic: String? = null,
    val star: Boolean = false, val from: Person? = null, val self: Boolean = false, val voice: String? = null, val secs: Int = 0, val asked: String? = null,
) {
    companion object {
        fun of(j: JSONObject) = Message(
            j.getLong("id"), j.getString("text"), j.optBoolean("read"), j.getLong("at"),
            j.str("reply"), j.optBoolean("public"), j.optBoolean("filtered"), j.str("pic"),
            j.optBoolean("star"), j.optJSONObject("from")?.let { Person.of(it) }, j.optBoolean("self"), j.str("voice"), j.optInt("secs"), j.optJSONObject("prompt")?.optString("text"),
        )
    }
}

/** Someone shown by name: their picture and marks go wherever the name goes. */
data class Person(val handle: String, val name: String, val avatar: String? = null, val verified: Boolean = false, val plus: Boolean = false, val official: Boolean = false, val staff: Boolean = false) {
    companion object { fun of(j: JSONObject) = Person(j.getString("handle"), j.getString("name"), j.str("avatar"), j.optBoolean("verified"), j.optBoolean("plus"), j.optBoolean("official"), j.optBoolean("staff")) }
}
data class Answer(val id: Long, val who: Person, val text: String, val reply: String, val pic: String?, val at: Long, val likes: Int = 0, val liked: Boolean = false, val theme: String = "yellow", val from: Person? = null,
    val voice: String? = null, val secs: Int = 0, val reactions: Map<String, Int> = emptyMap(), val reaction: String? = null, val promoted: Boolean = false) {
    val handle get() = who.handle
    companion object { fun of(x: JSONObject, who: Person = Person.of(x), theme: String = x.optString("theme", "yellow")) = Answer(x.getLong("id"), who, x.getString("text"), x.optString("reply"), x.str("pic"), x.getLong("at"), x.optInt("likes"), x.optBoolean("liked"), theme, x.optJSONObject("from")?.let { Person.of(it) },
        x.str("voice"), x.optInt("secs"), x.optJSONObject("reactions").counts(), x.str("reaction"), x.optBoolean("promoted")) }
}
/** Someone to follow, as Explore and search list them. */
data class Somebody(val who: Person, val bio: String, val theme: String, val following: Boolean, val featured: Boolean) {
    val handle get() = who.handle
    companion object { fun of(x: JSONObject) = Somebody(Person.of(x), x.optString("bio"), x.optString("theme", "yellow"), x.optBoolean("following"), x.optBoolean("featured")) }
}
/** Someone's profile: what anyone may see. Other people's follower counts stay private. */
data class Profile(
    val who: Person, val bio: String, val prompt: String, val theme: String, val paused: Boolean, val following: Boolean?, val mine: Boolean,
    val answerCount: Int, val likes: Int, val answers: List<Answer>, val next: Long?, val pinned: Answer? = null,
    val polls: List<Poll> = emptyList(), val badges: List<Badge> = emptyList(), val namedOnly: Boolean = false, val likesSort: Boolean = false,
) {
    val handle get() = who.handle
    val ask get() = prompt.ifBlank { t("قولّي اللي في بالك بصراحة", "Tell me what you really think") }
    companion object {
        fun of(j: JSONObject): Profile {
            val who = Person.of(j); val a = j.getJSONArray("answers")
            return Profile(who, j.optString("bio"), j.optString("prompt"), j.optString("theme", "yellow"), j.optBoolean("paused"),
                if (j.has("following")) j.optBoolean("following") else null, j.optBoolean("mine"), j.optInt("answerCount"), j.optInt("likes"),
                List(a.length()) { Answer.of(a.getJSONObject(it), who, j.optString("theme", "yellow")) }, if (j.isNull("next") || !j.has("next")) null else j.getLong("next"),
                j.optJSONObject("pinned")?.let { Answer.of(it, who, j.optString("theme", "yellow")) },
                j.optJSONArray("polls").objects().map { Poll.of(it) }, j.optJSONArray("badges").objects().map { Badge.of(it) }, j.optBoolean("namedOnly"), j.optBoolean("likesSort"))
        }
    }
}
fun JSONObject?.counts(): Map<String, Int> = if (this == null) emptyMap() else keys().asSequence().associateWith { optInt(it) }.filterValues { it > 0 }
data class Badge(val kind: String, val level: Int, val have: Int, val next: Int?) {
    companion object { fun of(x: JSONObject) = Badge(x.getString("kind"), x.optInt("level"), x.optInt("have"), if (x.isNull("next") || !x.has("next")) null else x.optInt("next")) }
}
data class PollOption(val text: String?, val pic: String?, val n: Int?, val pct: Int?)
data class Poll(val id: Long, val title: String, val at: Long, val closed: Boolean, val total: Int, val mine: Boolean, val voted: Int?, val options: List<PollOption>) {
    val shown get() = options.firstOrNull()?.n != null
    companion object { fun of(x: JSONObject) = Poll(x.getLong("id"), x.getString("title"), x.getLong("at"), x.optBoolean("closed"), x.optInt("total"), x.optBoolean("mine"), if (x.has("voted")) x.getInt("voted") else null,
        x.getJSONArray("options").objects().map { PollOption(it.str("text"), it.str("pic"), if (it.has("n")) it.getInt("n") else null, if (it.has("pct")) it.getInt("pct") else null) }) }
}
data class Question(val id: Long, val ar: String, val en: String, val at: Long) {
    val text get() = t(ar, en)
    companion object { fun of(x: JSONObject) = Question(x.getLong("id"), x.getString("ar"), x.getString("en"), x.getLong("at")) }
}
fun JSONArray?.objects(): List<JSONObject> = if (this == null) emptyList() else List(length()) { getJSONObject(it) }
/** One line of activity: likes on one answer, or new followers on one day. Never who. */
data class Happening(val kind: String, val n: Int, val at: Long, val id: Long?, val text: String, val new: Boolean, val who: List<Person> = emptyList()) {
    companion object { fun of(x: JSONObject) = Happening(x.getString("kind"), x.optInt("n"), x.getLong("at"), if (x.has("id")) x.getLong("id") else null, x.optString("text"), x.optBoolean("new"), x.optJSONArray("who").objects().map { Person.of(it) }) }
}
data class Followed(val who: Person, val prompt: String) { val handle get() = who.handle }

data class Page(val items: List<Message>, val next: Long?, val filtered: Int, val starred: Int = 0, val waiting: Int = 0)

fun JSONObject.str(k: String): String? = if (isNull(k)) null else optString(k).takeIf { it.isNotEmpty() }
fun JSONArray?.strings(): List<String> = if (this == null) emptyList() else List(length()) { getString(it) }

/** Talks to the TellMeToo server. The session is a bearer token kept in the app's private storage. */
object Api {
    /** The public settings from /config, asked once when the app opens. Staff can set the question of the day and pause picture uploads. */
    var config by androidx.compose.runtime.mutableStateOf<JSONObject?>(null)
    val pictures: Boolean get() = on("pictures")
    /** A feature staff can switch off from the dashboard. On until the server says otherwise. */
    fun on(feature: String): Boolean = config?.optBoolean(feature, true) ?: true
    /** For what starts closed, such as gifts: off until the server says it is open. */
    fun opened(feature: String): Boolean = config?.optBoolean(feature, false) ?: false

    /** Which phone this is, for staff when someone reports a problem. Plain ASCII, as HTTP headers need. */
    private val PHONE = "${android.os.Build.MANUFACTURER.replaceFirstChar { it.uppercase() }} ${android.os.Build.MODEL}, Android ${android.os.Build.VERSION.RELEASE}"
        .map { if (it.code in 32..126) it else '?' }.joinToString("").take(60)
    private val http = OkHttpClient.Builder().callTimeout(30, TimeUnit.SECONDS).build()
    private val JSON = "application/json".toMediaType()
    private lateinit var prefs: SharedPreferences
    /** Tests point this at a local server. */
    var base = "https://${BuildConfig.API_HOST}"

    // Google checks each build on phones in Firebase Test Lab; the server leaves those accounts out of the numbers.
    private var testLab = false

    fun init(context: Context) {
        if (::prefs.isInitialized) return
        testLab = android.provider.Settings.System.getString(context.contentResolver, "firebase.test.lab") == "true"
        prefs = context.applicationContext.getSharedPreferences("tellmetoo", Context.MODE_PRIVATE)
        if (prefs.contains("ar")) Lang.ar = prefs.getBoolean("ar", true)
    }

    var token: String?
        get() = prefs.getString("token", null)
        set(v) { prefs.edit().apply { if (v == null) remove("token") else putString("token", v) }.apply(); if (v == null) store.edit().remove("acting").apply() }

    val store: SharedPreferences get() = prefs

    suspend fun call(method: String, path: String, body: JSONObject? = null, raw: okhttp3.RequestBody? = null, device: String? = null, extra: Map<String, String> = emptyMap(), background: Boolean = false): JSONObject = withContext(Dispatchers.IO) {
        val req = Request.Builder().url("$base/api$path")
            .method(method, if (method == "GET") null else raw ?: (body ?: JSONObject()).toString().toRequestBody(JSON))
            .header("Accept", "application/json")
            .header("X-App", "${BuildConfig.VERSION_CODE} ${BuildConfig.VERSION_NAME}")
            .header("X-Phone", PHONE)
            .apply { token?.let { header("Authorization", "Bearer $it") }; if (acting && !own(method, path)) header("X-Act-As", "official"); device?.let { header("X-Device", it) }; extra.forEach { (k, v) -> header(k, v) }; if (background) header("X-Background", "1"); if (testLab) header("X-Test-Lab", "1") }
            .build()
        val res = try { http.newCall(req).execute() } catch (e: IOException) { throw Fail("offline") }
        res.use {
            val text = it.body?.string().orEmpty()
            val json = runCatching { JSONObject(text) }.getOrElse { JSONObject() }
            if (!it.isSuccessful) {
                if (it.code == 401) token = null
                throw Fail(json.optString("error", "server"), it.code)
            }
            json
        }
    }

    /** Staff allowed to speak as the official account switch here; the server checks every call. */
    var acting: Boolean
        get() = store.getBoolean("acting", false)
        set(v) { store.edit().putBoolean("acting", v).apply() }
    private fun own(method: String, path: String) = Regex("^/(push|logout|me/export)$").matches(path) || (path == "/me" && method == "DELETE")
    suspend fun me(background: Boolean = false) = Me.of(call("GET", "/me", background = background))
    suspend fun update(vararg pairs: Pair<String, Any>) = Me.of(call("PATCH", "/me", JSONObject().apply { pairs.forEach { (k, v) -> put(k, if (v is List<*>) JSONArray(v) else v) } }))
    suspend fun messages(box: String, before: Long? = null, from: String = "", old: Boolean = false, state: String = ""): Page {
        val j = call("GET", "/messages?box=$box" + (if (from.isNotEmpty()) "&from=$from" else "") + (if (old) "&order=old" else "") + (if (state.isNotEmpty()) "&state=$state" else "") + (before?.let { "&before=$it" } ?: ""))
        val items = j.getJSONArray("items")
        return Page(List(items.length()) { Message.of(items.getJSONObject(it)) }, if (j.isNull("next")) null else j.getLong("next"), j.optInt("filtered"), j.optInt("starred"), j.optInt("waiting"))
    }
    /** Returns the changed message, or null when it no longer exists (deleted, blocked, reported). */
    suspend fun act(id: Long, action: String, body: JSONObject = JSONObject()): Message? =
        call("POST", "/messages/$id/$action", body).let { if (it.has("id")) Message.of(it) else null }
    /** Home: answers from the people you follow, the next page, and pages to follow when you follow few. */
    suspend fun feed(before: Long? = null): Triple<List<Answer>, Long?, List<Somebody>> {
        val j = call("GET", "/feed" + (before?.let { "?before=$it" } ?: ""))
        return Triple(j.getJSONArray("items").objects().map { Answer.of(it) }, if (j.isNull("next")) null else j.getLong("next"), j.optJSONArray("people").objects().map { Somebody.of(it) })
    }
    suspend fun activity() = call("GET", "/activity").optJSONArray("items").objects().map { Happening.of(it) }
    suspend fun seen() { call("POST", "/activity/seen") }
    /** One published answer, and whether it is your own. */
    suspend fun answer(id: Long): Pair<Answer, Boolean> = call("GET", "/a/$id").let { Answer.of(it) to it.optBoolean("mine") }
    suspend fun reportAnswer(id: Long, reason: String) { call("POST", "/answers/$id/report", JSONObject().put("reason", reason)) }
    suspend fun pin(id: Long, on: Boolean) { call(if (on) "POST" else "DELETE", "/answers/$id/pin") }
    suspend fun unpublish(id: Long) { call("POST", "/messages/$id/unpublish") }
    suspend fun following(): List<Followed> {
        val a = call("GET", "/following").getJSONArray("items")
        return List(a.length()) { a.getJSONObject(it).let { x -> Followed(Person.of(x), x.optString("prompt")) } }
    }
    suspend fun unfollow(handle: String) { call("DELETE", "/follow/$handle") }
    suspend fun follow(handle: String, on: Boolean) { call(if (on) "POST" else "DELETE", "/follow/$handle") }
    suspend fun streak(): JSONObject = call("GET", "/streak")
    suspend fun mendStreak() { call("POST", "/streak/restore") }
    suspend fun claimPlus(token: String) { call("POST", "/plus/play", JSONObject().put("token", token)) }
    suspend fun wallet(): JSONObject = call("GET", "/gifts")
    suspend fun gift(answer: Long, kind: String): Int = call("POST", "/answers/$answer/gift", JSONObject().put("kind", kind)).optInt("coins")
    suspend fun boost(answer: Long, hours: Int) { call("POST", "/boosts", JSONObject().put("answer", answer).put("hours", hours)) }
    suspend fun like(id: Long, on: Boolean): Pair<Boolean, Int> = call(if (on) "POST" else "DELETE", "/answers/$id/like").let { it.optBoolean("liked") to it.optInt("likes") }
    /** [next] is a time when newest first, and a page number when sorted by likes. */
    suspend fun profile(handle: String, next: Long? = null, byLikes: Boolean = false) =
        Profile.of(call("GET", "/p/$handle" + if (byLikes) "?sort=likes" + (next?.let { "&page=$it" } ?: "") else next?.let { "?before=$it" } ?: ""))
    /** Who liked your answer, and how many likes are only a number. */
    suspend fun likers(id: Long): Pair<List<Person>, Int> { val j = call("GET", "/answers/$id/likes"); return j.optJSONArray("items").objects().map { Person.of(it) } to j.optInt("others") }
    suspend fun pass(id: Long) { call("POST", "/answers/$id/pass", JSONObject()) }
    /** Explore: answers for a tab, the next page, and pages to follow on the first page. */
    suspend fun explore(tab: String, range: String = "week", next: Long? = null): Triple<List<Answer>, Long?, List<Somebody>> {
        val q = "/explore?tab=$tab" + (if (tab == "top") "&range=$range" else "") + (next?.let { if (tab == "top") "&page=$it" else "&before=$it" } ?: "")
        val j = call("GET", q)
        return Triple(j.optJSONArray("items").objects().map { Answer.of(it) }, if (j.isNull("next")) null else j.optLong("next"), j.optJSONArray("people").objects().map { Somebody.of(it) })
    }
    suspend fun search(q: String) = call("GET", "/search?q=" + java.net.URLEncoder.encode(q, "UTF-8")).optJSONArray("items").objects().map { Somebody.of(it) }
    /** Writes to someone without a name. The device id lets the owner block a sender without learning who it is. */
    /** Sends a message; returns whether to show the care note, and the receipt that can still undo it for a few seconds. */
    suspend fun ask(handle: String, text: String, named: Boolean = false, prompt: Long? = null): Pair<Boolean, String> {
        val receipt = randomId()
        val r = call("POST", "/p/$handle", JSONObject().put("text", text).put("receipt", receipt).apply { if (named) put("named", true); if (prompt != null) put("prompt", prompt) }, device = device())
        store.edit().putString("sent", (store.getString("sent", "")!!.split(',').filter { it.isNotEmpty() }.takeLast(49) + "$handle:$receipt").joinToString(",")).apply()
        if (on("replyPush")) Phone.watch(receipt)
        return r.optBoolean("care") to receipt
    }
    suspend fun unsend(receipt: String) { call("DELETE", "/r/$receipt", JSONObject()); forgetSent(receipt) }
    /** The receipts of what was sent from this phone, newest first. They live only here: the server never ties them to an account. */
    fun sent(): List<String> = (store.getString("sent", "") ?: "").split(',').filter { it.contains(':') }.map { it.substringAfter(':') }.reversed()
    fun forgetSent(receipt: String) = store.edit().putString("sent", (store.getString("sent", "") ?: "").split(',').filter { it.isNotEmpty() && !it.endsWith(":$receipt") }.joinToString(",")).apply()
    suspend fun receipt(r: String): JSONObject = call("GET", "/r/$r")
    /** This phone's own random id. Staff see when several accounts sign in from one phone; the server hashes it apart from message senders. */
    fun device(): String = store.getString("device", null) ?: randomId().also { store.edit().putString("device", it).apply() }
    private fun randomId(): String = ByteArray(32).also { java.security.SecureRandom().nextBytes(it) }.let { android.util.Base64.encodeToString(it, android.util.Base64.URL_SAFE or android.util.Base64.NO_PADDING or android.util.Base64.NO_WRAP) }
    suspend fun understood(id: Long) { call("POST", "/me/warning/$id") }
    /** Sends a picture already shrunk by [Pics.shrink]. A profile picture returns the new [Me]; a reply picture returns its id. */
    suspend fun upload(kind: String, jpeg: ByteArray) = call("POST", "/pics/$kind", raw = jpeg.toRequestBody("image/jpeg".toMediaType()))
    /** Picture bytes; the server's own paths start with /api/pic/. */
    suspend fun bytes(path: String): ByteArray? = withContext(Dispatchers.IO) {
        runCatching { http.newCall(Request.Builder().url(base + path).build()).execute().use { if (it.isSuccessful) it.body?.bytes() else null } }.getOrNull()
    }
    suspend fun free(handle: String) = call("GET", "/handle/$handle").optBoolean("free")
    suspend fun askSelf(text: String) = Message.of(call("POST", "/me/ask", JSONObject().put("text", text)))
    suspend fun questions() = call("GET", "/questions").optJSONArray("items").objects().map { Question.of(it) }
    suspend fun moreQuestion() = Question.of(call("POST", "/questions/more").getJSONObject("item"))
    suspend fun skipQuestion(id: Long) { call("POST", "/questions/$id/skip") }
    suspend fun answerQuestion(id: Long, text: String, public: Boolean) = Message.of(call("POST", "/questions/$id/answer", JSONObject().put("lang", t("ar", "en")).put("text", text).put("public", public)))
    suspend fun vote(id: Long, choice: Int) = Poll.of(call("POST", "/polls/$id/vote", JSONObject().put("choice", choice)))
    suspend fun closePoll(id: Long) = Poll.of(call("POST", "/polls/$id/close"))
    suspend fun deletePoll(id: Long) { call("DELETE", "/polls/$id") }
    suspend fun makePoll(title: String, options: List<String>) = Poll.of(call("POST", "/polls", JSONObject().put("title", title).put("options", JSONArray(options))))
    suspend fun makePicPoll(title: String, pics: List<String>) = Poll.of(call("POST", "/polls", JSONObject().put("title", title).put("pics", JSONArray(pics))))
    suspend fun react(id: Long, kind: String?): Pair<Map<String, Int>, String?> = call("POST", "/answers/$id/react", JSONObject().put("kind", kind ?: JSONObject.NULL)).let { it.optJSONObject("reactions").counts() to it.str("reaction") }
    suspend fun uploadVoice(bytes: ByteArray, type: String, secs: Int) = call("POST", "/voices", raw = bytes.toRequestBody(type.toMediaType()), extra = mapOf("X-Seconds" to secs.toString()))
    suspend fun support() = call("GET", "/support")
    suspend fun writeSupport(text: String) = call("POST", "/support", JSONObject().put("text", text))
    suspend fun invites() = call("GET", "/invites")
    suspend fun week() = call("GET", "/week")
    suspend fun weekSeen() { call("POST", "/week/seen", JSONObject()) }
    suspend fun visitors() = call("GET", "/visitors")
    suspend fun crash(title: String, stack: String) { runCatching { call("POST", "/crash", JSONObject().put("app", "android").put("version", BuildConfig.VERSION_CODE).put("title", title.take(200)).put("stack", stack.take(8000)).put("os", "Android ${android.os.Build.VERSION.RELEASE}").put("device", "${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}".take(60))) } }
    suspend fun logout() { runCatching { call("POST", "/logout", JSONObject().apply { Phone.endpoint?.let { put("endpoint", it) } }) }; store.edit().remove("fcm").remove("sent").apply(); token = null }
}
