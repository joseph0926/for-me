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
    fun `처음 답에는 보기가 없고 복습 연습 형식은 단어에 맞춘다`() {
        val words = listOf(ensure, ensure.copy(id = "receive"), ensure.copy(id = "depend"))
        val session = WordSession.review(words, words.associate { it.id to 1 }, Random(0))
        assertTrue(session.queue.take(3).all { it.format == QuizFormat.Meaning && it.counted })
        val exercises = session.queue.drop(3).associateBy { it.word.id }
        assertTrue(exercises.values.none { it.counted })
        assertEquals(QuizFormat.Spell, exercises.getValue("ensure").format)
        val place = exercises.getValue("receive")
        assertEquals(QuizFormat.Place, place.format)
        assertEquals(setOf("send", "receive"), place.arrangeTiles.toSet())
        assertTrue(place.isCorrect(place.arrangeAnswer.joinToString(" ")))
        assertFalse(place.isCorrect(place.arrangeAnswer.reversed().joinToString(" ")))
        val phrase = exercises.getValue("depend")
        assertEquals(QuizFormat.Arrange, phrase.format)
        assertTrue(phrase.isCorrect("Our plans depend on the weather."))
    }

    @Test
    fun `배열에 성공하면 서로 다른 세 문장을 거쳐 돌아오고 실패하면 그 문장을 유지한다`() {
        for (id in listOf("reluctant", "eligible", "depend", "look", "take", "pay", "wait", "apply")) {
            var index = 0
            val prompts = mutableSetOf<String>()
            val answers = mutableSetOf<List<String>>()
            repeat(3) {
                val quiz = item(QuizFormat.Arrange, index).copy(word = ensure.copy(id = id))
                assertTrue(prompts.add(quiz.phrase!!.meaning))
                assertTrue(answers.add(quiz.arrangeAnswer))
                assertTrue(id in quiz.arrangeAnswer)
                assertEquals(index, ArrangementAttempt(id, index, "fail").nextIndex())
                index = ArrangementAttempt(id, index, "pass").nextIndex()
            }
            assertEquals(0, index)
        }
    }

    @Test
    fun `새 단어와 복습 모두 배열을 틀리면 같은 문장을 두 번까지 다시 내고 일정에 세지 않는다`() {
        val word = ensure.copy(id = "reluctant")
        val sessions = listOf(
            WordSession.learn(listOf(word), emptyList(), Random(0)),
            WordSession.review(listOf(word), mapOf(word.id to 1), Random(0)),
        )
        for (session in sessions) {
            var round = session.copy(position = session.queue.indexOfFirst { it.format == QuizFormat.Arrange })
            val answer = round.item.arrangeAnswer
            repeat(2) {
                val (wrong, saved) = round.answer("wrong", 0)
                assertFalse(saved!!.scheduled)
                round = wrong.next()
                assertFalse(round.finished)
                assertEquals(QuizFormat.Arrange, round.item.format)
                assertEquals(answer, round.item.arrangeAnswer)
            }
            assertTrue(round.answer("wrong", 0).first.next().finished)
            val (correct, saved) = round.answer(answer.joinToString(" "), 0)
            assertTrue(correct.correct && correct.next().finished)
            assertFalse(saved!!.scheduled)
        }
    }

    @Test
    fun `새 단어는 단어만 보고 뜻을 쓴 뒤 새 예문에서 다시 답하고 철자를 연습한다`() {
        val session = WordSession.learn(listOf(ensure), fillers = emptyList(), random = Random(0))
        assertEquals(listOf(QuizFormat.WordMeaning, QuizFormat.WordMeaning, QuizFormat.Meaning, QuizFormat.Spell), session.queue.filter { it.kind == ItemKind.Quiz }.map { it.format })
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
    fun `뜻을 공개하기 전에는 채점할 수 없고 모르는 답은 성공으로 바꿀 수 없다`() {
        val session = WordSession.review(listOf(ensure), mapOf(ensure.id to 1), Random(0))
        assertNull(session.showHint().openChoices().answer(Grade.Pass.code, 0).second)
        assertNull(session.checkMeaning("", 1).answer(Grade.Pass.code, 0).second)
        val comparison = session.checkMeaning("보장하다", 1)
        val (answered, saved) = comparison.answer(Grade.Pass.code, 0)
        assertTrue(answered.correct)
        assertEquals(Answered(ensure.id, Grade.Pass, scheduled = true, format = QuizFormat.Meaning), saved)
        assertNull(answered.answer(Grade.Fail.code, 0).second)
        val practice = answered.next()
        assertEquals(QuizFormat.Spell, practice.item.format)
        assertEquals(Answered(ensure.id, Grade.Pass, scheduled = false, format = QuizFormat.Spell), practice.answer(practice.item.target, 0).second)
    }

    @Test
    fun `바로 답한 뜻은 맞거나 틀려도 혼자 떠올린 결과에 넣지 않는다`() {
        val session = WordSession.learn(listOf(ensure), emptyList(), Random(0)).next()
        for (response in listOf("", "보장하다")) {
            val checked = session.checkMeaning(response, 1)
            val grade = if (response.isEmpty()) Grade.Fail else Grade.Pass
            val (answered, saved) = checked.answer(grade.code, 0)
            assertEquals(Answered(ensure.id, grade, scheduled = false, format = QuizFormat.WordMeaning), saved)
            assertTrue(answered.recalledWordIds.isEmpty())
            assertEquals(session.queue, answered.queue)
        }
    }
}
