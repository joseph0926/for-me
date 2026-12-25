package dev.forme.english.data

import dev.forme.english.study.reviewedWordsByDay
import androidx.room.withTransaction
import dev.forme.english.pack.Pack
import dev.forme.english.study.StudyTime
import dev.forme.english.study.TaskKind
import dev.forme.english.study.TodayTask
import dev.forme.english.study.readingTasks
import dev.forme.english.study.Answered
import dev.forme.english.study.Grade
import dev.forme.english.study.FIRST_REVIEW_SENTENCE
import dev.forme.english.study.FinishedSession
import dev.forme.english.study.LearningRecords
import dev.forme.english.study.RecallCounts
import dev.forme.english.study.QuizFormat
import dev.forme.english.study.SessionItem
import dev.forme.english.study.SessionKind
import dev.forme.english.study.WordProgress
import dev.forme.english.study.WordSession
import dev.forme.english.study.nextDue
import dev.forme.english.study.nextStage
import java.time.LocalDate
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine

/** 저장할 때 쓰는 학습 종류 이름. 이름을 바꾸면 기존 기록을 읽지 못하므로 바꾸지 않는다. */
val SessionKind.code: String
    get() = when (this) {
        SessionKind.Retry -> "review_retry"
    SessionKind.Review -> "review"
        SessionKind.Learn -> "learn"
        SessionKind.Reading -> "reading"
        SessionKind.Short -> "short"
    }

private fun sessionKindOf(code: String): SessionKind? = SessionKind.entries.firstOrNull { it.code == code }

private fun sessionRecords(rows: List<SessionRow>) = LearningRecords(
    sessions = rows.mapNotNull { row ->
        val kind = sessionKindOf(row.kind) ?: return@mapNotNull null
        val day = row.finishedEpochDay ?: return@mapNotNull null
        FinishedSession(kind, LocalDate.ofEpochDay(day), row.passageId, row.score, row.retryChangedDetail)
    },
    studyTime = rows.groupBy { LocalDate.ofEpochDay(it.epochDay) }.mapValues { (_, sessions) ->
        StudyTime(
            wordSeconds = sessions.filter { it.kind == SessionKind.Learn.code || it.kind == SessionKind.Review.code || it.kind == SessionKind.Retry.code }.sumOf { it.seconds },
            readingSeconds = sessions.filter { it.kind == SessionKind.Short.code || it.kind == SessionKind.Reading.code }.sumOf { it.seconds },
        )
    },
)

/**
 * 학습 기록을 읽고 쓰는 곳. 화면은 records로 기록을 보고, 학습 화면은 아래 함수로 답과 마침을 남긴다.
 * 답과 단어장 넣기는 할 때마다 바로 저장하므로 중간에 그만두거나 앱이 닫혀도 남는다.
 */
class LearningStore(private val database: LearningDatabase) {
    private val dao = database.dao()

    /** 당일 재연습 목록과 달리 새 단어 학습과 오래전 복습의 마지막 배열 답도 이어 간다. */
    suspend fun selectArrangements(session: WordSession): WordSession {
        val ids = session.queue.filter { it.format == QuizFormat.Arrange }.map { it.word.id }
        if (ids.isEmpty()) return session
        val last = dao.lastArrangements(ids).associateBy { it.wordId }
        return session.copy(queue = session.queue.map { item ->
            if (item.format == QuizFormat.Arrange) {
                item.copy(sentenceIndex = last[item.word.id]?.nextIndex() ?: 0)
            } else item
        })
    }

    suspend fun exportSnapshot(): LearningExport = database.withTransaction {
        LearningExport(
            sessions = dao.sessionsForExport(),
            answers = dao.answersForExport(),
            wordProgress = dao.progressForExport(),
            wordbook = dao.wordbookForExport(),
        )
    }

    private val activity = combine(
        dao.progress(),
        dao.wordbook(),
        dao.planningSessions(),
        dao.reviewedByDay(),
    ) { progress, wordbook, sessions, reviewed ->
        sessionRecords(sessions).copy(
            words = progress.map {
                WordProgress(it.wordId, it.stage, it.dueEpochDay?.let(LocalDate::ofEpochDay), LocalDate.ofEpochDay(it.introducedEpochDay), it.reservedRecallSentence)
            },
            wordbook = wordbook.map { it.wordId },
            reviewedByDay = reviewed.associate { LocalDate.ofEpochDay(it.epochDay) to it.count },
        )
    }

    val records: Flow<LearningRecords> = combine(
        activity, dao.nextDayChecks(), dao.reviewAttempts(LocalDate.now().minusDays(8).toEpochDay()),
    ) { records, checks, attempts ->
        records.copy(reviewWords = reviewedWordsByDay(attempts), recallByDay = checks.associate {
            LocalDate.ofEpochDay(it.epochDay) to RecallCounts(it.recalled, it.attempted - it.unrated, it.unrated)
        })
    }

    /** 첫 답을 저장한 뒤에만 뜻을 공개한다. 확인 중에 앱을 닫으면 미채점으로 남는다. */
    suspend fun submitMeaning(sessionId: Long, item: SessionItem, scheduled: Boolean, response: String, now: Long, today: LocalDate): Long =
        database.withTransaction {
            val day = today.toEpochDay()
            val progress = if (scheduled) dao.progressOf(item.word.id) else null
            val nextDay = progress?.reservedRecallSentence == true && progress.introducedEpochDay + 1 == day &&
                item.sentenceIndex == FIRST_REVIEW_SENTENCE && !dao.hasNextDayCheck(item.word.id)
            val unknown = response.isBlank()
            val id = dao.insertAnswer(
                AnswerRow(
                    sessionId = sessionId,
                    wordId = item.word.id,
                    grade = if (unknown) Grade.Fail.code else "unrated",
                    scheduled = unknown && scheduled,
                    answeredAtMillis = now,
                    answeredEpochDay = day,
                    format = item.format.code,
                    firstResponse = response,
                    sentenceIndex = item.sentenceIndex.takeUnless { item.format == QuizFormat.WordMeaning },
                    nextDayCheck = nextDay,
                    usedHint = false,
                ),
            )
            if (unknown && scheduled) advanceSchedule(item.word.id, Grade.Fail, today)
            id
        }

    suspend fun repeatedMeaningError(wordId: String, answerId: Long, response: String) =
        response.isNotBlank() && dao.repeatedMeaningError(wordId, answerId, response.trim())

    suspend fun startSession(kind: SessionKind, nowMillis: Long, today: LocalDate, passageId: String? = null): Long =
        dao.insertSession(SessionRow(kind = kind.code, startedAtMillis = nowMillis, epochDay = today.toEpochDay(), passageId = passageId))

    /** 홈 표시 뒤에 날짜나 분량이 달라졌으면 이전 판을 눌러도 새 회차를 시작하지 않는다. */
    suspend fun startReadingSession(task: TodayTask, pack: Pack, nowMillis: Long, today: LocalDate): Long? =
        database.withTransaction {
            val records = sessionRecords(dao.currentPlanningSessions())
            val current = readingTasks(pack, records, today).firstOrNull { it.kind == task.kind }
            val passage = current?.passage ?: return@withTransaction null
            if (!current.canStart || task.passage != passage) return@withTransaction null
            val kind = if (task.kind == TaskKind.Short) SessionKind.Short else SessionKind.Reading
            startSession(kind, nowMillis, today, passage.id)
        }

    /** 답 하나를 남기고, 일정에 세는 답이면 그 단어의 복습 단계와 다음 날짜를 바꾼다. */
    suspend fun recordAnswer(sessionId: Long, answered: Answered, nowMillis: Long, today: LocalDate,
        sentenceIndex: Int, response: String, usedHint: Boolean, meaningAnswerId: Long?) {
        database.withTransaction {
            if (meaningAnswerId != null) {
                if (dao.rateMeaning(meaningAnswerId, sessionId, answered.grade.code, answered.scheduled) == 0) return@withTransaction
            } else {
                dao.insertAnswer(
                    AnswerRow(
                        sessionId = sessionId,
                        wordId = answered.wordId,
                        grade = answered.grade.code,
                        scheduled = answered.scheduled,
                        answeredAtMillis = nowMillis,
                        answeredEpochDay = today.toEpochDay(),
                        format = answered.format.code,
                        sentenceIndex = sentenceIndex,
                        firstResponse = response,
                        usedHint = usedHint,
                    ),
                )
            }
            if (answered.scheduled) advanceSchedule(answered.wordId, answered.grade, today)
        }
    }

    private suspend fun advanceSchedule(wordId: String, grade: Grade, today: LocalDate) {
        val current = dao.progressOf(wordId) ?: return
        if (current.dueEpochDay == null || current.dueEpochDay > today.toEpochDay()) return
        val stage = nextStage(current.stage, grade)
        dao.upsertProgress(current.copy(stage = stage, dueEpochDay = nextDue(stage, today)?.toEpochDay()))
    }

    suspend fun finishSession(sessionId: Long, nowMillis: Long, today: LocalDate, seconds: Int, score: Int? = null, retryChangedDetail: Boolean = false) {
        dao.finishSession(sessionId, nowMillis, today.toEpochDay(), seconds, score, retryChangedDetail)
    }

    suspend fun closeSession(sessionId: Long, seconds: Int) {
        dao.closeSession(sessionId, seconds)
    }

    /** 새 단어 익히기를 마치면 익힌 단어를 첫 간격(내일)에 넣고 단어장에서 뺀다. 중간에 그만두면 부르지 않는다. */
    suspend fun finishLearning(sessionId: Long, wordIds: List<String>, recalledIds: Set<String>, nowMillis: Long, today: LocalDate, seconds: Int) {
        database.withTransaction {
            dao.insertProgressIfAbsent(
                wordIds.map { wordId ->
                    val stage = if (wordId in recalledIds) 1 else 0
                    WordProgressRow(wordId, stage, today.plusDays(1).toEpochDay(), today.toEpochDay(), reservedRecallSentence = true)
                },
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
