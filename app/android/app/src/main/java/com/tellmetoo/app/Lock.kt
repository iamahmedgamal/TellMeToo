package com.tellmetoo.app

import android.content.Context
import android.os.SystemClock
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import com.google.android.play.core.review.ReviewManagerFactory
import com.google.android.play.core.ktx.launchReview
import com.google.android.play.core.ktx.requestReview

/** An optional lock: off until the owner turns it on in settings. Fingerprint, face or the phone's own PIN. */
object AppLock {
    private const val AWAY = 60_000L
    var on: Boolean
        get() = Api.store.getBoolean("lock", false) && Api.on("appLock")
        set(v) { Api.store.edit().putBoolean("lock", v).apply(); if (!v) locked = false }
    var locked by mutableStateOf(false)
    private var left = 0L
    fun start() { if (on) locked = true }
    fun away() { left = SystemClock.elapsedRealtime() }
    // Staff can switch the lock off for everyone: a locked app then just opens.
    val shown get() = Api.on("appLock")
    fun back() { if (on && left > 0 && SystemClock.elapsedRealtime() - left > AWAY) locked = true }
    fun can(context: Context) = BiometricManager.from(context).canAuthenticate(BIOMETRIC_WEAK or DEVICE_CREDENTIAL) == BiometricManager.BIOMETRIC_SUCCESS
    fun ask(activity: FragmentActivity, done: (Boolean) -> Unit) {
        val prompt = BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) { done(true) }
            override fun onAuthenticationError(code: Int, msg: CharSequence) { done(false) }
        })
        prompt.authenticate(BiometricPrompt.PromptInfo.Builder().setTitle(t("افتح TellMeToo", "Unlock TellMeToo"))
            .setAllowedAuthenticators(BIOMETRIC_WEAK or DEVICE_CREDENTIAL).build())
    }
}

@Composable
fun LockScreen() {
    val l = look
    val activity = LocalContext.current as FragmentActivity
    LaunchedEffect(Unit) { AppLock.ask(activity) { if (it) AppLock.locked = false } }
    Column(Modifier.fillMaxSize().background(l.poster).safeDrawingPadding().padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        Mark(88.dp)
        Text(t("TellMeToo مقفول", "TellMeToo is locked"), style = big, color = l.posterInk, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 24.dp, bottom = 8.dp))
        Text(t("افتحه ببصمتك أو برقم الموبايل السري.", "Unlock with your fingerprint or your phone’s PIN."), color = l.posterText, textAlign = TextAlign.Center)
        Btn(t("افتح", "Unlock"), { AppLock.ask(activity) { if (it) AppLock.locked = false } }, modifier = Modifier.padding(top = 24.dp))
    }
}

/** Asks Google Play for a rating once, after someone has really used the app: a week in and a few replies published. */
object Rating {
    suspend fun maybe(activity: FragmentActivity, me: Me) {
        val s = Api.store
        val first = s.getLong("firstOpen", 0L).takeIf { it > 0 } ?: System.currentTimeMillis().also { s.edit().putLong("firstOpen", it).apply() }
        if (!Api.on("ratePrompt") || s.getBoolean("rated", false) || me.answers < 3 || System.currentTimeMillis() - first < 7 * 86_400_000L) return
        s.edit().putBoolean("rated", true).apply()
        runCatching { val m = ReviewManagerFactory.create(activity); m.launchReview(activity, m.requestReview()) }
    }
}
