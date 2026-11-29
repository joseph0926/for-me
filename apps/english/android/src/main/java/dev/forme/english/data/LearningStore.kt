package dev.forme.english.data

import androidx.room.withTransaction
import dev.forme.english.study.Answered
import dev.forme.english.study.FinishedSession
import dev.forme.english.study.LearningRecords
import dev.forme.english.study.SessionKind
import dev.forme.english.study.WordProgress
import dev.forme.english.study.nextDue
import dev.forme.english.study.nextStage
import java.time.LocalDate
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine

/** 저장할 때 쓰는 학습 종류 이름. 이름을 바꾸면 기존 기록을 읽지 못하므로 바꾸지 않는다. */
val SessionKind.code: String
    get() = when (this) {
        SessionKind.Review -> "review"
        SessionKind.Learn -> "learn"
        SessionKind.Reading -> "reading"
        SessionKind.Short -> "short"
    }

private fun sessionKindOf(code: String): SessionKind? = SessionKind.entries.firstOrNull { it.code == code }

/**
 * 학습 기록을 읽고 쓰는 곳. 화면은 records로 기록을 보고, 학습 화면은 아래 함수로 답과 마침을 남긴다.
 * 답과 단어장 넣기는 할 때마다 바로 저장하므로 중간에 그만두거나 앱이 닫혀도 남는다.
 */
class LearningStore(private val database: LearningDatabase) {
    private val dao = database.dao()

    val records: Flow<LearningRecords> = combine(
        dao.progress(),
        dao.wordbook(),
        dao.finishedSessions(),
        dao.secondsByDay(),
        dao.reviewedByDay(),
    ) { progress, wordbook, sessions, seconds, reviewed ->
        LearningRecords(
            words = progress.map {
                WordProgress(it.wordId, it.stage, it.dueEpochDay?.let(LocalDate::ofEpochDay), LocalDate.ofEpochDay(it.introducedEpochDay))
            },
            wordbook = wordbook.map { it.wordId },
            // 알 수 없는 종류(나중 버전이 쓴 기록)는 건너뛰고 나머지는 그대로 읽는다.
            sessions = sessions.mapNotNull { row ->
                val kind = sessionKindOf(row.kind) ?: return@mapNotNull null
                val day = row.finishedEpochDay ?: return@mapNotNull null
                FinishedSession(kind, LocalDate.ofEpochDay(day), row.passageId)
            },
            studySeconds = seconds.associate { LocalDate.ofEpochDay(it.epochDay) to it.seconds },
            reviewedByDay = reviewed.associate { LocalDate.ofEpochDay(it.epochDay) to it.count },
        )
    }

    suspend fun startSession(kind: SessionKind, nowMillis: Long, today: LocalDate, passageId: String? = null): Long =
        dao.insertSession(SessionRow(kind = kind.code, startedAtMillis = nowMillis, epochDay = today.toEpochDay(), passageId = passageId))

    /** 답 하나를 남기고, 일정에 세는 답이면 그 단어의 복습 단계와 다음 날짜를 바꾼다. */
    suspend fun recordAnswer(sessionId: Long, answered: Answered, nowMillis: Long, today: LocalDate) {
        database.withTransaction {
            dao.insertAnswer(
                AnswerRow(
                    sessionId = sessionId,
                    wordId = answered.wordId,
                    grade = answered.grade.code,
                    scheduled = answered.scheduled,
                    answeredAtMillis = nowMillis,
                    answeredEpochDay = today.toEpochDay(),
                    format = answered.format.code,
                ),
            )
            if (!answered.scheduled) return@withTransaction
            // 복습 대상이 아닌 단어의 답은 일정을 만들지 않는다(정상 흐름에서는 생기지 않음).
            val current = dao.progressOf(answered.wordId) ?: return@withTransaction
            val stage = nextStage(current.stage, answered.grade)
            dao.upsertProgress(current.copy(stage = stage, dueEpochDay = nextDue(stage, today)?.toEpochDay()))
        }
    }

    suspend fun finishSession(sessionId: Long, nowMillis: Long, today: LocalDate, seconds: Int, score: Int? = null) {
        dao.finishSession(sessionId, nowMillis, today.toEpochDay(), seconds, score)
    }

    suspend fun closeSession(sessionId: Long, seconds: Int) {
        dao.closeSession(sessionId, seconds)
    }

    /** 새 단어 익히기를 마치면 익힌 단어를 첫 간격(내일)에 넣고 단어장에서 뺀다. 중간에 그만두면 부르지 않는다. */
    suspend fun finishLearning(sessionId: Long, wordIds: List<String>, nowMillis: Long, today: LocalDate, seconds: Int) {
        database.withTransaction {
            val firstStage = 1
            dao.insertProgressIfAbsent(
                wordIds.map { WordProgressRow(it, firstStage, nextDue(firstStage, today)?.toEpochDay(), today.toEpochDay()) },
            )
            dao.removeFromWordbook(wordIds)
            dao.finishSession(sessionId, nowMillis, today.toEpochDay(), seconds, null)
        }
    }

    suspend fun addToWordbook(wordId: String, nowMillis: Long) {
        dao.addToWordbook(WordbookRow(wordId, nowMillis))
    }

    suspend fun removeFromWordbook(wordId: String) {
        dao.removeFromWordbook(listOf(wordId))
    }
}
