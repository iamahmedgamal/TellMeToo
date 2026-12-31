package com.tellmetoo.app

import android.app.Application
import android.content.Context
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.json.JSONObject

/** Starts Firebase by hand (no google-services.json): the values are the app's public client settings, not secrets. */
class App : Application() {
    override fun onCreate() { super.onCreate(); Phone.start(this) }
}

/**
 * Real-time "you have something new". The push itself is empty: it only wakes the same check that runs every
 * 15 minutes, which asks our server. Nothing a message says, nor who sent it, passes through Google.
 */
object Phone {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    fun start(context: Context) {
        if (FirebaseApp.getApps(context).isNotEmpty()) return
        runCatching {
            FirebaseApp.initializeApp(context, FirebaseOptions.Builder()
                .setProjectId("qna-social-staging").setGcmSenderId("366345330437")
                .setApplicationId("1:366345330437:android:fd45991c7eebf31a04e16c")
                .setApiKey("AIzaSyCpZ5DuXb1x84EZ2hsSHhP86RvjYPU4wpw").build())
        }
    }
    /** Tells our server where to knock. Only while notifications are on and someone is signed in. */
    fun register(context: Context) {
        if (!Checker.on || Api.token == null) return
        runCatching { FirebaseMessaging.getInstance().token.addOnSuccessListener { t -> send(t) } }
    }
    fun send(t: String) = scope.launch {
        if (!Checker.on || Api.token == null) return@launch
        runCatching { Api.call("POST", "/push", JSONObject().put("fcm", t), background = true); Api.store.edit().putString("fcm", t).apply() }
    }
    /** Asks to be told when this one message is answered. */
    fun watch(receipt: String) {
        if (!Checker.on) return
        runCatching { FirebaseMessaging.getInstance().token.addOnSuccessListener { t -> scope.launch { runCatching { Api.call("POST", "/r/$receipt/notify", JSONObject().put("fcm", t), background = true) } } } }
    }
    fun forget() = scope.launch {
        val t = Api.store.getString("fcm", null) ?: return@launch
        runCatching { Api.call("DELETE", "/push", JSONObject().put("fcm", t), background = true) }
        Api.store.edit().remove("fcm").apply()
    }
    val endpoint get() = Api.store.getString("fcm", null)?.let { "fcm:$it" }
}

class Knock : FirebaseMessagingService() {
    override fun onNewToken(token: String) { Api.init(applicationContext); Phone.send(token) }
    override fun onMessageReceived(message: RemoteMessage) {
        WorkManager.getInstance(applicationContext).enqueueUniqueWork("knock", ExistingWorkPolicy.REPLACE,
            OneTimeWorkRequestBuilder<Checker>().setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST).build())
    }
}
