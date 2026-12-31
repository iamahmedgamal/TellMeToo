package com.tellmetoo.app

import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.material3.Text
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle

// The same marks as the website (web/src/brand.mjs), drawn from outlines so they never wait for a font.
const val SHEET = "M14 12H86V88H42L14 60Z"
const val FOLD = "M14 60H42V88Z"
// The mark: the note as a speech bubble with its corner folded, and a question mark (a stroke, QW wide). Same as web/src/brand.mjs.
const val BUBBLE = "M12 10H70L88 28V72H46L26 91V72H12Z"
const val CORNER = "M70 10V28H88Z"
const val QMARK = "M40.5 31a9.8 9.8 0 1 1 13.8 8.9c-3 1.5-4.3 3.2-4.3 6.4v1.6"
const val QW = 8.5f
const val WORD = "M34.9 78H16.9V33.5H0.8V21H51V33.5H34.9ZM93.1 65.5Q94 65.5 96.4 65.3L97.9 75.6Q90.2 79.2 77.9 79.2Q66.4 79.2 60.2 73.4Q54.1 67.6 54.1 55.9Q54.1 49.9 55.7 44.3Q57.2 38.7 59.2 36.5Q61.3 34.3 67 32.7Q72.7 31.1 78.3 31.1Q87.3 31.1 91.8 34.3Q96.3 37.5 97.7 43.1Q99.1 48.8 99.1 58.3Q92.3 58.7 85.8 58.7H71.6Q71.6 61.9 73 63.5Q74.3 65.1 76.8 65.5Q79.3 66 83.8 66Q86.3 66 93.1 65.5ZM71.3 50.8H76.5Q81.2 50.8 83.3 50.7Q83.3 45.9 82 43.9Q80.6 41.9 77.3 41.9Q74.6 41.9 72.6 43Q72 43.3 71.7 45.6Q71.4 47.9 71.3 50.8ZM105.4 18 122.5 17.3V78H105.4ZM131.3 18 148.4 17.3V78H131.3ZM231.3 78H214.5L213.2 46.6Q212.9 37.3 212.5 32.5H212.2Q211 36.3 209.4 44.3L208.9 46.8L202 78H185.2L179.4 49.9L178.4 44.9Q176.3 35.6 175.5 32.5H175.2Q174.8 37.5 174.5 48.8Q174.4 49.5 174.4 51L173.5 78H156.6L159 21H187.6L192.5 45.6L193.7 52.2Q194.5 49.1 195.2 45.3L199.8 21H229ZM276.4 65.5Q277.3 65.5 279.7 65.3L281.2 75.6Q273.5 79.2 261.2 79.2Q249.7 79.2 243.6 73.4Q237.4 67.6 237.4 55.9Q237.4 49.9 239 44.3Q240.5 38.7 242.5 36.5Q244.6 34.3 250.3 32.7Q256 31.1 261.6 31.1Q270.6 31.1 275.1 34.3Q279.6 37.5 281 43.1Q282.4 48.8 282.4 58.3Q275.6 58.7 269.1 58.7H254.9Q254.9 61.9 256.2 63.5Q257.6 65.1 260.1 65.5Q262.6 66 267.1 66Q269.6 66 276.4 65.5ZM254.6 50.8H259.8Q264.5 50.8 266.6 50.7Q266.6 45.9 265.2 43.9Q263.9 41.9 260.6 41.9Q257.9 41.9 255.9 43Q255.3 43.3 255 45.6Q254.7 47.9 254.6 50.8ZM319.2 78H301.2V33.5H285.1V21H335.3V33.5H319.2ZM338.5 55.8Q338.5 49.1 339.8 44Q341 39 342.8 37Q345.1 34.4 351.2 32.7Q357.4 31 362.8 31Q375.7 31 381.2 36.5Q386.7 42 386.7 54.1Q386.7 67.1 380.8 73.2Q374.9 79.3 362.4 79.3Q350.4 79.3 344.5 73.7Q338.5 68 338.5 55.8ZM369 55.1Q369 50.2 368.5 47.5Q368 44.9 366.6 43.6Q365.3 42.4 362.5 42.4Q358.5 42.4 357.9 43.1Q357.1 43.8 356.6 47.5Q356.1 51.2 356.1 55.2Q356.1 62 357.5 64.8Q358.8 67.6 362.7 67.6Q366.6 67.6 367.8 64.8Q369 62.1 369 55.1ZM391.5 55.8Q391.5 49.1 392.8 44Q394 39 395.8 37Q398.1 34.4 404.2 32.7Q410.4 31 415.8 31Q428.7 31 434.2 36.5Q439.7 42 439.7 54.1Q439.7 67.1 433.8 73.2Q427.9 79.3 415.4 79.3Q403.4 79.3 397.5 73.7Q391.5 68 391.5 55.8ZM422 55.1Q422 50.2 421.5 47.5Q421 44.9 419.6 43.6Q418.3 42.4 415.5 42.4Q411.5 42.4 410.9 43.1Q410.1 43.8 409.6 47.5Q409.1 51.2 409.1 55.2Q409.1 62 410.5 64.8Q411.8 67.6 415.7 67.6Q419.6 67.6 420.8 64.8Q422 62.1 422 55.1Z"
const val WORD_WIDTH = 442.1f

val COLORS = linkedMapOf(
    "yellow" to Color(0xFFFFC815), "red" to Color(0xFFFF6B4A), "green" to Color(0xFF2DBE7E),
    "blue" to Color(0xFF7DB2FF), "pink" to Color(0xFFFF9DC5),
)
val Yellow = COLORS.getValue("yellow")

val Display = FontFamily(Font(R.font.lalezar))
val Body = FontFamily(Font(R.font.plex), Font(R.font.plex_semibold, FontWeight.SemiBold))

/** Colours for light and dark, like the site's CSS variables. [c] is the page colour the owner picked. */
@Immutable
data class Look(val dark: Boolean, val c: Color = Yellow) {
    // Dark is soft grey on charcoal, not white on black: lines between things are faint, and only what you can press is bright.
    val ink = if (dark) Color(0xFFE8E6E1) else Color.Black
    val soft = if (dark) Color(0xFFA09D97) else Color(0xFF595959)
    val page = if (dark) Color(0xFF17171A) else Color.White
    val paper = if (dark) Color(0xFF222226) else Color.White
    val off = if (dark) Color(0xFF34343A) else Color(0xFFD9D9D9)
    /** Lines that separate things: quiet in dark mode, so they don't shine. */
    val rule = if (dark) Color(0xFF34343A) else Color.Black
    /** Edges of boxes you type into or cards: visible, not glaring. */
    val edge = if (dark) Color(0xFF55555C) else Color.Black
    /** Links are the page colour in dark mode, so it's clear what can be tapped. */
    val link = if (dark) c else Color.Unspecified
    val offInk = if (dark) Color(0xFFA3A3A3) else Color(0xFF6B6B6B)
    val btn = if (dark) c else Color.Black
    val btnInk = if (dark) Color.Black else Color.White
    val red = if (dark) Color(0xFFFF8A75) else Color(0xFFC4210B)
    /** Background of a poster area: the colour itself in light mode, near-black with coloured type in dark. */
    val poster = if (dark) page else c
    val posterInk = if (dark) c else Color.Black
    val posterText = if (dark) ink else Color.Black
}
val LocalLook = staticCompositionLocalOf { Look(false) }
val look: Look @Composable get() = LocalLook.current

// Every line starts from the reading side of the screen, so English inside an Arabic screen still sits on the right.
private val side get() = if (Lang.ar) TextAlign.Right else TextAlign.Left
val bodyStyle get() = TextStyle(fontFamily = Body, fontSize = 17.sp, lineHeight = 27.sp, textDirection = TextDirection.Content, textAlign = side)
val big get() = TextStyle(fontFamily = Display, fontSize = 42.sp, lineHeight = 47.sp, textDirection = TextDirection.Content, textAlign = side)
val fine get() = bodyStyle.copy(fontSize = 14.sp, lineHeight = 21.sp)
val strong get() = bodyStyle.copy(fontWeight = FontWeight.SemiBold)

internal val sheet = PathParser().parsePathString(SHEET).toPath()
internal val fold = PathParser().parsePathString(FOLD).toPath()
private val word = PathParser().parsePathString(WORD).toPath()
private val bubble = PathParser().parsePathString(BUBBLE).toPath()
private val corner = PathParser().parsePathString(CORNER).toPath()
private val qmark = PathParser().parsePathString(QMARK).toPath()
private fun androidx.compose.ui.graphics.drawscope.DrawScope.mark(ink: Color) {
    drawPath(bubble, ink); drawPath(corner, Color.White)
    drawPath(qmark, Yellow, style = Stroke(QW, cap = StrokeCap.Round, join = StrokeJoin.Round)); drawCircle(Yellow, 4.6f, Offset(50f, 58.5f))
}

@Composable
fun Mark(size: Dp, ink: Color = look.ink, flap: Color = Color.White) {
    Canvas(Modifier.size(size)) { scale(this.size.width / 100f, Offset.Zero) { mark(ink) } }
}

/** The mark and the name, always left to right since the name is Latin. */
@Composable
fun Logo(height: Dp, ink: Color = look.ink, flap: Color = Color.White) {
    val w = height * (100f + 8f + WORD_WIDTH * 0.76f) / 100f
    Canvas(Modifier.size(w, height).semantics { contentDescription = "TellMeToo" }) {
        val k = size.height / 100f
        scale(k, Offset.Zero) {
            mark(ink)
            translate(108f, 12f) { scale(0.76f, Offset.Zero) { drawPath(word, ink) } }
        }
    }
}

@Composable
fun Btn(label: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, line: Boolean = false, danger: Boolean = false, wide: Boolean = false, small: Boolean = false, icon: Path? = null) {
    val l = look
    val bg = when { line -> Color.Transparent; danger -> l.red; else -> l.btn }
    val fg = when { line -> LocalContentColor.current; else -> l.btnInk }
    val edge = when { line -> LocalContentColor.current; danger -> l.red; else -> l.btn }
    // A button keeps its look when it can't be pressed yet, only fainter; pressing it gives a little.
    val press = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
    val down by press.collectIsPressedAsState()
    val scale by androidx.compose.animation.core.animateFloatAsState(if (down) 0.97f else 1f, androidx.compose.animation.core.tween(120), label = "press")
    val fade by androidx.compose.animation.core.animateFloatAsState(if (enabled) 1f else 0.35f, androidx.compose.animation.core.tween(200), label = "enabled")
    val shape = if (small) RoundedCornerShape(50) else RoundedCornerShape(4.dp)
    Box(
        modifier.then(if (wide) Modifier.fillMaxWidth() else Modifier).heightIn(min = if (small) 40.dp else 52.dp)
            .graphicsLayer { scaleX = scale; scaleY = scale; alpha = fade }
            .clip(shape).background(bg).border(BorderStroke(if (small) 1.5.dp else 2.dp, edge), shape)
            .clickable(interactionSource = press, indication = androidx.compose.foundation.LocalIndication.current, enabled = enabled, role = Role.Button, onClick = onClick).padding(horizontal = if (small) 14.dp else 22.dp, vertical = if (small) 4.dp else 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            if (icon != null) Glyph(icon, if (small) 17.dp else 20.dp, fg)
            Text(label, style = if (small) strong.copy(fontSize = 14.sp, lineHeight = 20.sp) else strong, color = fg)
        }
    }
}

/** Going somewhere else, or closing: still a button you can see the edges of, never bare underlined words. */
@Composable
fun Link(label: String, onClick: () -> Unit, modifier: Modifier = Modifier, color: Color = Color.Unspecified) {
    CompositionLocalProvider(LocalContentColor provides if (color == Color.Unspecified) look.ink else color) {
        Btn(label, onClick, modifier, line = true, small = true)
    }
}

@Composable
fun Field(
    value: String, onChange: (String) -> Unit, modifier: Modifier = Modifier, label: String? = null, hint: String = "",
    lines: Int = 1, keyboard: KeyboardOptions = KeyboardOptions.Default, ltr: Boolean = false, leading: String? = null,
) {
    val l = look
    Column(modifier) {
        if (label != null) Text(label, style = strong, modifier = Modifier.padding(bottom = 6.dp))
        // Latin words typed into an Arabic screen still start from the right.
        val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
        val style = bodyStyle.copy(color = l.ink, textDirection = if (ltr) TextDirection.Ltr else TextDirection.Content, textAlign = if (rtl && !ltr) TextAlign.Right else TextAlign.Left)
        BasicTextField(
            value, onChange, singleLine = lines == 1, minLines = lines, textStyle = style, keyboardOptions = keyboard,
            cursorBrush = SolidColor(l.ink),
            modifier = Modifier.fillMaxWidth().semantics { if (label != null) contentDescription = label },
            decorationBox = { inner ->
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 52.dp).border(2.dp, l.edge, RoundedCornerShape(4.dp))
                        .background(l.paper, RoundedCornerShape(4.dp)).padding(horizontal = 13.dp, vertical = 12.dp),
                    verticalAlignment = if (lines == 1) Alignment.CenterVertically else Alignment.Top,
                ) {
                    if (leading != null) Text(leading, style = bodyStyle, color = l.soft)
                    Box(Modifier.weight(1f), propagateMinConstraints = true) { if (value.isEmpty()) Text(hint, style = style, color = l.soft); inner() }
                }
            },
        )
    }
}

@Composable
fun Err(text: String) = Text(text, style = strong, color = look.red, modifier = Modifier.padding(vertical = 8.dp))

@Composable
fun Ink(color: Color, content: @Composable () -> Unit) =
    CompositionLocalProvider(LocalContentColor provides color, LocalTextStyle provides bodyStyle.copy(color = color), content = content)

/** The slip of paper with its folded bottom corner, as on the site. */
class PaperShape(private val corner: Dp) : Shape {
    override fun createOutline(size: androidx.compose.ui.geometry.Size, layoutDirection: androidx.compose.ui.unit.LayoutDirection, density: androidx.compose.ui.unit.Density): Outline {
        val cut = with(density) { corner.toPx() }
        return Outline.Generic(Path().apply { moveTo(0f, 0f); lineTo(size.width, 0f); lineTo(size.width, size.height); lineTo(cut, size.height); lineTo(0f, size.height - cut); close() })
    }
}

@Composable
fun Paper(modifier: Modifier = Modifier, flap: Color = look.ink, content: @Composable ColumnScope.() -> Unit) {
    val l = look
    Box(modifier) {
        Column(Modifier.fillMaxWidth().clip(PaperShape(60.dp)).background(l.paper).padding(start = 22.dp, end = 22.dp, top = 24.dp, bottom = 80.dp), content = content)
        Canvas(Modifier.align(androidx.compose.ui.AbsoluteAlignment.BottomLeft).size(60.dp)) {
            drawPath(Path().apply { moveTo(0f, 0f); lineTo(size.width, 0f); lineTo(size.width, size.height); close() }, flap)
        }
    }
}
