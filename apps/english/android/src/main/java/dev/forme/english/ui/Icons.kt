package dev.forme.english.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.dp

// 완성작 ui.tsx의 선 아이콘(24 격자, 선 굵기 1.8, 둥근 끝)을 같은 경로로 옮긴다. 색은 Icon의 tint가 정한다.
private fun strokeIcon(name: String, pathData: String): ImageVector =
    ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
        .addPath(
            pathData = PathParser().parsePathString(pathData).toNodes(),
            fill = null,
            stroke = SolidColor(Color.Black),
            strokeLineWidth = 1.8f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        )
        .build()

object EnglishIcons {
    val Arrow: ImageVector = strokeIcon("arrow", "M5 12h14M13 6l6 6-6 6")
    val Check: ImageVector = strokeIcon("check", "M5 12.5l4.5 4.5L19 7.5")
    val Close: ImageVector = strokeIcon("close", "M6 6l12 12M18 6L6 18")
    val Speaker: ImageVector = strokeIcon("speaker", "M4 9.5h3.5L12 6v12l-4.5-3.5H4z M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11")
    val Today: ImageVector = strokeIcon("today", "M6 5h12a2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2z M4 10h16M9 3v4M15 3v4")
    val Chart: ImageVector = strokeIcon("chart", "M5 19V11M12 19V5M19 19v-6")
}
