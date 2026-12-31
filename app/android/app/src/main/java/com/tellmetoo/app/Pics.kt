package com.tellmetoo.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.util.LruCache
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.ui.input.pointer.pointerInput
import kotlinx.coroutines.launch
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Pictures: shrunk on the phone before upload, like the site does, so the free storage lasts. */
object Pics {
    private class Kind(val side: Int, val square: Boolean, val max: Int)
    private val KINDS = mapOf("avatar" to Kind(320, true, 80 * 1024), "reply" to Kind(1280, false, 300 * 1024))
    private val cache = object : LruCache<String, ImageBitmap>(24 * 1024 * 1024) { override fun sizeOf(key: String, v: ImageBitmap) = v.width * v.height * 4 }

    suspend fun shrink(context: Context, uri: Uri, kind: String): ByteArray = withContext(Dispatchers.Default) {
        val k = KINDS.getValue(kind)
        val src = runCatching {
            if (Build.VERSION.SDK_INT >= 28) ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { d, info, _ ->
                d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                val s = min(info.size.width, info.size.height).takeIf { k.square } ?: max(info.size.width, info.size.height)
                if (s > k.side * 2) d.setTargetSampleSize(s / (k.side * 2))
            } else {
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
                val s = max(bounds.outWidth, bounds.outHeight)
                context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = max(1, s / (k.side * 2)) }) }
            }
        }.getOrNull() ?: throw Fail("bad_picture")
        val s = if (k.square) min(src.width, src.height) else max(src.width, src.height)
        val scale = min(1f, k.side.toFloat() / s)
        val cw = if (k.square) s else src.width; val ch = if (k.square) s else src.height
        val out = Bitmap.createBitmap((cw * scale).roundToInt().coerceAtLeast(1), (ch * scale).roundToInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
        android.graphics.Canvas(out).apply {
            drawColor(android.graphics.Color.WHITE)
            val x = if (k.square) (src.width - s) / 2 else 0; val y = if (k.square) (src.height - s) / 2 else 0
            drawBitmap(src, android.graphics.Rect(x, y, x + cw, y + ch), android.graphics.Rect(0, 0, out.width, out.height), android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG))
        }
        for (q in intArrayOf(86, 78, 68, 56, 45)) {
            val bytes = ByteArrayOutputStream().also { out.compress(Bitmap.CompressFormat.JPEG, q, it) }.toByteArray()
            if (bytes.size <= k.max) return@withContext bytes
        }
        throw Fail("too_large")
    }

    suspend fun load(path: String): ImageBitmap? {
        cache.get(path)?.let { return it }
        val bytes = Api.bytes(path) ?: return null
        return withContext(Dispatchers.Default) { BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap() }?.also { cache.put(path, it) }
    }
    fun keep(path: String, jpeg: ByteArray) { BitmapFactory.decodeByteArray(jpeg, 0, jpeg.size)?.asImageBitmap()?.let { cache.put(path, it) } }
}

@Composable
private fun picture(path: String?): ImageBitmap? = produceState<ImageBitmap?>(null, path) { value = path?.let { Pics.load(it) } }.value

/** A face is cut from the same folded sheet as the logo. Plus pages get a heavier edge and a gold fold. */
@Composable
fun Face(who: Person, size: Dp) {
    val l = look
    val img = picture(who.avatar)
    val edge = if (who.plus) 7f else 3f
    val label = if (who.plus) t("صورة ${who.name}، مشترك Plus", "${who.name}, Plus member") else t("صورة ${who.name}", who.name)
    Box(Modifier.size(size).semantics { contentDescription = label }, contentAlignment = Alignment.Center) {
        Canvas(Modifier.matchParentSize()) {
            scale(this.size.width / 100f, Offset.Zero) {
                // A real photo is shown whole, in a circle. The folded note stands in only for people without one.
                if (img != null) {
                    val round = androidx.compose.ui.graphics.Path().apply { addOval(androidx.compose.ui.geometry.Rect(Offset(50f, 50f), 46f)) }
                    clipPath(round) {
                        val side = minOf(img.width, img.height) / 92f
                        val w = img.width / side; val h = img.height / side
                        drawImage(img, dstOffset = androidx.compose.ui.unit.IntOffset((50 - w / 2).roundToInt(), (50 - h / 2).roundToInt()), dstSize = IntSize(w.roundToInt(), h.roundToInt()))
                    }
                    drawCircle(if (who.plus) Color(0xFFE8A900) else l.ink, radius = 46f, center = Offset(50f, 50f), style = Stroke(edge))
                } else {
                    drawPath(sheet, l.paper)
                    drawPath(sheet, l.ink, style = Stroke(edge, join = StrokeJoin.Round))
                    drawPath(fold, if (who.plus) Color(0xFFE8A900) else l.c)
                    drawPath(fold, l.ink, style = Stroke(edge, join = StrokeJoin.Round))
                }
            }
        }
        if (img == null) Text(who.name.trim().take(1).ifEmpty { "?" }, style = strong.copy(fontSize = (size.value * 0.36f).sp), color = l.ink, textAlign = TextAlign.Center, modifier = Modifier.offset(x = size * 0.02f, y = -size * 0.02f))
    }
}

/** Given by staff by hand, so a famous name on TellMeToo is really them. */
@Composable
fun Verified(size: Dp = 18.dp) {
    val l = look
    Canvas(Modifier.size(size).semantics { contentDescription = t("حساب موثّق", "Verified account") }) {
        val k = this.size.width / 24f
        drawCircle(l.ink, 11f * k, Offset(12f * k, 12f * k))
        drawPath(Path().apply { moveTo(6.5f * k, 12.5f * k); lineTo(10.1f * k, 15.9f * k); lineTo(17.5f * k, 7.9f * k) }, l.c, style = Stroke(2.6f * k, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
fun Who(who: Person, style: androidx.compose.ui.text.TextStyle = strong, onClick: (() -> Unit)? = null) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        if (onClick != null) Link(who.name, onClick) else Text(who.name, style = style)
        if (who.official) Official() else if (who.staff) StaffTag() else if (who.verified) Verified()
    }
}

/** The app's own account wears the logo; the team wears a small tag. One mark per account. */
@Composable
fun Official(size: Dp = 20.dp) = Box(Modifier.semantics { contentDescription = t("حساب TellMeToo الرسمي", "TellMeToo’s official account") }) { Mark(size) }
@Composable
fun StaffTag() {
    val l = look
    Text(t("الفريق", "Team"), style = fine.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold, fontSize = 12.sp, lineHeight = 16.sp), color = l.c,
        modifier = Modifier.clip(androidx.compose.foundation.shape.RoundedCornerShape(3.dp)).background(l.ink).padding(horizontal = 6.dp, vertical = 1.dp))
}

/** Plus: a small black tag with the gold of the Plus fold, next to the name. */
@Composable
fun PlusPill() {
    val dark = look.dark
    Text("Plus", style = fine.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold), color = if (dark) Color.Black else Color(0xFFE8A900),
        modifier = Modifier.clip(androidx.compose.foundation.shape.RoundedCornerShape(3.dp)).background(if (dark) Color(0xFFE8A900) else Color.Black).padding(horizontal = 7.dp, vertical = 1.dp))
}

/** A reply picture, as wide as it can be, never taller than most of the screen. */
@Composable
fun ReplyPic(path: String, description: String, modifier: Modifier = Modifier) {
    var open by remember { mutableStateOf(false) }
    val img = picture(path) ?: return Spacer(modifier.fillMaxWidth().height(160.dp))
    Image(img, description, contentScale = ContentScale.Fit, modifier = modifier.fillMaxWidth().heightIn(max = 480.dp)
        .aspectRatio(img.width.toFloat() / img.height, matchHeightConstraintsFirst = false).clip(RoundedCornerShape(4.dp)).border(2.dp, look.edge, RoundedCornerShape(4.dp))
        .clickable(role = androidx.compose.ui.semantics.Role.Image, onClickLabel = t("كبّر الصورة", "Open the picture")) { open = true })
    if (open) PicViewer(path, img, description, onClose = { open = false })
}

/** A picture on its own, over everything: pinch to zoom, double tap to zoom in or out, save it to the phone or share it. */
@Composable
fun PicViewer(path: String, img: ImageBitmap, description: String, onClose: () -> Unit) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()
    var zoom by remember { mutableFloatStateOf(1f) }
    var shift by remember { mutableStateOf(Offset.Zero) }
    var note by remember { mutableStateOf("") }
    val shown by androidx.compose.animation.core.animateFloatAsState(1f, label = "in")
    androidx.compose.ui.window.Dialog(onClose, androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            Image(img, description, contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize()
                .pointerInput(Unit) { detectTransformGestures { _, pan, z, _ -> zoom = (zoom * z).coerceIn(1f, 5f); shift = if (zoom == 1f) Offset.Zero else shift + pan } }
                .pointerInput(Unit) { detectTapGestures(onDoubleTap = { if (zoom > 1f) { zoom = 1f; shift = Offset.Zero } else zoom = 2.5f }) }
                .graphicsLayer { scaleX = zoom * shown; scaleY = zoom * shown; translationX = shift.x; translationY = shift.y })
            Row(Modifier.fillMaxWidth().background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = .7f), Color.Transparent))).statusBarsPadding().padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Link(t("رجوع", "Back"), onClose, color = Color.White)
                Spacer(Modifier.weight(1f))
                Link(t("شارك", "Share"), { scope.launch { Api.bytes(path)?.let { sharePicture(context, it) } } }, color = Color.White)
                Spacer(Modifier.width(18.dp))
                Link(t("احفظ", "Save"), { scope.launch { note = if (Api.bytes(path)?.let { savePicture(context, it) } == true) t("اتحفظت في الصور", "Saved to your photos") else t("ماعرفناش نحفظها", "Couldn’t save it") } }, color = Yellow)
            }
            if (note.isNotEmpty()) {
                LaunchedEffect(note) { kotlinx.coroutines.delay(2200); note = "" }
                Text(note, style = strong, color = Color.Black, modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 28.dp).background(Yellow).padding(horizontal = 18.dp, vertical = 10.dp))
            }
        }
    }
}

/** Into the phone's photos, in a TellMeToo album. Older Android versions get the share sheet instead, which needs no permission. */
suspend fun savePicture(context: Context, jpeg: ByteArray): Boolean = withContext(Dispatchers.IO) {
    if (Build.VERSION.SDK_INT < 29) { withContext(Dispatchers.Main) { sharePicture(context, jpeg) }; return@withContext true }
    runCatching {
        val values = android.content.ContentValues().apply {
            put(android.provider.MediaStore.Images.Media.DISPLAY_NAME, "TellMeToo-${System.currentTimeMillis()}.jpg")
            put(android.provider.MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
            put(android.provider.MediaStore.Images.Media.RELATIVE_PATH, "Pictures/TellMeToo")
        }
        val uri = context.contentResolver.insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)!!
        context.contentResolver.openOutputStream(uri)!!.use { it.write(jpeg) }
        true
    }.getOrDefault(false)
}

suspend fun sharePicture(context: Context, jpeg: ByteArray) {
    val file = withContext(Dispatchers.IO) { java.io.File(context.cacheDir, "pictures").apply { mkdirs() }.resolve("tellmetoo.jpg").also { it.writeBytes(jpeg) } }
    val uri = androidx.core.content.FileProvider.getUriForFile(context, "${context.packageName}.files", file)
    val send = android.content.Intent(android.content.Intent.ACTION_SEND).setType("image/jpeg").putExtra(android.content.Intent.EXTRA_STREAM, uri)
        .addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION).apply { clipData = android.content.ClipData.newRawUri(null, uri) }
    context.startActivity(android.content.Intent.createChooser(send, t("شارك الصورة", "Share the picture")))
}

/** A face you can tap to see the picture big, on profiles. */
@Composable
fun BigFace(who: Person, size: Dp) {
    var open by remember { mutableStateOf(false) }
    val img = picture(who.avatar)
    Box(if (img != null) Modifier.clickable(role = androidx.compose.ui.semantics.Role.Image, onClickLabel = t("كبّر الصورة", "Open the picture")) { open = true } else Modifier) { Face(who, size) }
    if (open && img != null && who.avatar != null) PicViewer(who.avatar, img, t("صورة ${who.name}", who.name), onClose = { open = false })
}
