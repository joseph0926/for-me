package dev.forme.english.study

import dev.forme.english.pack.BaseList
import dev.forme.english.pack.Pack
import dev.forme.english.pack.Sentence
import dev.forme.english.pack.Word
import java.time.LocalDate
import org.junit.Assert.*
import org.junit.Test

class ReviewPracticeTest {
    private val day = LocalDate.of(2026, 12, 7)
    private fun word(id: String) = Word(id, id, "", "뜻", (1..3).map { Sentence("A [[$id]] $it", "") }, emptyList())
    private val words = listOf("explicit", "resident", "considerable", "new").map(::word)
    private val pack = Pack(words, emptyList(), BaseList(listOf("new"), emptyList()))

    private fun answer(id: Long, word: String, grade: String, scheduled: Boolean = false,
        format: String = "meaning", date: LocalDate = day, regular: Boolean = true) =
        ReviewAttempt(word, date.toEpochDay(), format, grade, scheduled, 2, id, regular)

    @Test fun `오답이 있어도 새 단어를 열고 10분 뒤에도 맞힌 단어까지 다시 연습한다`() {
        val attempts = listOf(answer(1, "explicit", "fail", true), answer(2, "resident", "pass", true),
            answer(3, "resident", "fail", format = "spell"))
        val records = LearningRecords(reviewWords = reviewedWordsByDay(attempts))
        val plan = todayPlan(pack, records, day)
        assertTrue(plan.tasks.first { it.kind == TaskKind.Learn }.canStart)
        assertEquals(2, plan.practice!!.remaining)
        val afterGoal = todayPlan(pack, records.copy(studyTime = mapOf(day to StudyTime(700))), day)
        assertTrue(afterGoal.practice!!.canStart)
        val targets = practiceWords(pack, records, day)
        val retry = WordSession.retry(targets.map { word(it.wordId) to it })
        assertEquals(listOf(QuizFormat.Meaning, QuizFormat.Spell), retry.queue.map { it.format })
        val (answered, saved) = retry.checkMeaning("명시적인", 4).answer("pass", 0)
        assertEquals(false, saved!!.scheduled)
        assertNull(answered.nextReview)
        val allCorrect = records.copy(reviewWords = reviewedWordsByDay(listOf(answer(1, "resident", "pass", true))))
        assertEquals("오늘 복습 다시 하기", todayPlan(pack, allCorrect, day).practice!!.practiceLabel)
    }

    @Test fun `당일 교정과 다음 날 재시도는 다음 날 첫 답을 덮어쓰지 않는다`() {
        val yesterday = day.minusDays(1)
        val attempts = listOf(
            answer(1, "explicit", "fail", true, date = yesterday),
            answer(2, "resident", "fail", true, date = yesterday),
            answer(3, "considerable", "fail", true, date = yesterday),
            answer(4, "explicit", "pass", date = yesterday, regular = false),
            answer(5, "explicit", "fail", true), answer(6, "explicit", "pass", regular = false),
            answer(7, "resident", "pass", true), answer(8, "considerable", "unrated"),
            answer(9, "considerable", "pass", true),
        )
        val records = LearningRecords(reviewWords = reviewedWordsByDay(attempts), studyTime = mapOf(day to StudyTime(429)))
        assertEquals(RecoveryDay(day, 3, 2, 1, 429), recoveryDay(records, day))
    }

    @Test fun `같은 오답에는 다른 두 문제 뒤에 새 예문을 주고 복습 일정은 보존한다`() {
        val attempt = answer(1, "explicit", "fail", true)
        val target = words.first() to ReviewedWord("explicit", listOf(attempt))
        val session = WordSession.retry(listOf(target), words.drop(1))
        val (miss, _) = session.checkMeaning("엄격한", 42).answer("fail", 0)
        val changed = miss.revisitRepeatedError()
        assertTrue(changed.repeatedError)
        assertEquals(2, changed.queue.drop(1).dropLast(1).map { it.word.id }.distinct().size)
        assertNotEquals(session.item.sentenceIndex, changed.queue.last().sentenceIndex)
        val last = changed.copy(position = changed.queue.lastIndex, phase = Phase.Recall)
        assertFalse(last.checkMeaning("명시적인", 43).answer("pass", 0).second!!.scheduled)
        assertEquals(last.queue, last.revisitRepeatedError().queue)
    }
}
