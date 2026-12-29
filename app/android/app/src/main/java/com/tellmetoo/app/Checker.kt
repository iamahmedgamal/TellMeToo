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
        val me = try { Api.me() } catch (e: Fail) { return if (e.code == "offline" || e.status >= 500) Result.retry() else Result.success() }
        val seen = Api.store.getInt("seen", 0)
        Api.store.edit().putInt("seen", me.unread).apply()
        if (me.unread > seen) notify(applicationContext, me.unread)
        return Result.success()
    }

    companion object {
        private const val CHANNEL = "messages"

        fun allowed(context: Context) = Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

        val on get() = Api.store.getBoolean("notify", false)

        fun set(context: Context, enabled: Boolean) {
            Api.store.edit().putBoolean("notify", enabled).apply()
            val wm = WorkManager.getInstance(context)
            if (!enabled) { wm.cancelUniqueWork("check"); return }
            val work = PeriodicWorkRequestBuilder<Checker>(15, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build()
            wm.enqueueUniquePeriodicWork("check", ExistingPeriodicWorkPolicy.KEEP, work)
        }

        /** Called whenever the app shows the inbox, so messages already seen don't notify again. */
        fun seen(context: Context, unread: Int) {
            Api.store.edit().putInt("seen", unread).apply()
            NotificationManagerCompat.from(context).cancel(1)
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
