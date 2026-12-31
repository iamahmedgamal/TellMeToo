package com.tellmetoo.app

import androidx.compose.animation.togetherWith
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.LifecycleResumeEffect

class MainActivity : androidx.fragment.app.FragmentActivity() {
    override fun onCreate(state: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.auto(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT))
        super.onCreate(state)
        Api.init(this)
        TextSize.load(this)
        Crashes.install(this)
        appContext = applicationContext
        Phone.register(this)
        if (state == null) AppLock.start()
        opened(intent)
        if (Api.token != null) Store.restore(applicationContext)
        setContent { Root() }
    }
    override fun onStop() { super.onStop(); AppLock.away() }
    override fun onStart() { super.onStart(); AppLock.back() }
    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); opened(intent) }
    // Shared links and notifications open the right place: an answer, Activity, Explore or someone's page.
    private fun opened(intent: Intent?) {
        val path = intent?.data?.path ?: return
        Regex("^/a/(\\d+)/?$").find(path)?.let { Links.answer = it.groupValues[1].toLong(); return }
        Regex("^/m/(\\d+)/?$").find(path)?.let { Links.message = it.groupValues[1].toLong(); Links.place = "messages"; return }
        when (path.trimEnd('/')) { "/messages" -> Links.place = "messages"; "/activity" -> Links.place = "activity"; "/explore" -> Links.place = "explore"; "/feed" -> Links.place = "home"; "/support" -> Links.support = true; "/sent" -> Links.sent = true; "", "/" -> {}
            else -> Regex("^/([a-z0-9][a-z0-9_.]{1,22}[a-z0-9])$").find(path.trimEnd('/').lowercase())?.let { Links.place = "@" + it.groupValues[1] } }
    }
}

fun openSite(context: android.content.Context, path: String) =
    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(Api.base + path)))

fun setLang(ar: Boolean) { Lang.ar = ar; Api.store.edit().putBoolean("ar", ar).apply() }

private enum class Screen { Loading, Offline, Start, Home, Settings, Following, Support, Sent }

@Composable
fun Root() {
    var mode by remember { mutableStateOf(Api.store.getString("mode", "light")!!) }
    val dark = when (mode) { "dark" -> true; "light" -> false; else -> isSystemInDarkTheme() }
    var me by remember { mutableStateOf<Me?>(null) }
    var screen by remember { mutableStateOf(if (Api.token == null) Screen.Start else Screen.Loading) }
    var tries by remember { mutableIntStateOf(0) }

    LaunchedEffect(tries) {
        if (screen != Screen.Loading && screen != Screen.Offline) return@LaunchedEffect
        screen = try { me = Api.me(); Screen.Home } catch (e: Fail) { if (Api.token == null) Screen.Start else Screen.Offline }
    }
    // Coming back to the app refreshes the account, and sends you to sign in if the session ended.
    LifecycleResumeEffect(screen) {
        if (screen == Screen.Home || screen == Screen.Settings || screen == Screen.Following) if (Api.token == null) { me = null; screen = Screen.Start }
        onPauseOrDispose {}
    }

    // A tapped "we replied to you" notification.
    LaunchedEffect(Links.support, screen) { if (Links.support && screen == Screen.Home) { Links.support = false; screen = Screen.Support } }

    // Messages sent from this phone, opened from the inbox or a "you got a reply" notification.
    LaunchedEffect(Links.sent, screen) { if (Links.sent && screen == Screen.Home) { Links.sent = false; screen = Screen.Sent } }

    // A message from the team to everyone, set from the dashboard.
    var notice by remember { mutableStateOf<Pair<String, String>?>(null) }
    LaunchedEffect(Unit) { notice = runCatching { Api.call("GET", "/config").also { Api.config = it; Api.store.edit().putBoolean("widgetOn", it.optBoolean("widget", true)).apply(); Unread.update(appContext ?: return@also, Api.store.getInt("unread", 0)) }.optJSONObject("notice")?.let { it.optString("ar") to it.optString("en") } }.getOrNull() }
    val l = Look(dark, COLORS[me?.theme] ?: Yellow)
    val view = LocalView.current
    val context = LocalContext.current
    // The top of the start and home screens is the coloured poster, which is light, unless the app is dark.
    SideEffect {
        val w = (context as ComponentActivity).window
        WindowCompat.getInsetsController(w, view).apply { isAppearanceLightStatusBars = !dark; isAppearanceLightNavigationBars = !dark }
    }
    MaterialTheme(colorScheme = if (dark) darkColorScheme(primary = l.c, surface = l.paper, background = l.page) else lightColorScheme(primary = Color.Black, surface = l.paper, background = l.page)) {
        val d = androidx.compose.ui.platform.LocalDensity.current
        CompositionLocalProvider(LocalLook provides l, LocalLayoutDirection provides if (Lang.ar) LayoutDirection.Rtl else LayoutDirection.Ltr,
            androidx.compose.ui.platform.LocalDensity provides androidx.compose.ui.unit.Density(d.density, d.fontScale * TextSize.scale)) {
            Ink(l.ink) {
                Column(Modifier.fillMaxSize()) {
                notice?.let { (ar, en) -> Text(t(ar.ifBlank { en }, en.ifBlank { ar }), style = strong, color = l.page, modifier = Modifier.fillMaxWidth().background(l.ink).statusBarsPadding().padding(horizontal = 22.dp, vertical = 10.dp)) }
                Box(Modifier.fillMaxSize().then(if (notice != null) Modifier.consumeWindowInsets(WindowInsets.statusBars) else Modifier).background(if (screen == Screen.Start || screen == Screen.Loading) l.poster else l.page)) {
                    // Moving between screens fades, never jumps.
                    androidx.compose.animation.AnimatedContent(screen, transitionSpec = { androidx.compose.animation.fadeIn(androidx.compose.animation.core.tween(220)) togetherWith androidx.compose.animation.fadeOut(androidx.compose.animation.core.tween(120)) }, label = "screen") { shown -> when (shown) {
                        Screen.Loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Splash(l.posterInk, if (dark) l.c else Color.White) }
                        Screen.Offline -> Column(Modifier.fillMaxSize().safeDrawingPadding().padding(24.dp), verticalArrangement = Arrangement.Center) {
                            Logo(30.dp)
                            Text(t("مش قادرين نوصل للسيرفر. اتأكد من النت وجرّب تاني.", "We can’t reach TellMeToo. Check your connection and try again."), style = strong, modifier = Modifier.padding(vertical = 20.dp))
                            Btn(t("جرّب تاني", "Try again"), { screen = Screen.Loading; tries++ })
                        }
                        Screen.Start -> Start(onIn = { me = it; screen = Screen.Home })
                        Screen.Home -> me?.let { if ((Api.config?.optInt("minAndroid") ?: 0) > BuildConfig.VERSION_CODE) UpdateNeeded() else if (it.welcome) Welcome(it, mode, { m -> mode = m; Api.store.edit().putString("mode", m).apply() }, setMe = { x -> me = x }) else Shell(it, setMe = { x -> me = x }, onSettings = { screen = Screen.Settings }, onOut = { me = null; screen = Screen.Start }, onFollowing = { screen = Screen.Following }) }
                        Screen.Following -> { BackHandler { screen = Screen.Home }; Following(onBack = { screen = Screen.Home }) }
                        Screen.Settings -> me?.let {
                            BackHandler { screen = Screen.Home }
                            Settings(it, mode, setMode = { m -> mode = m; Api.store.edit().putString("mode", m).apply() }, setMe = { x -> me = x },
                                onBack = { screen = Screen.Home }, onOut = { me = null; screen = Screen.Start }, onSupport = { screen = Screen.Support })
                        }
                        Screen.Sent -> { BackHandler { screen = Screen.Home }; SentScreen(onBack = { screen = Screen.Home }) }
                        Screen.Support -> { BackHandler { screen = Screen.Settings }; SupportScreen(onBack = { screen = Screen.Settings }) }
                    } }
                }
                }
                if (AppLock.locked && AppLock.on && Api.token != null) LockScreen()
            }
        }
    }
}
