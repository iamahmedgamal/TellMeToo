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
        val seen = Api.store.getInt("seen", 0)
        val lastActivity = Api.store.getInt("seenActivity", 0)
        Api.store.edit().putInt("seen", me.unread).putInt("seenActivity", me.activity).apply()
        if (me.unread > seen) notify(applicationContext, me.unread)
        Api.store.edit().putInt("unread", me.unread).apply(); Unread.update(applicationContext, me.unread)
        // Likes and new followers, as a count: who did it stays private, as in the app.
        if (activityOn && me.activity > lastActivity) activity(applicationContext, me.activity)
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
            show(applicationContext, 3, "streak", t("متضيّعش ${num(me.streak.toLong())} يوم", "Keep your ${me.streak}-day streak"), t("رد على سؤال واحد النهارده عشان أيامك ورا بعض تكمل.", "Answer one question today to keep it going."), "/")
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
        fun seen(context: Context, unread: Int) {
            Api.store.edit().putInt("seen", unread).putInt("unread", unread).apply(); Unread.update(context, unread)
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
        private fun activity(context: Context, n: Int) {
            channel(context, "activity", t("لايكات ومتابعين", "Likes and followers"))
            show(context, 2, "activity", "TellMeToo", if (n == 1) t("في حاجة جديدة على ردودك: لايك أو متابع جديد", "Something new: a like or a new follower") else t("${num(n.toLong())} حاجات جديدة: لايكات ومتابعين", "$n new likes and followers"), "/activity")
        }
        private fun news(context: Context, id: Long, title: String, text: String, link: String?) {
            channel(context, "news", t("أخبار من TellMeToo", "News from TellMeToo"))
            show(context, 1000 + (id % 100000).toInt(), "news", title, text, link)
        }

        private fun notify(context: Context, n: Int) {
            if (!allowed(context)) return
            val nm = context.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(NotificationChannel(CHANNEL, t("رسايل جديدة", "New messages"), NotificationManager.IMPORTANCE_DEFAULT))
            val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
            val text = if (n == 1) t("وصلتك رسالة جديدة", "You have a new message") else t("عندك ${num(n.toLong())} رسايل جديدة", "You have $n new messages")
            val note = NotificationCompat.Builder(context, CHANNEL).setSmallIcon(R.drawable.notification).setContentTitle("TellMeToo")
                .setContentText(text).setContentIntent(open).setAutoCancel(true).setColor(0xFFFFC815.toInt()).build()
            try { NotificationManagerCompat.from(context).notify(1, note) } catch (_: SecurityException) {}
        }
    }
}
