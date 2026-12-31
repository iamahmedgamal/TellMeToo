package com.tellmetoo.app

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.*
import java.util.concurrent.TimeUnit

/**
 * Looks for new messages every 15 minutes (the shortest Android allows) and shows one notification.
 * It needs no Firebase messaging: it asks the same server the app uses, with the same session.
 */
class Checker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        Api.init(applicationContext)
        if (Api.token == null) return Result.success()
        val me = try { Api.me(background = true) } catch (e: Fail) { return if (e.code == "offline" || e.status >= 500) Result.retry() else Result.success() }
        // A message is news if it is newer than the last one told about, even when the unread count did not move.
        val told = Api.store.getLong("lastMessage", 0)
        if (me.newest > told) { Api.store.edit().putLong("lastMessage", me.newest).apply(); message(applicationContext, me) }
        // By the time of the newest one, not by the count: the count starts again each time Activity is read.
        val liked = me.likedAt > Api.store.getLong("toldLike", 0)
        val followed = me.followedAt > Api.store.getLong("toldFollow", 0)
        Api.store.edit().putLong("toldLike", maxOf(me.likedAt, Api.store.getLong("toldLike", 0))).putLong("toldFollow", maxOf(me.followedAt, Api.store.getLong("toldFollow", 0))).apply()
        Api.store.edit().putInt("unread", me.unread).apply(); Unread.update(applicationContext, me.unread)
        // A reply to something sent from this phone. The server tells it once, so only ask when it can be shown.
        val phone = Api.store.getString("fcm", null)
        if (phone != null && allowed(applicationContext) && Api.sent().isNotEmpty()) runCatching {
            val got = Api.call("POST", "/reply-news", org.json.JSONObject().put("fcm", phone), background = true).optJSONArray("items").objects()
            if (got.isNotEmpty()) {
                // Who replied, when there is only one to name.
                val who = if (got.size == 1) runCatching { Api.receipt(got[0].getString("path").removePrefix("/r/")).optString("name") }.getOrNull()?.takeIf { it.isNotBlank() } else null
                channel(applicationContext, "replies", t("ردود على رسايلك", "Replies to your messages"))
                show(applicationContext, 4, "replies", "TellMeToo", who?.let { t("$it رد على رسالتك", "$it replied to your message") } ?: t("وصلك رد على رسالتك", "You got a reply to your message"), "/sent")
            }
        }
        // Likes and new followers, as a count: who did it stays private, as in the app.
        if (activityOn && (liked || followed)) activity(applicationContext, me, liked, followed)
        // Announcements from the TellMeToo team, to everyone or to this person.
        if (newsOn && me.notices > 0) runCatching {
            val last = Api.store.getLong("lastNotice", 0)
            Api.call("GET", "/notices", background = true).optJSONArray("items").objects().filter { !it.optBoolean("seen") && it.getLong("id") > last }.take(3).forEach { n ->
                news(applicationContext, n.getLong("id"), n.optString("title").ifBlank { "TellMeToo" }, n.optString("text"), n.str("link"))
                Api.store.edit().putLong("lastNotice", maxOf(Api.store.getLong("lastNotice", 0), n.getLong("id"))).apply()
            }
        }
        // In the evening, once, if today hasn't counted yet and there is a streak to lose.
        val hour = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
        val day = java.time.LocalDate.now().toString()
        if (streakOn && me.streak > 0 && !me.streakToday && hour in 19..22 && Api.store.getString("streakReminded", "") != day) {
            Api.store.edit().putString("streakReminded", day).apply()
            channel(applicationContext, "streak", t("أيامك ورا بعض", "Your streak"))
            show(applicationContext, 3, "streak", t("متضيّعش ${num(me.streak.toLong())} يوم", "Keep your ${me.streak}-day streak"), t("رد على سؤال واحد النهارده عشان أيامك ورا بعض تكمل.", "Answer one question today to keep it going."), "/messages")
        }
        return Result.success()
    }

    companion object {
        private const val CHANNEL = "messages"

        fun allowed(context: Context) = Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

        val on get() = Api.store.getBoolean("notify", false)
        val activityOn get() = Api.store.getBoolean("notifyActivity", true)
        val newsOn get() = Api.store.getBoolean("notifyNews", true)
        val streakOn get() = Api.store.getBoolean("notifyStreak", true)
        fun setStreak(v: Boolean) = Api.store.edit().putBoolean("notifyStreak", v).apply()
        fun setActivity(v: Boolean) = Api.store.edit().putBoolean("notifyActivity", v).apply()
        fun setNews(v: Boolean) = Api.store.edit().putBoolean("notifyNews", v).apply()

        fun set(context: Context, enabled: Boolean) {
            Api.store.edit().putBoolean("notify", enabled).apply()
            val wm = WorkManager.getInstance(context)
            if (!enabled) { wm.cancelUniqueWork("check"); Phone.forget(); return }
            Phone.register(context)
            val work = PeriodicWorkRequestBuilder<Checker>(15, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build()
            wm.enqueueUniquePeriodicWork("check", ExistingPeriodicWorkPolicy.KEEP, work)
        }

        /** Called whenever the app shows the inbox, so messages already seen don't notify again. */
        fun seen(context: Context, unread: Int, newest: Long) {
            Api.store.edit().putInt("unread", unread).putLong("lastMessage", maxOf(newest, Api.store.getLong("lastMessage", 0))).apply(); Unread.update(context, unread)
            NotificationManagerCompat.from(context).cancel(1)
        }

        private fun channel(context: Context, id: String, name: String) =
            context.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(id, name, NotificationManager.IMPORTANCE_DEFAULT))
        private fun show(context: Context, id: Int, channel: String, title: String, text: String, link: String? = null) {
            if (!allowed(context)) return
            val go = Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP).apply { link?.let { data = android.net.Uri.parse("https://${BuildConfig.API_HOST}$it") } }
            val open = PendingIntent.getActivity(context, id, go, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            val note = NotificationCompat.Builder(context, channel).setSmallIcon(R.drawable.notification).setContentTitle(title)
                .setContentText(text).setStyle(NotificationCompat.BigTextStyle().bigText(text)).setContentIntent(open).setAutoCancel(true).setColor(0xFFFFC815.toInt()).build()
            try { NotificationManagerCompat.from(context).notify(id, note) } catch (_: SecurityException) {}
        }
        // Says which it was, and opens it: the liked answer, or Activity.
        private fun activity(context: Context, me: Me, liked: Boolean, followed: Boolean) {
            channel(context, "activity", t("لايكات ومتابعين", "Likes and followers"))
            val by = me.likedBy
            val likes = if (by != null) (if (me.newLikes == 1) t("لايك من $by على ردك", "$by liked your answer") else t("لايك من $by و${num(me.newLikes - 1L)} كمان على ردودك", "$by and ${me.newLikes - 1} more liked your answers"))
                else if (me.newLikes == 1) t("حد عمل لايك على ردك", "Someone liked your answer") else t("${num(me.newLikes.toLong())} لايكات جديدة على ردودك", "${me.newLikes} new likes on your answers")
            val follows = if (me.newFollows == 1) t("متابع جديد بدأ يتابعك", "You have a new follower") else t("${num(me.newFollows.toLong())} متابعين جداد", "${me.newFollows} new followers")
            val text = if (liked && followed) likes + t("، و", ", and ") + follows else if (liked) likes else follows
            show(context, 2, "activity", "TellMeToo", text, if (liked && !followed && me.likedAnswer > 0) "/a/${me.likedAnswer}" else "/activity")
        }
        private fun news(context: Context, id: Long, title: String, text: String, link: String?) {
            channel(context, "news", t("أخبار من TellMeToo", "News from TellMeToo"))
            show(context, 1000 + (id % 100000).toInt(), "news", title, text, link)
        }

        // Who it is from (a name only when they sent it with their name), never what it says. One opens itself.
        private fun message(context: Context, me: Me) {
            channel(context, CHANNEL, t("رسايل جديدة", "New messages"))
            val n = me.unread
            val text = if (n > 1) t("عندك ${num(n.toLong())} رسايل جديدة مستنية ردك", "$n new messages are waiting for you")
                else me.newestFrom?.let { t("رسالة جديدة من $it", "New message from $it") } ?: t("وصلك سؤال جديد من مجهول", "New anonymous question")
            show(context, 1, CHANNEL, "TellMeToo", text, if (n > 1) "/messages" else "/m/${me.newest}")
        }
    }
}
