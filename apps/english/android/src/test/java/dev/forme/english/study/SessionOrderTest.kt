package dev.forme.english.study

import dev.forme.english.pack.Sentence
import dev.forme.english.pack.Word
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

// 2026-11-29 사용자 피드백 "3개 단어 학습이면 3개 차례대로 보여주고 문제도 순서대로 나옴"의 순서 규칙.
class SessionOrderTest {
    private fun word(id: String) = Word(
        id = id,
        word = id,
        pron = "발음",
        meaning = "$id 뜻",
        sentences = (1..3).map { Sentence("Sentence $it with [[$id]].", "해석 $it") },
        distractors = listOf("$id 오답1", "$id 오답2", "$id 오답3"),
    )

    private fun words(count: Int) = (1..count).map { word("new$it") }

    private val fillers = (1..3).map { word("known$it") }

    private val seeds = 0 until 100

    /** 설명 카드(0), 첫 문제(1), 둘째 문제(2)에 새 단어가 나온 순서. */
    private fun WordSession.order(step: Int): List<String> = queue
        .filter { it.word.id.startsWith("new") }
        .filter { if (step == 0) it.kind == ItemKind.Explain else it.counted && it.kind == ItemKind.Quiz && it.sentenceIndex == step - 1 }
        .map { it.word.id }

    /** 같은 단어의 두 위치 사이에 낀 다른 문제 수. */
    private fun gap(from: Int, to: Int) = to - from - 1

    @Test
    fun `새 단어는 설명, 첫 문제, 둘째 문제 순이고 설명 뒤 한 문제, 두 문제 사이 두 문제 이상을 둔다`() {
        for (count in 1..5) for (seed in seeds) {
            val session = WordSession.learn(words(count), fillers, Random(seed))
            for (word in session.words) {
                val at = session.queue.withIndex().filter { it.value.word.id == word.id }
                assertEquals(listOf(ItemKind.Explain, ItemKind.Quiz, ItemKind.Quiz), at.map { it.value.kind })
                assertEquals(listOf(0, 0, 1), at.map { it.value.sentenceIndex })
                assertTrue("단어 $count 개, 시드 $seed: 설명 뒤 바로 물음", gap(at[0].index, at[1].index) >= 1)
                assertTrue("단어 $count 개, 시드 $seed: 두 문제가 붙음", gap(at[1].index, at[2].index) >= 2)
                assertTrue(session.queue.subList(at[1].index + 1, at[2].index).count { it.kind == ItemKind.Quiz } >= 2)
            }
        }
    }

    @Test
    fun `사이를 채우는 단어도 두 문제 사이에 두 문제 이상을 두고 결과를 세지 않는다`() {
        for (count in 1..2) for (seed in seeds) {
            val session = WordSession.learn(words(count), fillers, Random(seed))
            val filled = session.queue.filter { it.word.id.startsWith("known") }
            assertEquals((3 - count) * 2, filled.size)
            assertTrue(filled.none { it.counted })
            for (id in filled.map { it.word.id }.distinct()) {
                val at = session.queue.indices.filter { session.queue[it].word.id == id }
                assertTrue(gap(at[0], at[1]) >= 2)
            }
        }
    }

    @Test
    fun `단어 세 개면 설명, 첫 문제, 둘째 문제가 모두 같은 순서로 나오지 않는다`() {
        for (seed in seeds) {
            val session = WordSession.learn(words(3), emptyList(), Random(seed))
            val orders = (0..2).map { session.order(it) }
            assertTrue("시드 $seed: $orders", orders.distinct().size > 1)
        }
    }

    @Test
    fun `단어 네 개 이상이면 첫 문제는 설명과, 둘째 문제는 첫 문제와 순서가 다르다`() {
        for (count in 4..5) for (seed in seeds) {
            val session = WordSession.learn(words(count), emptyList(), Random(seed))
            assertNotEquals("단어 $count 개, 시드 $seed", session.order(0), session.order(1))
            assertNotEquals("단어 $count 개, 시드 $seed", session.order(1), session.order(2))
        }
    }

    @Test
    fun `단어 다섯 개면 두 쌍 모두 같은 자리에 오는 단어가 하나 이하다`() {
        // 2026-11-29 가상 기기 확인에서 설명 순서와 첫 문제 순서의 앞 세 단어가 같아 순서대로처럼 보인 사례가 있었다
        for (seed in seeds) {
            val session = WordSession.learn(words(5), emptyList(), Random(seed))
            val (explained, first, second) = (0..2).map { session.order(it) }
            val sameFirst = explained.indices.count { explained[it] == first[it] }
            val sameSecond = first.indices.count { first[it] == second[it] }
            assertTrue("시드 $seed: $explained / $first / $second", sameFirst <= 1 && sameSecond <= 1)
        }
    }

    @Test
    fun `다섯 단어는 모든 준비 문제가 끝나기 전에 보기 없는 회상을 하고 형식을 섞는다`() {
        for (seed in seeds) {
            val queue = WordSession.learn(words(5), emptyList(), Random(seed)).queue
            assertTrue(queue.windowed(3).none { group -> group.all { it.kind == ItemKind.Explain } })
            val items = queue.filter { it.kind == ItemKind.Quiz }
            val firstRecall = items.indexOfFirst { it.format == QuizFormat.Meaning }
            assertTrue(items.indexOfFirst { it.format == QuizFormat.Choice } < firstRecall)
            assertTrue(items.indexOfLast { it.format == QuizFormat.Choice } > firstRecall)
            assertTrue(items.windowed(4).none { group -> group.all { it.format == QuizFormat.Meaning } })
            assertEquals(setOf(QuizFormat.Choice, QuizFormat.Spell, QuizFormat.Meaning), items.map { it.format }.toSet())
            assertTrue("시드 $seed", items.indexOfFirst { it.format == QuizFormat.Meaning } < items.indexOfLast { it.format != QuizFormat.Meaning })
        }
    }

    @Test
    fun `같은 시드면 같은 순서이고 시드가 달라지면 순서도 달라진다`() {
        val sameSeed = WordSession.learn(words(5), emptyList(), Random(7)).queue
        assertEquals(sameSeed, WordSession.learn(words(5), emptyList(), Random(7)).queue)
        val distinct = seeds.map { WordSession.learn(words(5), emptyList(), Random(it)).queue }.distinct()
        assertTrue(distinct.size > 1)
    }

    @Test
    fun `같은 날짜는 같은 순서를 준다`() {
        val day = java.time.LocalDate.of(2026, 11, 30)
        assertEquals(
            WordSession.learn(words(5), emptyList(), sessionRandom(day)).queue,
            WordSession.learn(words(5), emptyList(), sessionRandom(day)).queue,
        )
    }

    @Test
    fun `복습은 모든 첫 답을 확인한 뒤 같은 단어를 다른 형식으로 묻는다`() {
        val input = words(5)
        val stages = input.associate { it.id to 1 }
        val orders = seeds.map { seed -> WordSession.review(input, stages, Random(seed)).queue.filter { it.counted }.map { it.word.id } }
        assertTrue(orders.all { it.sorted() == input.map { word -> word.id }.sorted() })
        assertTrue(orders.any { it != input.map { word -> word.id } })
        assertEquals(orders[3], WordSession.review(input, stages, Random(3)).queue.filter { it.counted }.map { it.word.id })
    }

    @Test
    fun `채울 단어가 없어 조건을 지킬 수 없으면 설명 뒤 두 바퀴를 단어 순서대로 쌓는다`() {
        val session = WordSession.learn(words(2), emptyList(), Random(0))
        val ids = session.queue.take(2).map { it.word.id }
        val expected = ids + ids + ids
        assertEquals(expected, session.queue.map { it.word.id })
        assertEquals(listOf(ItemKind.Explain, ItemKind.Explain) + List(4) { ItemKind.Quiz }, session.queue.map { it.kind })
    }
}
