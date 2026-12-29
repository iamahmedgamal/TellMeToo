package lab.qnasocial.nativeapp

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp

/**
 * Clean 24-unit geometric vector icons for TellMeToo.
 * Zero emojis, zero mismatched glyphs, zero extra icon-font dependencies.
 */
internal enum class AppIcon {
    HOME,
    EXPLORE,
    INBOX,
    PROFILE,
    BELL,
    SETTINGS,
    HEART,
    HEART_FILLED,
    SUPPORT,
    STAR,
    STAR_FILLED,
    SHARE,
    COPY,
    CHAT,
    LOCK,
    GLOBE,
    SHIELD,
    SEND,
    BACK,
    CHECK,
    PLUS,
    EDIT,
    BROADCAST,
    TRASH,
    BLOCK,
    SEARCH,
    CLOSE
}

@Composable
internal fun AppGlyph(
    icon: AppIcon,
    modifier: Modifier = Modifier,
    size: Dp = 22.dp,
    tint: Color = LocalContentColor.current
) {
    val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    Canvas(modifier.size(size)) {
        val u = this.size.minDimension / 24f
        val strokeWidth = 1.85f * u
        val stroke = Stroke(width = strokeWidth, cap = StrokeCap.Round, join = StrokeJoin.Round)
        fun p(x: Float, y: Float) = Offset(x * u, y * u)
        fun line(x1: Float, y1: Float, x2: Float, y2: Float) =
            drawLine(tint, p(x1, y1), p(x2, y2), strokeWidth, StrokeCap.Round)

        fun poly(vararg coords: Float, close: Boolean = false, filled: Boolean = false) {
            val path = Path().apply {
                moveTo(coords[0] * u, coords[1] * u)
                var i = 2
                while (i < coords.size) {
                    lineTo(coords[i] * u, coords[i + 1] * u)
                    i += 2
                }
                if (close) close()
            }
            drawPath(path, tint, style = if (filled) Fill else stroke)
        }

        when (icon) {
            AppIcon.HOME -> {
                poly(3.5f, 10.5f, 12f, 3.5f, 20.5f, 10.5f)
                poly(5.5f, 9.5f, 5.5f, 20f, 18.5f, 20f, 18.5f, 9.5f)
                poly(9.5f, 20f, 9.5f, 14f, 14.5f, 14f, 14.5f, 20f)
            }
            AppIcon.EXPLORE -> {
                drawCircle(tint, 8.5f * u, p(12f, 12f), style = stroke)
                poly(15.5f, 8.5f, 13.5f, 13.5f, 8.5f, 15.5f, 10.5f, 10.5f, close = true)
            }
            AppIcon.INBOX -> {
                drawRoundRect(tint, p(3f, 5f), Size(18f * u, 14f * u), CornerRadius(3f * u), style = stroke)
                poly(3.5f, 7f, 12f, 13f, 20.5f, 7f)
            }
            AppIcon.PROFILE -> {
                drawCircle(tint, 3.6f * u, p(12f, 7.5f), style = stroke)
                drawArc(
                    tint,
                    startAngle = 180f,
                    sweepAngle = 180f,
                    useCenter = false,
                    topLeft = p(4.5f, 13.5f),
                    size = Size(15f * u, 12f * u),
                    style = stroke
                )
            }
            AppIcon.BELL -> {
                val path = Path().apply {
                    moveTo(6f, 15.5f)
                    lineTo(6f, 10.5f)
                    cubicTo(6f, 6.8f, 8.7f, 4.5f, 12f, 4.5f)
                    cubicTo(15.3f, 4.5f, 18f, 6.8f, 18f, 10.5f)
                    lineTo(18f, 15.5f)
                    lineTo(20f, 17.5f)
                    lineTo(4f, 17.5f)
                    close()
                }
                val scaled = Path().apply {
                    moveTo(6f * u, 15.5f * u)
                    lineTo(6f * u, 10.5f * u)
                    cubicTo(6f * u, 6.8f * u, 8.7f * u, 4.5f * u, 12f * u, 4.5f * u)
                    cubicTo(15.3f * u, 4.5f * u, 18f * u, 6.8f * u, 18f * u, 10.5f * u)
                    lineTo(18f * u, 15.5f * u)
                    lineTo(20f * u, 17.5f * u)
                    lineTo(4f * u, 17.5f * u)
                    close()
                }
                drawPath(scaled, tint, style = stroke)
                drawArc(tint, 0f, 180f, false, p(9.5f, 18f), Size(5f * u, 3.5f * u), style = stroke)
                path.reset()
            }
            AppIcon.SETTINGS -> {
                drawCircle(tint, 3.2f * u, p(12f, 12f), style = stroke)
                drawCircle(tint, 7.2f * u, p(12f, 12f), style = stroke)
                line(12f, 2.5f, 12f, 4.8f)
                line(12f, 19.2f, 12f, 21.5f)
                line(2.5f, 12f, 4.8f, 12f)
                line(19.2f, 12f, 21.5f, 12f)
                line(5.3f, 5.3f, 6.9f, 6.9f)
                line(17.1f, 17.1f, 18.7f, 18.7f)
                line(18.7f, 5.3f, 17.1f, 6.9f)
                line(6.9f, 17.1f, 5.3f, 18.7f)
            }
            AppIcon.HEART, AppIcon.HEART_FILLED -> {
                val heart = Path().apply {
                    moveTo(12f * u, 20f * u)
                    cubicTo(4f * u, 14.8f * u, 3.5f * u, 9.5f * u, 6.5f * u, 6.5f * u)
                    cubicTo(8.5f * u, 4.5f * u, 11f * u, 5.6f * u, 12f * u, 7.5f * u)
                    cubicTo(13f * u, 5.6f * u, 15.5f * u, 4.5f * u, 17.5f * u, 6.5f * u)
                    cubicTo(20.5f * u, 9.5f * u, 20f * u, 14.8f * u, 12f * u, 20f * u)
                    close()
                }
                drawPath(heart, tint, style = if (icon == AppIcon.HEART_FILLED) Fill else stroke)
            }
            AppIcon.SUPPORT -> {
                line(12f, 3.5f, 12f, 20.5f)
                line(3.5f, 12f, 20.5f, 12f)
                line(6.5f, 6.5f, 17.5f, 17.5f)
                line(17.5f, 6.5f, 6.5f, 17.5f)
            }
            AppIcon.STAR, AppIcon.STAR_FILLED -> {
                poly(
                    12f, 3.5f,
                    14.6f, 8.8f,
                    20.4f, 9.6f,
                    16.2f, 13.7f,
                    17.2f, 19.5f,
                    12f, 16.7f,
                    6.8f, 19.5f,
                    7.8f, 13.7f,
                    3.6f, 9.6f,
                    9.4f, 8.8f,
                    close = true,
                    filled = icon == AppIcon.STAR_FILLED
                )
            }
            AppIcon.SHARE -> {
                drawCircle(tint, 2.3f * u, p(17.5f, 6f), style = stroke)
                drawCircle(tint, 2.3f * u, p(6.5f, 12f), style = stroke)
                drawCircle(tint, 2.3f * u, p(17.5f, 18f), style = stroke)
                line(8.6f, 10.8f, 15.4f, 7.2f)
                line(8.6f, 13.2f, 15.4f, 16.8f)
            }
            AppIcon.COPY -> {
                drawRoundRect(tint, p(8.5f, 8.5f), Size(11.5f * u, 11.5f * u), CornerRadius(2f * u), style = stroke)
                poly(15.5f, 8.5f, 15.5f, 5f, 5f, 5f, 5f, 15.5f, 8.5f, 15.5f)
            }
            AppIcon.CHAT -> {
                poly(4f, 5f, 20f, 5f, 20f, 16f, 11f, 16f, 7f, 20f, 7f, 16f, 4f, 16f, close = true)
                line(8f, 9.5f, 16f, 9.5f)
                line(8f, 12.5f, 13f, 12.5f)
            }
            AppIcon.LOCK -> {
                drawRoundRect(tint, p(5f, 10.5f), Size(14f * u, 9.5f * u), CornerRadius(2.5f * u), style = stroke)
                drawArc(tint, 180f, 180f, false, p(8f, 4.5f), Size(8f * u, 12f * u), style = stroke)
                drawCircle(tint, 1.3f * u, p(12f, 15.2f))
            }
            AppIcon.GLOBE -> {
                drawCircle(tint, 8.5f * u, p(12f, 12f), style = stroke)
                line(3.5f, 12f, 20.5f, 12f)
                drawOval(tint, p(8.5f, 3.5f), Size(7f * u, 17f * u), style = stroke)
            }
            AppIcon.SHIELD -> {
                poly(12f, 3f, 19.5f, 6f, 18.5f, 14.5f, 12f, 21f, 5.5f, 14.5f, 4.5f, 6f, close = true)
                poly(8.8f, 12.2f, 11f, 14.5f, 15.5f, 9.5f)
            }
            AppIcon.SEND -> {
                if (rtl) {
                    poly(21f, 5f, 3f, 12f, 21f, 19f, 17f, 12f, close = true)
                    line(17f, 12f, 3f, 12f)
                } else {
                    poly(3f, 5f, 21f, 12f, 3f, 19f, 7f, 12f, close = true)
                    line(7f, 12f, 21f, 12f)
                }
            }
            AppIcon.BACK -> {
                line(5f, 12f, 19f, 12f)
                if (rtl) poly(13f, 6f, 19f, 12f, 13f, 18f) else poly(11f, 6f, 5f, 12f, 11f, 18f)
            }
            AppIcon.CHECK -> {
                poly(5f, 12.5f, 10f, 17.5f, 19f, 7f)
            }
            AppIcon.PLUS -> {
                line(12f, 5f, 12f, 19f)
                line(5f, 12f, 19f, 12f)
            }
            AppIcon.EDIT -> {
                poly(4f, 20f, 8.5f, 19f, 19f, 8.5f, 15.5f, 5f, 5f, 15.5f, close = true)
            }
            AppIcon.BROADCAST -> {
                drawCircle(tint, 2.2f * u, p(12f, 12f), style = Fill)
                drawArc(tint, -45f, 90f, false, p(7f, 7f), Size(10f * u, 10f * u), style = stroke)
                drawArc(tint, 135f, 90f, false, p(7f, 7f), Size(10f * u, 10f * u), style = stroke)
                drawArc(tint, -45f, 90f, false, p(3.5f, 3.5f), Size(17f * u, 17f * u), style = stroke)
                drawArc(tint, 135f, 90f, false, p(3.5f, 3.5f), Size(17f * u, 17f * u), style = stroke)
            }
            AppIcon.TRASH -> {
                line(4.5f, 7f, 19.5f, 7f)
                poly(9f, 7f, 9.8f, 4.5f, 14.2f, 4.5f, 15f, 7f)
                poly(6.5f, 7f, 7.5f, 20f, 16.5f, 20f, 17.5f, 7f)
                line(10.2f, 11f, 10.2f, 16.5f)
                line(13.8f, 11f, 13.8f, 16.5f)
            }
            AppIcon.BLOCK -> {
                drawCircle(tint, 8.5f * u, p(12f, 12f), style = stroke)
                line(6.2f, 6.2f, 17.8f, 17.8f)
            }
            AppIcon.SEARCH -> {
                drawCircle(tint, 6.8f * u, p(10.8f, 10.8f), style = stroke)
                line(15.8f, 15.8f, 20.5f, 20.5f)
            }
            AppIcon.CLOSE -> {
                line(6f, 6f, 18f, 18f)
                line(18f, 6f, 6f, 18f)
            }
        }
    }
}
