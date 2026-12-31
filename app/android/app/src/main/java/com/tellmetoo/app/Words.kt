package com.tellmetoo.app

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** The app's language, Arabic or English, picked like the site does: the saved choice, else the phone's. */
object Lang {
    var ar by mutableStateOf(Locale.getDefault().language == "ar")
    val locale: Locale get() = if (ar) Locale.forLanguageTag("ar-EG-u-nu-latn") else Locale.ENGLISH
}

fun t(ar: String, en: String) = if (Lang.ar) ar else en

class Fail(val code: String, val status: Int = 0) : Exception(code)

private val ERRORS = mapOf(
    "offline" to ("مفيش نت. اللي كتبته لسه موجود، جرّب تاني لما النت يرجع." to "You’re offline. Your text is still here, try again once you’re connected."),
    "slow_down" to ("عملت ده كتير في وقت قصير. استنى شوية وجرّب تاني." to "That’s a lot in a short time. Wait a little and try again."),
    "suspended" to ("الحساب ده موقوف بسبب بلاغات." to "This account is suspended because of reports."),
    "handle_taken" to ("الاسم ده محجوز. جرّب اسم تاني." to "That name is taken. Try another."),
    "handle_wait" to ("غيّرت اسم الصفحة قريب. استنى لحد ما الميعاد ييجي." to "You changed your username recently. Wait until it opens again."),
    "handle_fixed" to ("اسم الصفحة ده مش بيتغيّر." to "This username can’t be changed."),
    "too_young" to ("TellMeToo لمن هم 18 سنة أو أكبر." to "TellMeToo is for people aged 18 or over."),
    "bad_year" to ("اكتب سنة ميلادك كاملة، زي 1999." to "Enter your full birth year, like 1999."),
    "bad_name" to ("اكتب اسم لحد 40 حرف." to "Enter a name of up to 40 characters."),
    "bad_text" to ("اكتب من حرف لـ 500 حرف." to "Write between 1 and 500 characters."),
    "bad_prompt" to ("السؤال لحد 100 حرف." to "Keep the question to 100 characters."),
    "sign_in" to ("سجّل دخولك تاني عشان تكمّل." to "Sign in again to continue."),
    "confirm_handle" to ("اكتب اسم اللينك بتاعك بالظبط." to "Type your link name exactly."),
    "has_account" to ("حساب جوجل ده عنده لينك بالفعل. ارجع ودوس كمّل بحساب جوجل." to "This Google account already has a link. Go back and continue with Google."),
    "bad_picture" to ("الصورة دي مش هينفع تترفع. جرّب صورة تانية." to "That picture can’t be used. Try another one."),
    "too_large" to ("الصورة كبيرة قوي حتى بعد ما صغّرناها. جرّب صورة تانية." to "That picture is too big even after shrinking. Try another one."),
    "cancelled" to ("شباك جوجل اتقفل قبل ما تخلّص. دوس تاني." to "The Google window closed before you finished. Try again."),
    "no_google" to ("مفيش حساب جوجل على الموبايل. ضيف واحد من إعدادات الموبايل وجرّب تاني." to "There’s no Google account on this phone. Add one in your phone’s settings and try again."),
    "not_ready" to ("الدخول بجوجل لسه مش متظبط في النسخة دي من التطبيق." to "Google sign-in isn’t set up in this build of the app yet."),
    "pictures_closed" to ("رفع الصور واقف دلوقتي. جرّب تاني بعدين." to "Picture uploads are paused right now. Try again later."),
    "signups_closed" to ("التسجيل واقف دلوقتي. جرّب تاني بعدين." to "Sign-ups are closed right now. Try again later."),
    "sending_closed" to ("إرسال الرسايل واقف دلوقتي. جرّب تاني بعدين." to "Sending is paused right now. Try again later."),
    "no_message" to ("الرسالة دي اتمسحت." to "This message was deleted."),
)

fun why(e: Throwable): String {
    val code = (e as? Fail)?.code
    if (code == "bad_handle") return t("من ${Handles.min} لـ ${Handles.max} حرف: حروف إنجليزي وأرقام و _ بس.", "Use ${Handles.min} to ${Handles.max} characters: English letters, numbers and _ only.")
    val pair = ERRORS[code] ?: ("حصلت مشكلة عندنا. جرّب تاني كمان دقيقة." to "Something went wrong on our side. Try again in a minute.")
    return t(pair.first, pair.second)
}

fun num(n: Long): String = NumberFormat.getIntegerInstance(Lang.locale).format(n)

/** "now", "5 minutes ago", and a date once it's over a week old. [at] is in seconds. */
fun ago(at: Long): String {
    val s = System.currentTimeMillis() / 1000 - at
    return when {
        s < 60 -> t("دلوقتي", "now")
        s < 3600 -> (s / 60).let { t("من ${num(it)} دقيقة", if (it == 1L) "1 minute ago" else "$it minutes ago") }
        s < 86400 -> (s / 3600).let { t(if (it == 1L) "من ساعة" else "من ${num(it)} ساعة", if (it == 1L) "1 hour ago" else "$it hours ago") }
        s < 7 * 86400 -> (s / 86400).let { t(if (it == 1L) "من يوم" else "من ${num(it)} أيام", if (it == 1L) "1 day ago" else "$it days ago") }
        else -> SimpleDateFormat("d MMMM", Lang.locale).format(Date(at * 1000))
    }
}

/** The day and the time, for when "3 days ago" isn't enough. */
fun exact(at: Long): String = SimpleDateFormat("EEEE d MMMM yyyy، h:mm a", Lang.locale).format(Date(at * 1000))

/** Username limits from the server's settings, so staff can change them. */
object Handles {
    val min get() = Api.config?.optJSONObject("handle")?.optInt("min", 5)?.takeIf { it > 0 } ?: 5
    val max get() = Api.config?.optJSONObject("handle")?.optInt("max", 20)?.takeIf { it > 0 } ?: 20
    val days get() = Api.config?.optJSONObject("handle")?.optInt("days", 30) ?: 30
}
