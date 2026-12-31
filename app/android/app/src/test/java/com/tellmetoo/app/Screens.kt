package com.tellmetoo.app

import androidx.compose.ui.test.assertIsSelected
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

/**
 * Runs the real screens against the local server (app/test/local.mjs) and saves pictures of them.
 * gradle :app:testDebugUnitTest -Dtmt.server=http://127.0.0.1:8787 -Dtmt.token=<session> -Dtmt.shots=<dir>
 * Without those it does nothing, so a normal test run doesn't need a server.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w393dp-h852dp-xxhdpi")
class Screens {
    @get:Rule val rule = createComposeRule()
    private val server = System.getProperty("tmt.server")
    private val shots = File(System.getProperty("tmt.shots") ?: "build/shots")

    @Before fun setUp() {
        assumeTrue(server != null)
        Api.init(ApplicationProvider.getApplicationContext())
        Api.base = server!!
        Api.store.edit().clear().apply()
    }

    private fun open(token: Boolean, mode: String = "light", ar: Boolean = true) {
        Api.token = if (token) System.getProperty("tmt.token") else null
        Api.store.edit().putString("mode", mode).putBoolean("bellAsked", true).apply()
        Lang.ar = ar
        rule.setContent { Root() }
    }
    /** Waits for [text]; on a timeout it saves what the screen showed, so CI logs carry the picture. */
    private fun waitFor(text: String) = try { rule.waitUntil(30_000) { rule.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty() } }
        catch (e: Throwable) { runCatching { shot("x-waiting-for-" + text.hashCode().toUInt()) }; throw e }
    /** Home and the inbox are long lists: scroll the text into view before waiting for it. */
    private fun seek(text: String) {
        rule.waitUntil(30_000) { rule.onAllNodes(hasScrollToNodeAction()).fetchSemanticsNodes().isNotEmpty() && runCatching { rule.onAllNodes(hasScrollToNodeAction())[0].performScrollToNode(hasText(text, substring = true)) }.isSuccess }
        waitFor(text)
    }
    private fun shot(name: String) {
        rule.waitForIdle()
        shots.mkdirs()
        // Draws every window (the app, and a bottom sheet above it) in place, as the screen shows them.
        val g = Class.forName("android.view.WindowManagerGlobal")
        @Suppress("UNCHECKED_CAST")
        val views = g.getDeclaredField("mViews").apply { isAccessible = true }.get(g.getMethod("getInstance").invoke(null)) as List<View>
        val first = views.first()
        val bmp = Bitmap.createBitmap(first.width, first.height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        rule.runOnIdle {
            views.forEach { v -> val at = IntArray(2); v.getLocationOnScreen(at); canvas.save(); canvas.translate(at[0].toFloat(), at[1].toFloat()); v.draw(canvas); canvas.restore() }
        }
        bmp.compress(Bitmap.CompressFormat.PNG, 100, File(shots, "$name.png").outputStream())
    }

    @Test fun start() { open(false); waitFor("كمّل بحساب جوجل"); shot("1-start") }
    /** Signed in, the app opens on Home; the inbox is the Messages tab. */
    private fun messages(en: Boolean = false) {
        val tab = if (en) "Messages" else "رسايلي"
        waitFor(tab)
        // A tap made while Home is still arriving is sometimes lost, so tap until the tab is the chosen one.
        // The screen's own title says the same word, so look for the one that can be tapped.
        val button = hasText(tab) and hasClickAction()
        rule.waitUntil(30_000) { rule.onNode(button).performClick(); rule.waitForIdle(); runCatching { rule.onNode(button).assertIsSelected() }.isSuccess }
    }
    @Test fun inbox() { open(true); messages(); seek("بنجمة"); shot("2-inbox") }
    @Test fun feed() { open(true); waitFor("ناس ممكن تعجبك"); waitFor("@"); shot("2a-home") }
    @Test fun explore() { open(true); waitFor("استكشف"); rule.onNodeWithText("استكشف").performClick(); waitFor("الأشهر النهارده"); waitFor("@"); shot("2b-explore"); seek("ناس تتابعها") }
    @Test fun profile() { open(true); waitFor("بروفايلي"); rule.onNodeWithText("بروفايلي").performClick(); waitFor("الاستطلاعات"); waitFor("كشكول"); shot("2c-profile") }
    @Test fun profilePolls() { open(true); waitFor("بروفايلي"); rule.onNodeWithText("بروفايلي").performClick(); waitFor("كشكول")
        rule.onNode(hasText("الاستطلاعات", substring = true) and hasClickAction()).performClick(); waitFor("استطلاع جديد"); rule.onNodeWithText("كشكول", substring = true).assertDoesNotExist(); shot("2k-profile-polls") }
    @Test fun person() { open(true); waitFor("@"); rule.onAllNodesWithText("@", substring = true)[0].performClick(); waitFor("اسأله"); shot("2d-person")
        rule.onNodeWithText("اسأله").performClick(); waitFor("اسمك مش هيظهر"); shot("2e-ask") }
    @Test fun activity() { open(true); waitFor("ناس ممكن تعجبك"); rule.onAllNodesWithContentDescription("النشاط", substring = true)[0].performClick(); waitFor("على ردك"); shot("2f-activity") }
    @Test fun menu() { open(true); waitFor("بروفايلي"); rule.onNodeWithText("بروفايلي").performClick(); waitFor("الاستطلاعات")
        // The answers arrive after their heading, so keep scrolling until the first one is there.
        rule.waitUntil(30_000) { runCatching { rule.onNode(hasScrollToNodeAction()).performScrollToNode(hasContentDescription("اختيارات تانية")) }.isSuccess }
        rule.onAllNodesWithContentDescription("اختيارات تانية")[0].performClick(); waitFor("ثبّته في أول صفحتك"); shot("2g-menu") }
    @Test fun editProfile() { open(true); waitFor("بروفايلي"); rule.onNodeWithText("بروفايلي").performClick(); waitFor("الاستطلاعات")
        rule.onNodeWithText("عدّل البروفايل").performClick(); waitFor("اسم الصفحة (اليوزرنيم)"); shot("2j-edit-profile") }
    @Test fun answer() { Links.answer = 1; open(true); waitFor("كشكول"); shot("2h-answer") }
    @Test fun games() { open(true); messages(); waitFor("غيّر السؤال"); rule.onNodeWithText("غيّر السؤال").performClick(); waitFor("أو اختار كارت جاهز"); shot("2i-games") }
    @Test fun darkHome() { open(true, "dark"); waitFor("ناس ممكن تعجبك"); waitFor("@"); shot("6a-home-dark") }
    @Test fun darkProfile() { open(true, "dark"); waitFor("بروفايلي"); rule.onNodeWithText("بروفايلي").performClick(); waitFor("الاستطلاعات"); shot("6b-profile-dark") }
    @Test fun message() { open(true); messages(); seek("بنجمة"); seek("المدرج")
        rule.onNode(hasText("المدرج", substring = true) and hasClickAction()).performClick(); waitFor("انشر الرد"); shot("3-message") }
    @Test fun replied() { open(true); messages(); seek("بنجمة")
        // Answered messages have their own chip. The list is lazy: scroll to the message before looking for it.
        rule.onNodeWithText("رديت عليها").performClick()
        seek("شعر")
        rule.onNode(hasText("شعر", substring = true) and hasClickAction()).performClick(); waitFor("عدّل الرد"); shot("4-replied") }
    /** Settings open from the profile: a short list, then one part at a time. */
    @Test fun settings() { open(true); waitFor("بروفايلي"); rule.onNodeWithText("بروفايلي").performClick(); waitFor("الإعدادات"); rule.onNodeWithText("الإعدادات").performClick()
        waitFor("الخصوصية والأمان"); shot("5-settings"); rule.onNodeWithText("الخصوصية والأمان").performClick(); waitFor("مين يقدر يكتبلك"); shot("5b-settings-privacy")
        rule.onNodeWithText("رجوع").performClick(); waitFor("الصورة والاسم ولون صفحتك"); rule.onNodeWithText("الصورة والاسم ولون صفحتك").performClick(); waitFor("لون صفحتك"); waitFor("امسح حسابك") }
    @Test fun dark() { open(true, "dark"); messages(); seek("بنجمة"); shot("6-inbox-dark") }
    @Test fun english() { open(true, ar = false); messages(true); seek("Starred"); waitFor("Filter and sort"); shot("7-inbox-english") }
    @Test fun story() {
        val c = ApplicationProvider.getApplicationContext<android.content.Context>()
        shots.mkdirs()
        drawStory(c, "yellow", "قولّي اللي في بالك بصراحة", url = "tellmetoo.pages.dev/mona_s").compress(Bitmap.CompressFormat.PNG, 100, File(shots, "8-story.png").outputStream())
        drawStory(c, "pink", "هو إنت لسه بتكتب شعر ولا بطلت؟", note = "بطلت من ساعة ما اشتغلت، بس عندي كشكول كامل لو عايز تقرا", answer = true).compress(Bitmap.CompressFormat.PNG, 100, File(shots, "9-story-reply.png").outputStream())
        drawStory(c, "blue", "اسألني أي حاجة", url = "tellmetoo.pages.dev/omar_k").compress(Bitmap.CompressFormat.PNG, 100, File(shots, "8b-story-blue.png").outputStream())
        val pic = Bitmap.createBitmap(1200, 900, Bitmap.Config.ARGB_8888).apply { eraseColor(android.graphics.Color.rgb(200, 120, 60)) }
        drawStory(c, "yellow", "test", note = "hi", url = "tellmetoo.pages.dev/mona_s", pic = pic, answer = true).compress(Bitmap.CompressFormat.PNG, 100, File(shots, "9b-story-picture.png").outputStream())
    }
}
