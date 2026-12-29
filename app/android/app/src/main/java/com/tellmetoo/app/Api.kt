package com.tellmetoo.app

import android.content.Context
import android.content.SharedPreferences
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
) {
    val link get() = "${BuildConfig.API_HOST}/$handle"
    val ask get() = prompt.ifBlank { t("قولّي اللي في بالك بصراحة", "Tell me what you really think") }

    companion object {
        fun of(j: JSONObject) = Me(
            j.getString("handle"), j.getString("name"), j.optString("prompt"), j.optString("theme", "yellow"),
            j.optBoolean("paused"), j.optJSONArray("hiddenWords").strings(), j.optInt("unread"), j.optBoolean("admin"), j.optInt("followers"),
        )
    }
}

data class Message(
    val id: Long, val text: String, val read: Boolean, val at: Long,
    val reply: String?, val public: Boolean, val filtered: Boolean,
) {
    companion object {
        fun of(j: JSONObject) = Message(
            j.getLong("id"), j.getString("text"), j.optBoolean("read"), j.getLong("at"),
            j.optString("reply").takeIf { !j.isNull("reply") && it.isNotEmpty() }, j.optBoolean("public"), j.optBoolean("filtered"),
        )
    }
}

data class Answer(val id: Long, val handle: String, val name: String, val text: String, val reply: String, val at: Long)
data class Followed(val handle: String, val name: String, val prompt: String)

data class Page(val items: List<Message>, val next: Long?, val filtered: Int)

fun JSONArray?.strings(): List<String> = if (this == null) emptyList() else List(length()) { getString(it) }

/** Talks to the TellMeToo server. The session is a bearer token kept in the app's private storage. */
object Api {
    private val http = OkHttpClient.Builder().callTimeout(30, TimeUnit.SECONDS).build()
    private val JSON = "application/json".toMediaType()
    private lateinit var prefs: SharedPreferences
    /** Tests point this at a local server. */
    var base = "https://${BuildConfig.API_HOST}"

    fun init(context: Context) {
        if (::prefs.isInitialized) return
        prefs = context.applicationContext.getSharedPreferences("tellmetoo", Context.MODE_PRIVATE)
        if (prefs.contains("ar")) Lang.ar = prefs.getBoolean("ar", true)
    }

    var token: String?
        get() = prefs.getString("token", null)
        set(v) = prefs.edit().apply { if (v == null) remove("token") else putString("token", v) }.apply()

    val store: SharedPreferences get() = prefs

    suspend fun call(method: String, path: String, body: JSONObject? = null): JSONObject = withContext(Dispatchers.IO) {
        val req = Request.Builder().url("$base/api$path")
            .method(method, if (method == "GET") null else (body ?: JSONObject()).toString().toRequestBody(JSON))
            .header("Accept", "application/json")
            .apply { token?.let { header("Authorization", "Bearer $it") } }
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

    suspend fun me() = Me.of(call("GET", "/me"))
    suspend fun update(vararg pairs: Pair<String, Any>) = Me.of(call("PATCH", "/me", JSONObject().apply { pairs.forEach { (k, v) -> put(k, if (v is List<*>) JSONArray(v) else v) } }))
    suspend fun messages(box: String, before: Long? = null): Page {
        val j = call("GET", "/messages?box=$box" + (before?.let { "&before=$it" } ?: ""))
        val items = j.getJSONArray("items")
        return Page(List(items.length()) { Message.of(items.getJSONObject(it)) }, if (j.isNull("next")) null else j.getLong("next"), j.optInt("filtered"))
    }
    /** Returns the changed message, or null when it no longer exists (deleted, blocked, reported). */
    suspend fun act(id: Long, action: String, body: JSONObject = JSONObject()): Message? =
        call("POST", "/messages/$id/$action", body).let { if (it.has("id")) Message.of(it) else null }
    suspend fun feed(before: Long? = null): Pair<List<Answer>, Long?> {
        val j = call("GET", "/feed" + (before?.let { "?before=$it" } ?: ""))
        val a = j.getJSONArray("items")
        return List(a.length()) { a.getJSONObject(it).let { x -> Answer(x.getLong("id"), x.getString("handle"), x.getString("name"), x.getString("text"), x.getString("reply"), x.getLong("at")) } } to
            (if (j.isNull("next")) null else j.getLong("next"))
    }
    suspend fun following(): List<Followed> {
        val a = call("GET", "/following").getJSONArray("items")
        return List(a.length()) { a.getJSONObject(it).let { x -> Followed(x.getString("handle"), x.getString("name"), x.optString("prompt")) } }
    }
    suspend fun unfollow(handle: String) { call("DELETE", "/follow/$handle") }
    suspend fun free(handle: String) = call("GET", "/handle/$handle").optBoolean("free")
    suspend fun logout() { runCatching { call("POST", "/logout") }; token = null }
}
