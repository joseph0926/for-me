package dev.forme.english.study

import dev.forme.english.pack.Passage
import dev.forme.english.pack.PassageKind
import dev.forme.english.pack.Question
import dev.forme.english.pack.QuestionKind
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RecordAndReadingTest {
    private val today = LocalDate.of(2026, 11, 29)

    @Test
    fun `다음 날 기억은 기간별로 채점한 첫 답만 나누고 기존 단어와 미채점을 구분한다`() {
        val records = LearningRecords(
            words = listOf(
                WordProgress("old", 1, today, today.minusDays(1)),
                WordProgress("yes", 2, null, today.minusDays(1), true),
                WordProgress("unrated", 1, today, today.minusDays(1), true),
                WordProgress("absent", 1, today, today.minusDays(1), true),
                WordProgress("last-week", 2, null, today.minusDays(8), true),
            ),
            recallByDay = mapOf(today to RecallCounts(1, 1, 1), today.minusDays(7) to RecallCounts(0, 1, 0)),
        )
        val summary = recordSummary(records, today)
        assertEquals(RecallPeriod(1, 1, 1, 3), summary.recallWeek)
        assertEquals(100, summary.recallWeek.percent)
        assertEquals(RecallPeriod(0, 1, 0, 1), summary.previousRecallWeek)
        assertEquals(null, recordSummary(LearningRecords(), today).recallWeek.percent)
    }

    @Test
    fun `기록의 7일은 오늘로 끝나고 공부한 초는 분으로 올림한다`() {
        val records = LearningRecords(
            studyTime = mapOf(today to StudyTime(61), today.minusDays(6) to StudyTime(1_800), today.minusDays(7) to StudyTime(3_000)),
            reviewedByDay = mapOf(today to 8),
            sessions = listOf(FinishedSession(SessionKind.Reading, today, "day01")),
        )
        val summary = recordSummary(records, today)
        assertEquals(today.minusDays(6), summary.week.first().date)
        assertEquals(today, summary.week.last().date)
        assertEquals(2, summary.week.last().minutes)
        assertEquals(32, summary.weekMinutes)
        assertEquals(8, summary.weekReviewed)
        assertEquals(1, summary.weekPassages)
        assertEquals(1, summary.goalDays)
    }

    @Test
    fun `이번 주 목표 원은 175분을 넘기면 가득 차고 백분율은 그대로 적는다`() {
        val records = LearningRecords(studyTime = (0..6).associate { today.minusDays(it.toLong()) to StudyTime(40 * 60) })
        val summary = recordSummary(records, today)
        assertEquals(1f, summary.weekRatio)
        assertEquals(160, summary.weekPercent)
    }

    @Test
    fun `단어 기억은 1주 간격 전까지 익히는 중, 그 뒤 졸업 전까지 1주 넘게 기억, 졸업으로 나눈다`() {
        val day = today.minusDays(1)
        val records = LearningRecords(
            words = listOf(
                WordProgress("a", 1, today, day),
                WordProgress("b", 3, today, day),
                WordProgress("c", 4, today, day),
                WordProgress("d", 5, today, day),
                WordProgress("e", GRADUATED_STAGE, null, day),
            ),
        )
        assertEquals(MemoryCounts(learning = 2, lasting = 2, graduated = 1), recordSummary(records, today).memory)
    }

    @Test
    fun `공부한 날은 학습을 끝까지 마친 날이고 달력에는 이번 달 날만 둔다`() {
        val records = LearningRecords(
            sessions = listOf(
                FinishedSession(SessionKind.Review, today),
                FinishedSession(SessionKind.Learn, today),
                FinishedSession(SessionKind.Review, LocalDate.of(2026, 10, 31)),
            ),
        )
        val summary = recordSummary(records, today)
        assertEquals(2, summary.totalStudiedDays)
        assertEquals(setOf(today), summary.studiedThisMonth)
    }

    private val passage = Passage(
        id = "day01",
        day = 1,
        kind = PassageKind.Tech,
        topic = "주제",
        title = "Title",
        text = "",
        glossary = emptyMap(),
        questions = QuestionKind.entries.mapIndexed { index, kind -> Question(kind, "질문", null, listOf("가", "나", "다"), index % 3, "", "") },
    )

    @Test
    fun `지문은 읽은 뒤 문제 넷을 하나씩 풀고 맞힌 수를 센다`() {
        var run = ReadingRun(passage)
        assertFalse(run.needsCloseConfirm)
        run = run.startQuestions()
        assertTrue(run.needsCloseConfirm)
        listOf(0, 0, 2, 0).forEach { choice -> run = run.choose(choice).next() }
        assertEquals(ReadingPhase.Summary, run.phase)
        // 정답은 0, 1, 2, 0번이라 둘째 문제만 틀렸다
        assertEquals(3, run.score)
    }

    @Test
    fun `이미 고른 문제는 다시 고를 수 없고 고르기 전에는 다음으로 가지 않는다`() {
        val run = ReadingRun(passage).startQuestions()
        assertEquals(run, run.next())
        val chosen = run.choose(1)
        assertEquals(chosen, chosen.choose(0))
    }
}
