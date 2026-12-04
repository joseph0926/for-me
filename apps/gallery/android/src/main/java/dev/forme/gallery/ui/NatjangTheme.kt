package dev.forme.gallery.ui

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.forme.gallery.R

/**
 * 오늘의레퍼런스 완성작 "낱장"(today-ref 저장소의 works/2026-11-28-gallery-app/src/styles.css)의 색.
 * 사진이 화면의 색을 정하므로 바탕과 면은 무채색 단계만 쓰고 색은 코발트 강조색 하나에만 둔다.
 * 사진 보기는 테마와 관계없이 검은 바탕이다.
 */
@Immutable
data class NatjangColors(
    val surface: Color,
    val raised: Color,
    val sunken: Color,
    val ink: Color,
    val muted: Color,
    val faint: Color,
    val accent: Color,
    val accentInk: Color,
    val line: Color,
    /** 영구 삭제처럼 되돌릴 수 없는 동작 */
    val danger: Color,
    val dangerInk: Color,
    /** 떠 있는 단위 전환의 그림자 짙기(--shadow의 큰 그림자 알파) */
    val shadowAlpha: Float,
)

private val LightNatjang = NatjangColors(
    surface = Color(0xFFF5F5F4),
    raised = Color(0xFFFFFFFF),
    sunken = Color(0xFFE8E8E6),
    ink = Color(0xFF121212),
    muted = Color(0xFF5D5D5A),
    faint = Color(0xFF8A8A86),
    accent = Color(0xFF2F5BD8),
    accentInk = Color(0xFFFFFFFF),
    line = Color(0xFFDFDFDC),
    danger = Color(0xFFC62A1F),
    dangerInk = Color(0xFFFFFFFF),
    shadowAlpha = 0.14f,
)

private val DarkNatjang = NatjangColors(
    surface = Color(0xFF0E0E0F),
    raised = Color(0xFF19191B),
    sunken = Color(0xFF232326),
    ink = Color(0xFFF3F3F2),
    muted = Color(0xFFA5A5A1),
    faint = Color(0xFF76767A),
    accent = Color(0xFF7F9DFF),
    accentInk = Color(0xFF071233),
    line = Color(0xFF2B2B2E),
    danger = Color(0xFFFF7B6E),
    dangerInk = Color(0xFF2A0905),
    shadowAlpha = 0.55f,
)

private val LocalNatjangColors = staticCompositionLocalOf { LightNatjang }

object Natjang {
    val colors: NatjangColors
        @Composable get() = LocalNatjangColors.current

    /** 앨범 카드, 시트, 단추의 모서리. 사진 칸은 모서리 없이 2dp 간격으로 붙인다. */
    val shape = RoundedCornerShape(6.dp)

    /** 단위 전환에서 고른 칸 표시의 모서리 */
    val thumbShape = RoundedCornerShape(4.dp)

    /** 알림 띠. 밝고 어두운 화면 모두 짙은 띠다. */
    val inverse = Color(0xFF1C1C1E)

    /** 검은 사진 보기와 알림 띠 위의 강조색. 테마와 관계없이 어두운 화면 값을 쓴다. */
    val accentOnStage = Color(0xFF7F9DFF)
}

/** 정체성 곡선(0.25, 1, 0.5, 1). 막대가 나타나고 사라지는 데 180ms, 고른 칸 표시가 옆으로 미끄러지는 데 200ms. */
object NatjangMotion {
    val settle = CubicBezierEasing(0.25f, 1f, 0.5f, 1f)
    const val QUICK_MILLIS = 180
    const val THUMB_MILLIS = 200

    /** 아래에서 올라오는 시트와 사진 정보(곡선 300ms, 스프링 없음) */
    const val SHEET_MILLIS = 300

    /** 알림 띠가 아래에서 들어오고 나가는 곡선(300ms)과 머무는 시간(되돌리기를 누를 수 있는 시간) */
    val toastEasing = CubicBezierEasing(0.25f, 0.1f, 0.25f, 1f)
    const val TOAST_MILLIS = 300
    const val TOAST_SHOWN_MILLIS = 5000L
}

/** SUIT 가변 서체 한 파일을 굵기마다 다르게 읽는다(SIL Open Font License 1.1, npm @sun-typeface/suit 2.0.5). */
@OptIn(ExperimentalTextApi::class)
private val Suit = FontFamily(
    listOf(400, 500, 600, 700).map { weight ->
        Font(R.font.suit, FontWeight(weight), variationSettings = FontVariation.Settings(FontVariation.weight(weight)))
    },
)

/** 사진 위 흰 글자. 밝은 사진에서도 읽히도록 그림자를 얇게 준다(styles.css의 on-photo). */
private val PhotoShadow = Shadow(Color.Black.copy(alpha = 0.45f), offset = Offset(0f, 2f), blurRadius = 4f)

/** 장수, 재생 길이처럼 자리가 맞아야 하는 숫자(tabular-nums) */
private const val TABULAR = "tnum"

/** 낱장의 글자 크기와 굵기. SUIT 한 서체로 굵기만 나눈다. 영문 대문자 머리말은 쓰지 않는다. */
object NatjangType {
    val screenTitle = TextStyle(fontFamily = Suit, fontWeight = FontWeight.Bold, fontSize = 30.sp, lineHeight = 34.5.sp, letterSpacing = (-0.025).em)
    val subtitle = TextStyle(fontFamily = Suit, fontSize = 13.sp, fontFeatureSettings = TABULAR)
    val body = TextStyle(fontFamily = Suit, fontSize = 15.sp, lineHeight = 23.25.sp)
    val bar = TextStyle(fontFamily = Suit, fontSize = 14.sp)
    val action = TextStyle(fontFamily = Suit, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
    val unit = TextStyle(fontFamily = Suit, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
    val heroTitle = TextStyle(
        fontFamily = Suit,
        fontWeight = FontWeight.Bold,
        fontSize = 26.sp,
        lineHeight = 32.sp,
        letterSpacing = (-0.02).em,
        color = Color.White,
        shadow = PhotoShadow,
    )
    val cardTitle = heroTitle.copy(letterSpacing = (-0.025).em)
    val cardTitleLarge = cardTitle.copy(fontSize = 40.sp, lineHeight = 48.sp)
    val photoCount = TextStyle(
        fontFamily = Suit,
        fontWeight = FontWeight.SemiBold,
        fontSize = 13.sp,
        fontFeatureSettings = TABULAR,
        color = Color.White,
        shadow = PhotoShadow,
    )
    val duration = photoCount.copy(fontSize = 11.sp)
    val sectionTitle = TextStyle(fontFamily = Suit, fontWeight = FontWeight.Bold, fontSize = 17.sp, lineHeight = 22.sp)
    val rowTitle = TextStyle(fontFamily = Suit, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
    val caption = TextStyle(fontFamily = Suit, fontSize = 14.sp, fontFeatureSettings = TABULAR)
    val captionStrong = caption.copy(fontWeight = FontWeight.SemiBold)
    val small = TextStyle(fontFamily = Suit, fontSize = 13.sp, fontFeatureSettings = TABULAR)
    val tiny = TextStyle(fontFamily = Suit, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = TABULAR)
    val tab = TextStyle(fontFamily = Suit, fontSize = 11.sp)
    val headerAction = TextStyle(fontFamily = Suit, fontWeight = FontWeight.Bold, fontSize = 15.sp, fontFeatureSettings = TABULAR)
    val plusCount = TextStyle(fontFamily = Suit, fontWeight = FontWeight.Bold, fontSize = 24.sp, fontFeatureSettings = TABULAR, color = Color.White)
}

/**
 * 낱장 정체성. 휴대폰의 어두운 화면 설정을 따른다. Material 구성 요소와 기본 글자(사진 보기 위 막대 포함)도 SUIT를 쓴다.
 */
@Composable
fun NatjangTheme(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    val colors = if (dark) DarkNatjang else LightNatjang
    val scheme = if (dark) {
        darkColorScheme(primary = colors.accent, onPrimary = colors.accentInk, background = colors.surface, surface = colors.surface)
    } else {
        lightColorScheme(primary = colors.accent, onPrimary = colors.accentInk, background = colors.surface, surface = colors.surface)
    }
    val base = Typography()
    CompositionLocalProvider(LocalNatjangColors provides colors) {
        MaterialTheme(
            colorScheme = scheme.copy(onBackground = colors.ink, onSurface = colors.ink, onSurfaceVariant = colors.muted),
            typography = base.copy(
                bodyLarge = base.bodyLarge.copy(fontFamily = Suit),
                bodyMedium = base.bodyMedium.copy(fontFamily = Suit),
                labelLarge = base.labelLarge.copy(fontFamily = Suit),
            ),
            shapes = Shapes(
                extraSmall = Natjang.shape,
                small = Natjang.shape,
                medium = Natjang.shape,
                large = Natjang.shape,
                extraLarge = Natjang.shape,
            ),
            content = content,
        )
    }
}
