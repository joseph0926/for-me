package dev.forme.english.ui

import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PathMeasure
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalResources
import androidx.core.graphics.withSave
import dev.forme.english.R
import dev.forme.english.study.DailyAchievement
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random

/** 학습 기록은 이미 저장됐다. 그리기만 하므로 다음 할 일을 가로막지 않는다. */
@Composable
internal fun DailyGlow(result: DailyAchievement, onFinished: () -> Unit, modifier: Modifier) {
    val time = remember(result) { Animatable(0f) }
    val resources = LocalResources.current
    val colors = EnglishTheme.colors
    val scene = remember(result, colors, resources) {
        GlowScene(result, resources.getFont(R.font.spoqa_han_sans_neo_bold), colors.surface.toArgb())
    }
    LaunchedEffect(result) {
        time.animateTo(1f, tween(if (result.milestone) 2000 else 800, easing = LinearEasing))
        onFinished()
    }
    Canvas(modifier) {
        scene.draw(drawContext.canvas.nativeCanvas, size.width, size.height, time.value)
    }
}

private fun Float.phase(start: Float, end: Float) = ((this - start) / (end - start)).coerceIn(0f, 1f)
private fun ease(t: Float) = 1f - (1f - t) * (1f - t) * (1f - t)
private val gold = 0xFFFFC52C.toInt()
private val ivory = 0xFFFFF4BF.toInt()
private val bronze = 0xFF9B480C.toInt()

private class GlowScene(private val result: DailyAchievement, font: Typeface, private val surface: Int) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        typeface = font
        textSize = 120f
    }
    private val face = Path()
    private val random = Random(result.days)
    private val sparks = mutableListOf<Spark>()
    private val gradient = LinearGradient(0f, -45f, 12f, 50f,
        intArrayOf(Color.WHITE, ivory, gold, 0xFFFFA815.toInt(), ivory), null, Shader.TileMode.CLAMP)
    private val halo = RadialGradient(0f, 0f, 155f, 0x99FFA320.toInt(), 0x00FF8D00, Shader.TileMode.CLAMP)
    private val letters = "월화수목금토일"
    private val week = result.week.mapIndexed { i, _ ->
        letters[result.date.minusDays(6L - i).dayOfWeek.value - 1].toString()
    }

    private class Spark(val x: Float, val y: Float, val offset: Float, val radius: Float, val delay: Float)

    init {
        // 자릿수에 관계없이 실제 글자의 외곽과 안쪽 구멍을 따라 빛이 모인다.
        val digits = result.days.toString()
        paint.getTextPath(digits, 0, digits.length, 0f, 0f, face)
        val bounds = RectF()
        @Suppress("DEPRECATION")
        face.computeBounds(bounds, true)
        face.offset(-bounds.centerX(), -bounds.centerY())
        val measure = PathMeasure(face, true)
        val pos = FloatArray(2)
        do {
            var distance = 0f
            while (distance < measure.length) {
                measure.getPosTan(distance, pos, null)
                sparks.add(Spark(pos[0], pos[1], random.nextFloat() - .5f, 1f + random.nextFloat() * 2f, random.nextFloat() * .2f))
                distance += 2.3f
            }
        } while (measure.nextContour())
        paint.textAlign = Paint.Align.CENTER
    }

    fun draw(canvas: Canvas, width: Float, height: Float, t: Float) = canvas.withSave {
        val big = result.milestone
        val scale = if (big) minOf(width / 352f, height / 400f) else minOf(width / 320f, height / 150f)
        val fade = 1f - t.phase(.81f, 1f)
        paint.color = if (big) 0xFF17130D.toInt() else surface
        paint.alpha = ((if (big) 232 else 255) * fade * t.phase(0f, .06f)).toInt()
        drawRect(0f, 0f, width, height, paint)
        translate(width * .5f, height * .5f - if (big) 48f * scale else 0f)
        scale(scale, scale)
        val burst = if (big) t.phase(.2f, .61f) else t
        val gather = if (big) t.phase(.21f, .55f) else t.phase(.02f, .73f)
        if (big) {
            paint.shader = halo
            paint.alpha = (fade * (125 + 120 * (1 - burst))).toInt()
            drawCircle(0f, 0f, 155f, paint)
            paint.shader = null
            shell(this, t, burst)
        }
        val alpha = (fade * 255).toInt()
        paint.color = gold
        paint.alpha = alpha
        drawRoundRect(-72f, 56f, 72f, 61f, 3f, 3f, paint)
        for (s in sparks) {
            val p = ease(gather.phase(s.delay, 1f))
            val x = s.offset * 144f * (1f - p) + s.x * p
            val y = 58f * (1f - p) + s.y * p - 50f * sin(p * PI.toFloat())
            paint.color = if (s.radius > 2.4f) ivory else gold
            paint.alpha = (alpha * (1f - p.phase(.8f, 1f))).toInt()
            drawCircle(x, y, s.radius, paint)
        }
        val reveal = ease(gather.phase(.35f, 1f))
        if (reveal > 0f) {
            paint.alpha = (alpha * reveal).toInt()
            number(this, reveal, paint.alpha)
        }
        if (big) calendar(this, t, alpha)
    }

    // 정면으로 돌아오는 숫자의 단면을 깊이 순서로 겹쳐 옆면을 만든다.
    private fun number(canvas: Canvas, reveal: Float, opacity: Int) = canvas.withSave {
        val angle = (1f - reveal) * 1.15f + .22f
        scale(cos(angle), 1f)
        for (depth in 14 downTo 1) {
            paint.color = if (depth == 1) ivory else bronze
            paint.alpha = opacity
            withSave {
                translate(depth * sin(angle), depth * .42f)
                drawPath(face, paint)
            }
        }
        paint.shader = gradient
        drawPath(face, paint)
        paint.shader = null
    }

    // 안팎 두 겹의 불규칙한 면이 가장자리를 공유한다. 조각마다 다른 축을 따라 벌어진다.
    private class Facet(val shape: Path, val x: Float, val y: Float, val spin: Float, val shade: Int)
    private class Vertex(val x: Float, val y: Float)
    private val facets = if (!result.milestone) emptyList() else buildList<Facet> {
        fun ring(radius: Float, shift: Float) = List(11) { i ->
            val angle = (i + shift + random.nextFloat() * .42f) * 2 * PI / 11
            val r = radius * (.85f + random.nextFloat() * .24f)
            Vertex(cos(angle).toFloat() * r, sin(angle).toFloat() * r)
        }
        fun triangle(a: Vertex, b: Vertex, c: Vertex) {
            val x = (a.x + b.x + c.x) / 3f
            val y = (a.y + b.y + c.y) / 3f
            val shape = Path().apply {
                moveTo(a.x, a.y)
                lineTo(b.x, b.y)
                lineTo(c.x, c.y)
                close()
            }
            add(Facet(shape, x, y, random.nextFloat() * 220f - 110f,
                36 + random.nextInt(28) - ((x + y) * .23f).toInt()))
        }
        val center = Vertex(-9f, 6f)
        val inner = ring(37f, .48f)
        val outer = ring(82f, 0f)
        for (i in outer.indices) {
            val next = (i + 1) % outer.size
            triangle(center, inner[i], inner[next])
            triangle(inner[i], outer[i], outer[next])
            triangle(inner[i], outer[next], inner[next])
        }
    }

    private fun shell(canvas: Canvas, t: Float, burst: Float) {
        if (burst >= 1f) return
        val distance = ease(burst)
        val heat = t.phase(0f, .2f)
        val alpha = ((1f - burst) * 255).toInt()
        for (facet in facets) {
            val x = facet.x
            val y = facet.y
            val travel = heat * .045f + distance * (if (x * x + y * y < 900) 6f else 2.8f)
            canvas.withSave {
                translate(x * travel, y * travel + 90f * burst * burst)
                rotate(facet.spin * distance, x, y)
                scale(1f - distance * .6f, 1f - distance * .25f, x, y)
                val shade = facet.shade
                paint.color = Color.rgb(shade + 12, shade, shade - 8)
                paint.alpha = alpha
                drawPath(facet.shape, paint)
                paint.style = Paint.Style.STROKE
                paint.color = if (facet.spin > 0f) gold else ivory
                paint.alpha = (alpha * heat * .85f).toInt()
                paint.strokeWidth = .3f + heat * 1.2f
                drawPath(facet.shape, paint)
                paint.style = Paint.Style.FILL
                drawCircle(x, y - distance * 52f, 2.4f, paint)
            }
        }
    }

    private fun calendar(canvas: Canvas, t: Float, alpha: Int) {
        paint.color = ivory
        paint.alpha = (alpha * t.phase(.37f, .47f)).toInt()
        paint.textSize = 22f
        canvas.drawText("${result.days}일 연속 달성!", 0f, 101f, paint)
        paint.textSize = 14f
        week.forEachIndexed { i, day ->
            val x = (i - 3) * 42f
            val lit = t.phase(.46f + i * .042f, .54f + i * .042f)
            if (result.week[i]) {
                paint.color = gold
                if (lit > 0f && lit < 1f) {
                    paint.alpha = (alpha * (1f - lit)).toInt()
                    paint.strokeWidth = 1.5f
                    canvas.drawLine(0f, 59f, x * lit, 59f + 87f * lit, paint)
                }
                paint.alpha = (alpha * lit).toInt()
                canvas.drawCircle(x, 146f, 17f * ease(lit), paint)
            }
            paint.color = if (result.week[i] && lit > .5f) Color.BLACK else ivory
            paint.alpha = (alpha * t.phase(.36f, .48f)).toInt()
            canvas.drawText(day, x, 151f, paint)
        }
    }
}
