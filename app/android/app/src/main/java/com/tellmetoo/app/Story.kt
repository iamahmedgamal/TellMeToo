package com.tellmetoo.app

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.text.Layout
import android.text.StaticLayout
import android.text.TextDirectionHeuristics
import android.text.TextPaint
import androidx.compose.ui.graphics.toArgb
import androidx.core.content.FileProvider
import androidx.core.content.res.ResourcesCompat
import androidx.core.graphics.PathParser
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

private const val W = 1080
private const val H = 1920

/** The 1080×1920 picture people post to a story: the same poster as the site's (web/src/card.mjs). */
/** The story looks people pick in settings: the page's own poster, a night one, and a white page with a coloured frame. */
object StoryLook {
    val all = listOf("poster", "night", "frame")
    var current: String
        get() = if (!Api.on("storyTemplates")) "poster" else Api.store.getString("storyLook", "poster")?.takeIf { it in all } ?: "poster"
        set(v) { Api.store.edit().putString("storyLook", v).apply() }
}

fun drawStory(context: Context, theme: String, title: String, note: String? = null, url: String? = null, pic: Bitmap? = null, look: String = StoryLook.current, answer: Boolean = false): Bitmap {
    val bmp = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val tc = (COLORS[theme] ?: Yellow).toArgb(); val K = android.graphics.Color.BLACK; val Wt = android.graphics.Color.WHITE
    val bg = when (look) { "night" -> K; "frame" -> Wt; else -> tc }
    val ink = if (look == "night") tc else K
    val paperC = when (look) { "poster" -> Wt; else -> tc }
    c.drawColor(bg)
    if (look == "frame") c.drawRect(28f, 28f, W - 28f, H - 28f, Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 56f; color = tc })
    val display = ResourcesCompat.getFont(context, R.font.lalezar) ?: Typeface.DEFAULT_BOLD
    val plex = ResourcesCompat.getFont(context, R.font.plex) ?: Typeface.DEFAULT
    val semi = ResourcesCompat.getFont(context, R.font.plex_semibold) ?: Typeface.DEFAULT_BOLD
    val pad = 90f
    val inner = (W - pad * 2).toInt()

    fun fit(text: String, face: Typeface, width: Int, height: Int, max: Int, min: Int, lead: Float, ink: Int = K): StaticLayout {
        var size = max
        while (true) {
            val p = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { typeface = face; textSize = size.toFloat(); color = ink }
            val l = StaticLayout.Builder.obtain(text, 0, text.length, p, width)
                .setAlignment(Layout.Alignment.ALIGN_NORMAL).setTextDirection(TextDirectionHeuristics.FIRSTSTRONG_LTR)
                .setLineSpacing(0f, lead).setIncludePad(false).build()
            if (l.height <= height || size <= min) return l
            size -= 4
        }
    }

    val white = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Wt }
    val inkP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ink }
    // An answer is a small conversation: what arrived, what you said back over it, and how to send your own.
    if (answer) {
        fun slip(x: Float, y: Float, w: Float, h: Float, fill: Int, fold: Int) {
            val f = 80f; val p = Paint(Paint.ANTI_ALIAS_FLAG)
            p.color = fill; c.drawPath(Path().apply { moveTo(x, y); lineTo(x + w, y); lineTo(x + w, y + h); lineTo(x + f, y + h); lineTo(x, y + h - f); close() }, p)
            p.color = fold; c.drawPath(Path().apply { moveTo(x, y + h - f); lineTo(x + f, y + h - f); lineTo(x + f, y + h); close() }, p)
        }
        fun at(x: Float, y: Float, l: StaticLayout) { c.save(); c.translate(x, y); l.draw(c); c.restore() }
        val paper = if (look == "poster") Wt else tc
        val dark = if (look == "night") Wt else K
        val top = 230f; val room = 1220f
        val q = fit(title, display, inner - 140, if (pic != null) 260 else 440, if (pic != null) 76 else 104, 40, 1.0f, K)
        val body = note?.takeIf { it.isNotBlank() }?.let { fit(it, semi, inner - 210, if (pic != null) 210 else 520, if (pic != null) 56 else 78, 32, 1.2f, if (look == "night") K else Wt) }
        val qh = 60f + 40 + 24 + q.height + 70
        val ph = pic?.let { minOf(it.height * (inner - 210f) / it.width, room - qh - (body?.height ?: 0) - 170) } ?: 0f
        val iw = pic?.let { it.width * ph / it.height } ?: 0f
        val rh = 80f + (body?.height ?: 0) + (if (pic != null) ph + (if (body != null) 36 else 0) else 0f) + 90
        val y = top + maxOf(0f, (room - qh - rh + 30) / 2)
        slip(pad, y, inner.toFloat(), qh, paper, dark)
        at(pad + 70, y + 54, fit(t("وصلني", "Sent to me"), semi, inner - 140, 60, 36, 36, 1f, 0x8C000000.toInt()))
        at(pad + 70, y + 120, q)
        val ry = y + qh - 30; val rx = pad + 70; val rw = inner - 70f
        slip(rx, ry, rw, rh, dark, if (look == "night") ink else if (look == "frame") tc else bg)
        body?.let { at(rx + 70, ry + 70, it) }
        if (pic != null) {
            val iy = ry + 80 + (body?.let { it.height + 36 } ?: 0); val ix = rx + 70 + (rw - 140 - iw) / 2
            c.drawBitmap(pic, null, android.graphics.RectF(ix, iy, ix + iw, iy + ph), Paint(Paint.FILTER_BITMAP_FLAG))
        }
        // The way in for whoever sees the story.
        val cta = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { typeface = display; textSize = 62f; textAlign = Paint.Align.CENTER; color = ink }
        c.drawText(t("ابعتلي إنت كمان من غير اسمك", "Send me one too, no name needed"), W / 2f, H - 420f, cta)
        if (url != null) {
            val link = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { typeface = semi; textAlign = Paint.Align.CENTER; color = K }
            var s = 48f
            do { s -= 2; link.textSize = s } while (link.measureText(url) > inner - 120)
            val half = link.measureText(url) / 2 + 50
            c.drawRoundRect(W / 2f - half, H - 382f, W / 2f + half, H - 282f, 50f, 50f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = paper })
            c.drawText(url, W / 2f, H - 315f, link)
        }
    } else {
    // Short words get big type; the space is the poster's, not empty margin.
    val reply = note != null || pic != null
    val head = fit(title, display, inner, if (!reply) 720 else if (pic != null) 380 else 520, if (reply) 150 else 168, 56, 1.12f, ink)
    val body = note?.takeIf { it.isNotBlank() }?.let { fit(it, semi, inner - 140, if (pic != null) 300 else 640, if (pic != null) 72 else 96, 34, 1.4f) }
    val pw = (inner - 140).toFloat()
    val ph = pic?.let { minOf(it.height * pw / it.width, (if (body != null) 760f else 980f) - (body?.height ?: 0)) } ?: 0f
    val iw = pic?.let { minOf(pw, it.width * ph / it.height) } ?: 0f
    val paper = if (reply) (body?.height ?: 0) + (if (pic != null) ph.toInt() + (if (body != null) 40 else 0) else 0) + (if (pic != null) 190 else 150) else 300
    val y = maxOf(200f, (H - 260 - head.height - 70 - paper) / 2f)
    c.save(); c.translate(pad, y); head.draw(c); c.restore()

    // The slip of paper, with its folded corner.
    val top = y + head.height + 70
    val f = 96f
    val black = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = K }
    val paperP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = paperC }
    val foldP = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = if (look == "night") Wt else K }
    c.drawPath(Path().apply { moveTo(pad, top); lineTo(W - pad, top); lineTo(W - pad, top + paper); lineTo(pad + f, top + paper); lineTo(pad, top + paper - f); close() }, paperP)
    c.drawPath(Path().apply { moveTo(pad, top + paper - f); lineTo(pad + f, top + paper - f); lineTo(pad + f, top + paper); close() }, foldP)
    if (reply) {
        if (body != null) { c.save(); c.translate(pad + 70, top + 60); body.draw(c); c.restore() }
        if (pic != null) {
            val iy = top + 60 + (body?.let { it.height + 40 } ?: 0); val ix = pad + 70 + (pw - iw) / 2
            c.drawBitmap(pic, null, android.graphics.RectF(ix, iy, ix + iw, iy + ph), Paint(Paint.FILTER_BITMAP_FLAG))
            c.drawRect(ix, iy, ix + iw, iy + ph, Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 4f; color = android.graphics.Color.BLACK })
        }
        // Where to reply, next to the logo, so the picture still leads back to the page.
        if (url != null) {
            val link = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { typeface = semi; textAlign = Paint.Align.RIGHT; color = ink }
            var s = 44f
            do { s -= 2; link.textSize = s } while (link.measureText(url) > inner - 470)
            c.drawText(url, W - pad, H - 150f, link)
        }
    } else {
        val ask = fit(t("اكتبلي من غير اسمك", "Write to me, no name needed"), semi, inner - 140, 60, 46, 46, 1f)
        c.save(); c.translate(pad + 70, top + 62); ask.draw(c); c.restore()
        val link = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { typeface = semi; textAlign = Paint.Align.CENTER; color = android.graphics.Color.BLACK }
        var s = 56f
        do { s -= 2; link.textSize = s } while (link.measureText(url.orEmpty()) > inner - 230)
        c.drawText(url.orEmpty(), W / 2f + 20, top + 210, link)
    }
    }
    c.save(); c.translate(pad - 12, H - 220f)
    c.drawPath(PathParser.createPathFromPathData(BUBBLE), inkP)
    c.drawPath(PathParser.createPathFromPathData(CORNER), if (look == "frame") Paint(Paint.ANTI_ALIAS_FLAG).apply { color = tc } else white)
    val q = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = if (look == "night") K else tc; style = Paint.Style.STROKE; strokeWidth = QW; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
    c.drawPath(PathParser.createPathFromPathData(QMARK), q); q.style = Paint.Style.FILL; c.drawCircle(50f, 58.5f, 4.6f, q)
    c.restore()
    c.save(); c.translate(pad + 92, H - 206f); c.scale(.76f, .76f); c.drawPath(PathParser.createPathFromPathData(WORD), inkP); c.restore()
    return bmp
}

/** Opens Android's share sheet with the picture, so it can go straight to an Instagram or WhatsApp story. */
suspend fun shareStory(context: Context, bmp: Bitmap, text: String) {
    val file = withContext(Dispatchers.IO) {
        File(context.cacheDir, "pictures").apply { mkdirs() }.resolve("tellmetoo.png").also { f -> f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) } }
    }
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
    val send = Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, uri).putExtra(Intent.EXTRA_TEXT, text)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).apply { clipData = ClipData.newRawUri(null, uri) }
    context.startActivity(Intent.createChooser(send, t("شارك الصورة", "Share the picture")))
}

/** Straight to Instagram, which then offers Story, Feed or a message. Falls back to the normal share sheet. */
suspend fun shareInstagram(context: Context, bmp: Bitmap, text: String) {
    val file = withContext(Dispatchers.IO) {
        File(context.cacheDir, "pictures").apply { mkdirs() }.resolve("tellmetoo-ig.png").also { f -> f.outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) } }
    }
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
    context.grantUriPermission("com.instagram.android", uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
    val story = Intent("com.instagram.share.ADD_TO_STORY").setDataAndType(uri, "image/png").setPackage("com.instagram.android")
        .putExtra("source_application", BuildConfig.FB_APP_ID).putExtra("content_url", text).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    val send = Intent(Intent.ACTION_SEND).setType("image/png").setPackage("com.instagram.android").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    val pm = context.packageManager
    when {
        BuildConfig.FB_APP_ID.isNotEmpty() && story.resolveActivity(pm) != null -> context.startActivity(story)
        send.resolveActivity(pm) != null -> context.startActivity(send)
        else -> shareStory(context, bmp, text)
    }
}
val hasInstagram: Boolean get() = Api.on("instagram") && runCatching { appContext?.packageManager?.getPackageInfo("com.instagram.android", 0) != null }.getOrDefault(false)
var appContext: Context? = null

fun shareText(context: Context, text: String) {
    context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), t("شارك اللينك", "Share your link")))
}
