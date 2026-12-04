package dev.forme.english.ui

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import dev.forme.english.R

// 화면 레퍼런스 "밑줄"(today-ref 저장소의 works/2026-11-29-english-app)의 정체성. 이 앱을 위해 만든 완성작이라 그 값이 이 앱의 토큰이다.
// 색 이름은 완성작 styles.css의 변수 이름을 따른다.
@Immutable
data class EnglishColors(
    val surface: Color,
    val card: Color,
    val accent: Color,
    val accentPress: Color,
    val onAccent: Color,
    val ink: Color,
    val muted: Color,
    val line: Color,
    val backdrop: Color,
    // 목표 단어와 단어장 단어의 형광 칠, 헷갈리는 쓰임 설명 칸
    val mark: Color,
    val note: Color,
    val right: Color,
    val rightSoft: Color,
    val wrong: Color,
    val wrongSoft: Color,
)

private val LightColors = EnglishColors(
    surface = Color(0xFFF6F6F5),
    card = Color(0xFFFFFFFF),
    accent = Color(0xFFF2C230),
    accentPress = Color(0xFFDDB028),
    onAccent = Color(0xFF1C1B18),
    ink = Color(0xFF1C1B18),
    muted = Color(0xFF6B6A66),
    line = Color(0xFFE2E1DE),
    backdrop = Color(0xFFECEBE8),
    mark = Color(0xFFFBE7A1),
    note = Color(0xFFFDF3CF),
    right = Color(0xFF1F8A4C),
    rightSoft = Color(0xFFE3F3E8),
    wrong = Color(0xFFC9372C),
    wrongSoft = Color(0xFFFBE6E3),
)

private val DarkColors = EnglishColors(
    surface = Color(0xFF161615),
    card = Color(0xFF21211F),
    accent = Color(0xFFF2C230),
    accentPress = Color(0xFFD9AE2A),
    onAccent = Color(0xFF1C1B18),
    ink = Color(0xFFECEBE7),
    muted = Color(0xFFA3A29D),
    line = Color(0xFF353532),
    backdrop = Color(0xFF2B2B29),
    mark = Color(0xFF5B4A12),
    note = Color(0xFF3A3114),
    right = Color(0xFF5CC98A),
    rightSoft = Color(0xFF15301F),
    wrong = Color(0xFFF07B70),
    wrongSoft = Color(0xFF3A1B18),
)

private val LocalEnglishColors = staticCompositionLocalOf { LightColors }

/** Spoqa Han Sans Neo 하나로 굵기만 나눈다(npm spoqa-han-sans 3.3.0의 Subset 판, SIL Open Font License 1.1). */
val SpoqaHanSansNeo = FontFamily(
    Font(R.font.spoqa_han_sans_neo_regular, FontWeight.Normal),
    Font(R.font.spoqa_han_sans_neo_medium, FontWeight.Medium),
    Font(R.font.spoqa_han_sans_neo_bold, FontWeight.Bold),
)

/** 남은 수, 연속 일수처럼 바뀌는 숫자는 고정폭 숫자로 써서 자리가 흔들리지 않게 한다. */
const val TABULAR_NUMBERS = "tnum"

object Motion {
    // 완성작의 settle 곡선(0.2, 0.9, 0.3, 1). 채점처럼 짧고 분명하게 멈추고 튕기지 않는다.
    val Settle = CubicBezierEasing(0.2f, 0.9f, 0.3f, 1f)
    // 진행 원이 0에서 그려지는 길이(완성작 draw)
    const val DRAW_MS = 500
    // 누름 반응은 tastepin 값(scale 0.95, 120ms ease-out-cubic)을 쓴다. 완성작은 판에 0.985를 썼다.
    val PressEase = CubicBezierEasing(0.215f, 0.61f, 0.355f, 1f)
    const val PRESS_MS = 120
    const val PRESSED_SCALE = 0.95f
    // 정답과 오답 띠가 올라오고 진행 막대가 차는 움직임(완성작 band)
    const val BAND_MS = 220
    // 다음 문제로 넘어갈 때 이전 문제가 밀려나는 움직임(완성작 slide)
    const val SLIDE_MS = 180
    // 선택지가 차례로 올라오는 움직임(완성작 rise와 선택지 간격)
    const val RISE_MS = 260
    const val CHOICE_STAGGER_MS = 40
    // 목표 단어에 형광펜이 그어지는 움직임(완성작 sweep, 문장이 들어온 뒤 180ms 기다림)
    const val SWEEP_MS = 240
    const val SWEEP_DELAY_MS = 180
    // 오답 줄이 좌우로 짧게 흔들리는 길이
    const val SHAKE_MS = 280
    // 바텀시트는 vaul의 곡선과 길이(2026-11-29 사용자 요청 "바텀시트만 vaul 처럼 더 좋게")
    val Sheet = CubicBezierEasing(0.32f, 0.72f, 0f, 1f)
    const val SHEET_MS = 500
}

object EnglishTheme {
    val colors: EnglishColors
        @Composable get() = LocalEnglishColors.current
}

@Composable
fun EnglishTheme(content: @Composable () -> Unit) {
    val colors = if (isSystemInDarkTheme()) DarkColors else LightColors
    CompositionLocalProvider(
        LocalEnglishColors provides colors,
        LocalContentColor provides colors.ink,
        LocalTextStyle provides TextStyle(fontFamily = SpoqaHanSansNeo, color = colors.ink),
        content = content,
    )
}
