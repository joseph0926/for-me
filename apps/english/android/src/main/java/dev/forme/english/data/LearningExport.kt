package dev.forme.english.data

import dev.forme.english.BuildConfig
import java.io.OutputStream
import java.time.Instant
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.encodeToStream

// 기본값과 null도 파일에 남겨 예전 기록에서 알 수 없는 값과 실제 입력을 구별한다.
private val exportJson = Json { encodeDefaults = true }

@Serializable
data class LearningExport(
    val formatVersion: Int = 1,
    val appVersion: String = BuildConfig.VERSION_NAME,
    val exportedAt: String = Instant.now().toString(),
    val sessions: List<SessionRow>,
    val answers: List<AnswerRow>,
    val wordProgress: List<WordProgressRow>,
    val wordbook: List<WordbookRow>,
) {
    @OptIn(ExperimentalSerializationApi::class)
    fun writeTo(output: OutputStream) = exportJson.encodeToStream(this, output)
}
