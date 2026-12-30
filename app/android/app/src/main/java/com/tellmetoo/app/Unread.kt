package com.tellmetoo.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

/** The home-screen widget: how many messages are waiting. It shows a number only, never what they say. */
class Unread : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        Api.init(context)
        ids.forEach { manager.updateAppWidget(it, views(context, Api.store.getInt("unread", 0))) }
    }
    companion object {
        private fun views(context: Context, n: Int) = RemoteViews(context.packageName, R.layout.widget_unread).apply {
            val ar = Api.store.getBoolean("ar", true)
            setTextViewText(R.id.count, "$n")
            setTextViewText(R.id.label, when {
                n == 0 -> if (ar) "مفيش رسايل جديدة" else "No new messages"
                n == 1 -> if (ar) "رسالة جديدة" else "new message"
                else -> if (ar) "رسايل جديدة" else "new messages"
            })
            val open = PendingIntent.getActivity(context, 7, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
            setOnClickPendingIntent(R.id.widget, open)
        }
        /** Called whenever the app or the background check learns the count. */
        fun update(context: Context, n: Int) {
            val m = AppWidgetManager.getInstance(context)
            val ids = m.getAppWidgetIds(ComponentName(context, Unread::class.java))
            if (ids.isNotEmpty()) ids.forEach { m.updateAppWidget(it, views(context, n)) }
        }
    }
}
