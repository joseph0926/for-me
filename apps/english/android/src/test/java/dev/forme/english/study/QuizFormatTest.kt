package dev.forme.english.study

import dev.forme.english.pack.Sentence
import dev.forme.english.pack.Word
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

// 2026-11-29 사용자 피드백 "단어 암기 방법이 빈약함 -> 전체 문장 번역이나 단어 쓰기등도 추가 고려"로 더한 쓰기와 배열 문제.
class QuizFormatTest {
    private val ensure = Word(
        id = "ensure",
        word = "ensure",
        pron = "인슈어",
        meaning = "보장하다",
        sentences = listOf(
            Sentence("Tests [[ensure]] that the cache stays correct.", "테스트는 캐시가 올바르게 유지되도록 보장한다."),
            Sentence("She [[ensures]] every door is locked at night.", "그녀는 밤마다 모든 문이 잠겼는지 확인한다."),
            Sentence("Please [[ensure]] the report is ready by Friday.", "금요일까지 보고서가 준비되도록 해 주세요."),
        ),
        distractors = listOf("거절하다", "미루다", "숨기다"),
    )

    private fun item(format: QuizFormat, sentenceIndex: Int = 1) =
        SessionItem(ItemKind.Quiz, ensure, sentenceIndex, counted = true, retries = 0, format = format)

    @Test
    fun `복습 형식은 단계 1까지 고르기이고 그 뒤로 쓰기와 배열을 번갈아 낸다`() {
        assertEquals(
            listOf(QuizFormat.Choice, QuizFormat.Choice, QuizFormat.Spell, QuizFormat.Arrange, QuizFormat.Spell, QuizFormat.Arrange),
            (0..5).map { formatForStage(it) },
        )
        val session = WordSession.review(listOf(ensure), mapOf("ensure" to 2), Random(0))
        assertEquals(QuizFormat.Spell, session.item.format)
    }

    @Test
    fun `새 단어의 첫 문제는 고르기, 둘째 문제는 쓰기다`() {
        val session = WordSession.learn(listOf(ensure), fillers = emptyList(), random = Random(0))
        val quizzes = session.queue.filter { it.kind == ItemKind.Quiz && it.word.id == "ensure" }
        assertEquals(listOf(QuizFormat.Choice, QuizFormat.Spell), quizzes.map { it.format })
    }

    @Test
    fun `쓰기는 예문 속 형태나 원형을 대소문자와 앞뒤 공백 없이 견준다`() {
        val spell = item(QuizFormat.Spell)
        assertEquals("ensures", spell.target)
        assertTrue(spell.isCorrect("ensures"))
        assertTrue(spell.isCorrect("  Ensures "))
        assertTrue(spell.isCorrect("ensure"))
        assertFalse(spell.isCorrect("insure"))
        assertFalse(spell.isCorrect("ensur"))
    }

    @Test
    fun `쓰기 문제의 예문과 힌트에는 정답 철자가 드러나지 않는다`() {
        val spell = item(QuizFormat.Spell)
        assertFalse(spell.blankedSentence.contains("ensure", ignoreCase = true))
        assertEquals("She ________ every door is locked at night.", spell.blankedSentence)
        // 빈칸 길이가 정답 길이를 따르면 힌트 없이 글자 수가 드러난다
        assertEquals(item(QuizFormat.Spell, 0).blankedSentence.indexOf(" that"), "Tests ________".length)
        assertEquals("e _ _ _ _ _ _ (7글자)", spell.spellHint)
    }

    @Test
    fun `배열 카드는 예문 낱말을 섞은 것이고 정답 순서 그대로가 아니며 늘 같은 순서다`() {
        for (index in 0..2) {
            val arrange = item(QuizFormat.Arrange, index)
            val answer = arrange.plainSentence.split(" ")
            assertEquals(answer.sorted(), arrange.arrangeTiles.sorted())
            assertNotEquals(answer, arrange.arrangeTiles)
            assertEquals(arrange.arrangeTiles, item(QuizFormat.Arrange, index).arrangeTiles)
        }
        val arrange = item(QuizFormat.Arrange)
        assertTrue(arrange.isCorrect("She ensures every door is locked at night."))
        assertFalse(arrange.isCorrect("She ensures every door is locked night. at"))
        assertEquals("She ensures", arrange.arrangeHint)
    }

    @Test
    fun `쓰기와 배열은 떠올리는 화면에서 바로 답하고 빨리 맞혀도 즉답이 아니라 성공이다`() {
        for (format in listOf(QuizFormat.Spell, QuizFormat.Arrange)) {
            val stage = if (format == QuizFormat.Spell) 2 else 3
            val session = WordSession.review(listOf(ensure), mapOf("ensure" to stage), Random(0))
            assertEquals(Phase.Recall, session.openChoices().phase)
            val response = if (format == QuizFormat.Spell) session.item.target else session.item.plainSentence
            val (answered, saved) = session.answer(response, elapsedMs = 500)
            assertEquals(Phase.Answered, answered.phase)
            assertTrue(answered.correct)
            assertEquals(Answered("ensure", Grade.Pass, scheduled = true, format = format), saved)
        }
    }

    @Test
    fun `고르기는 선택지를 열기 전에는 답할 수 없고 답에 고르기 형식을 남긴다`() {
        val session = WordSession.review(listOf(ensure), mapOf("ensure" to 1), Random(0))
        assertNull(session.answer(ensure.meaning, 1_000).second)
        val (_, saved) = session.openChoices().answer(ensure.meaning, 1_000)
        assertEquals(Answered("ensure", Grade.Instant, scheduled = true, format = QuizFormat.Choice), saved)
    }

    @Test
    fun `틀린 쓰기 문제는 다른 문장의 쓰기로 끝에 다시 묻는다`() {
        val session = WordSession.review(listOf(ensure), mapOf("ensure" to 2), Random(0))
        val (wrong, saved) = session.answer("insure", 10_000)
        assertEquals(Grade.Fail, saved?.grade)
        val retry = wrong.queue.last()
        assertEquals(QuizFormat.Spell, retry.format)
        assertNotEquals(session.item.sentence, retry.sentence)
    }
}
