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
fun drawStory(context: Context, theme: String, title: String, note: String? = null, url: String? = null, pic: Bitmap? = null): Bitmap {
    val bmp = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    c.drawColor((COLORS[theme] ?: Yellow).toArgb())
    val display = ResourcesCompat.getFont(context, R.font.lalezar) ?: Typeface.DEFAULT_BOLD
    val plex = ResourcesCompat.getFont(context, R.font.plex) ?: Typeface.DEFAULT
    val semi = ResourcesCompat.getFont(context, R.font.plex_semibold) ?: Typeface.DEFAULT_BOLD
    val pad = 90f
    val inner = (W - pad * 2).toInt()

    fun fit(text: String, face: Typeface, width: Int, height: Int, max: Int, min: Int, lead: Float): StaticLayout {
        var size = max
        while (true) {
            val p = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { typeface = face; textSize = size.toFloat(); color = android.graphics.Color.BLACK }
            val l = StaticLayout.Builder.obtain(text, 0, text.length, p, width)
                .setAlignment(Layout.Alignment.ALIGN_NORMAL).setTextDirection(TextDirectionHeuristics.FIRSTSTRONG_LTR)
                .setLineSpacing(0f, lead).setIncludePad(false).build()
            if (l.height <= height || size <= min) return l
            size -= 4
        }
    }

    // Short words get big type; the space is the poster's, not empty margin.
    val reply = note != null || pic != null
    val head = fit(title, display, inner, if (!reply) 720 else if (pic != null) 380 else 520, if (reply) 150 else 168, 56, 1.12f)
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
    val white = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = android.graphics.Color.WHITE }
    val black = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = android.graphics.Color.BLACK }
    c.drawPath(Path().apply { moveTo(pad, top); lineTo(W - pad, top); lineTo(W - pad, top + paper); lineTo(pad + f, top + paper); lineTo(pad, top + paper - f); close() }, white)
    c.drawPath(Path().apply { moveTo(pad, top + paper - f); lineTo(pad + f, top + paper - f); lineTo(pad + f, top + paper); close() }, black)
    if (reply) {
        if (body != null) { c.save(); c.translate(pad + 70, top + 60); body.draw(c); c.restore() }
        if (pic != null) {
            val iy = top + 60 + (body?.let { it.height + 40 } ?: 0); val ix = pad + 70 + (pw - iw) / 2
            c.drawBitmap(pic, null, android.graphics.RectF(ix, iy, ix + iw, iy + ph), Paint(Paint.FILTER_BITMAP_FLAG))
            c.drawRect(ix, iy, ix + iw, iy + ph, Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 4f; color = android.graphics.Color.BLACK })
        }
        // Where to reply, next to the logo, so the picture still leads back to the page.
        if (url != null) {
            val link = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { typeface = semi; textAlign = Paint.Align.RIGHT; color = android.graphics.Color.BLACK }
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
    c.save(); c.translate(pad - 12, H - 220f)
    c.drawPath(PathParser.createPathFromPathData(BUBBLE), black)
    c.drawPath(PathParser.createPathFromPathData(CORNER), white)
    val q = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = (COLORS[theme] ?: Yellow).toArgb(); style = Paint.Style.STROKE; strokeWidth = QW; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
    c.drawPath(PathParser.createPathFromPathData(QMARK), q); q.style = Paint.Style.FILL; c.drawCircle(50f, 58.5f, 4.6f, q)
    c.restore()
    c.save(); c.translate(pad + 92, H - 206f); c.scale(.76f, .76f); c.drawPath(PathParser.createPathFromPathData(WORD), black); c.restore()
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

fun shareText(context: Context, text: String) {
    context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), t("شارك اللينك", "Share your link")))
}
