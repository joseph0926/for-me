package dev.forme.english.study

import dev.forme.english.pack.Pack
import java.time.LocalDate

/** 예정 복습과 당일 재연습을 답한 순서대로 읽는다. 첫 답과 당일에 고친 답을 구별한다. */
data class ReviewAttempt(
    val wordId: String,
    val answeredEpochDay: Long,
    val format: String,
    val grade: String,
    val scheduled: Boolean,
    val sentenceIndex: Int?,
    val id: Long,
    val regularReview: Boolean,
)

data class ReviewedWord(val wordId: String, val attempts: List<ReviewAttempt>) {
    private val meanings = attempts.filter { it.format == QuizFormat.Meaning.code }
    private val spellings = attempts.filter { it.format == QuizFormat.Spell.code }
    val firstMeaning = meanings.firstOrNull { it.regularReview && (it.scheduled || it.grade == "unrated") }
    val missedMeaning = meanings.any { it.grade == Grade.Fail.code }
    private val missedSpelling = spellings.any { it.grade == Grade.Fail.code || it.grade == Grade.Hinted.code }
    val needsPractice = missedMeaning || missedSpelling
    val practiceFormat = when {
        missedMeaning && meanings.lastOrNull { it.grade != "unrated" }?.grade != Grade.Pass.code -> QuizFormat.Meaning
        missedSpelling -> QuizFormat.Spell
        else -> QuizFormat.Meaning
    }
    val stillMissed = when (practiceFormat) {
        QuizFormat.Spell -> spellings.lastOrNull()?.grade != Grade.Pass.code
        else -> meanings.lastOrNull { it.grade != "unrated" }?.grade != Grade.Pass.code
    }

    fun nextSentence(format: QuizFormat, count: Int): Int {
        val last = attempts.lastOrNull { it.format == format.code }?.sentenceIndex ?: 0
        return (last + 1) % count
    }
}

fun reviewedWordsByDay(rows: List<ReviewAttempt>): Map<LocalDate, List<ReviewedWord>> =
    rows.groupBy { LocalDate.ofEpochDay(it.answeredEpochDay) }.mapValues { (_, day) ->
        day.groupBy { it.wordId }.mapNotNull { (id, answers) ->
            // 사이 채우기 문제는 이 날의 복습 대상이 아니다. 미채점 첫 답은 다음 날 통계에 남긴다.
            ReviewedWord(id, answers).takeIf { it.firstMeaning != null }
        }
    }

fun practiceWords(pack: Pack, records: LearningRecords, day: LocalDate): List<ReviewedWord> {
    val available = pack.words.mapTo(mutableSetOf()) { it.id }
    val reviewed = records.reviewWords[day].orEmpty().filter { it.wordId in available && it.attempts.any { a -> a.scheduled } }
    val missed = reviewed.filter { it.needsPractice }
    return missed.ifEmpty { reviewed }.sortedWith(compareBy<ReviewedWord> { !it.stillMissed }.thenBy { it.attempts.last().id })
}

data class RecoveryDay(val date: LocalDate, val missed: Int, val checked: Int, val recalled: Int, val wordSeconds: Int)

fun recoveryDay(records: LearningRecords, day: LocalDate): RecoveryDay {
    val missed = records.reviewWords[day.minusDays(1)].orEmpty()
        .filter { it.firstMeaning?.grade == Grade.Fail.code }.map { it.wordId }.toSet()
    val first = records.reviewWords[day].orEmpty().filter { it.wordId in missed }.mapNotNull { it.firstMeaning }
    return RecoveryDay(day, missed.size, first.count { it.grade == Grade.Pass.code || it.grade == Grade.Fail.code },
        first.count { it.grade == Grade.Pass.code }, records.studyTime[day]?.wordSeconds ?: 0)
}
