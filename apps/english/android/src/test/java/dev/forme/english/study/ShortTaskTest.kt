package dev.forme.english.study

import dev.forme.english.pack.BaseList
import dev.forme.english.pack.Pack
import dev.forme.english.pack.Passage
import dev.forme.english.pack.PassageKind
import dev.forme.english.pack.Question
import dev.forme.english.pack.QuestionKind
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

// 2026-11-29 사용자 피드백 "지문 읽는게 너무 길음 단문 읽기도 추가해서 그걸로 연습이 필요함"으로 더한 짧은 글 판.
// 하루 분량과 긴 글 해제 기준은 2026-12-03 사용자가 확정했다.
class ShortTaskTest {
    private val today = LocalDate.of(2026, 11, 29)

    private fun text(id: String, day: Int, kind: PassageKind) = Passage(
        id = id,
        day = day,
        kind = kind,
        topic = "주제",
        title = "Title",
        text = "",
        glossary = emptyMap(),
        questions = listOf(QuestionKind.Gist, QuestionKind.Detail).map { Question(it, "질문", null, listOf("가", "나", "다"), 0, "", "") },
    )

    private val pack = Pack(
        words = emptyList(),
        passages = listOf(text("day01", 1, PassageKind.Tech)),
        base = BaseList(emptyList(), emptyList()),
        shorts = listOf(
            text("short01-a", 1, PassageKind.Tech),
            text("short01-b", 1, PassageKind.Daily),
            text("short02-a", 2, PassageKind.Tech),
            text("short02-b", 2, PassageKind.Daily),
        ),
    )

    private fun read(id: String, on: LocalDate) = FinishedSession(SessionKind.Short, on, id)

    private fun shortTask(vararg sessions: FinishedSession, day: LocalDate = today) =
        todayPlan(pack, LearningRecords(sessions = sessions.toList()), day).tasks.first { it.kind == TaskKind.Short }

    @Test
    fun `짧은 글 판은 복습 다음, 오늘의 지문 앞에 네 편으로 놓인다`() {
        val plan = todayPlan(pack, LearningRecords(), today)
        assertEquals(listOf(TaskKind.Short, TaskKind.Reading), plan.tasks.map { it.kind })
        val task = shortTask()
        assertEquals(4, task.remaining)
        assertEquals("short01-a", task.passage?.id)
        assertFalse(task.done)
    }

    @Test
    fun `한 편을 읽으면 같은 날의 다음 글이 남고 네 편을 읽으면 마친다`() {
        val one = shortTask(read("short01-a", today))
        assertEquals(3, one.remaining)
        assertEquals("short01-b", one.passage?.id)
        assertTrue(shortTask(*pack.shorts.map { read(it.id, today) }.toTypedArray()).done)
    }

    @Test
    fun `다음 날에는 읽지 않은 글부터 다시 네 편을 낸다`() {
        val task = shortTask(read("short01-a", today), read("short01-b", today), day = today.plusDays(1))
        assertEquals(4, task.remaining)
        assertEquals("short02-a", task.passage?.id)
    }

    @Test
    fun `모두 읽었으면 가장 오래전에 읽은 글을 다시 읽게 한다`() {
        val task = shortTask(
            read("short01-b", today.minusDays(5)),
            read("short01-a", today.minusDays(3)),
            read("short02-a", today.minusDays(2)),
            read("short02-b", today.minusDays(1)),
        )
        assertTrue(task.reread)
        assertEquals("short01-b", task.passage?.id)
    }

    @Test
    fun `짧은 글은 오늘의 지문 판을 마친 것으로 세지 않는다`() {
        val plan = todayPlan(pack, LearningRecords(sessions = listOf(read("short01-a", today), read("short01-b", today))), today)
        assertFalse(plan.tasks.first { it.kind == TaskKind.Reading }.done)
    }

    private fun scored(scores: List<Int>): List<FinishedSession> = scores.mapIndexed { index, score ->
        FinishedSession(SessionKind.Short, today.minusDays(2), "passage-$index", score)
    }

    private fun plan(history: List<FinishedSession>, chosen: Set<LocalDate> = emptySet()) =
        todayPlan(pack, LearningRecords(sessions = history, longReadingStartedOn = chosen), today)

    private val TodayPlan.long get() = tasks.single { it.kind == TaskKind.Reading }
    private val TodayPlan.short get() = tasks.single { it.kind == TaskKind.Short }

    @Test
    fun `서로 다른 여섯 편을 마치고 아홉 문제를 맞혀야 선택할 수 있다`() {
        val five = scored(listOf(2, 2, 2, 2, 2))
        val repeated = five + five.first()
        val locked = plan(repeated + read("unknown", today))
        assertEquals(ReadingOption.Locked(5, 10), locked.long.readingOption)
        assertFalse(locked.long.canStart)
        assertEquals(1, locked.goalCount)
        val eight = scored(listOf(1, 2, 1, 2, 1, 1))
        assertEquals(ReadingOption.Locked(6, 8), plan(eight).long.readingOption)
        val nine = eight + eight.first().copy(score = 2)
        assertEquals(ReadingOption.Optional, plan(nine).long.readingOption)
        assertTrue(plan(nine).long.canStart)
        assertEquals(1, plan(nine).goalCount)
        assertEquals(ReadingOption.Optional, plan(nine + scored(List(9) { 0 })).long.readingOption)
    }

    @Test
    fun `최근 여섯 편 밖의 점수는 세지 않고 같은 글의 새 점수로 교체한다`() {
        val history = scored(listOf(2, 1, 1, 1, 1, 1, 2))
        assertEquals(ReadingOption.Locked(6, 7), plan(history).long.readingOption)
        assertEquals(ReadingOption.Locked(6, 8), plan(history + history[1].copy(score = 2)).long.readingOption)
    }

    @Test
    fun `긴 글을 고른 날에만 짧은 글 두 편과 긴 글 한 편을 목표로 센다`() {
        val history = scored(List(6) { 2 })
        val two = history + pack.shorts.take(2).map { read(it.id, today) }
        val chosen = plan(two, setOf(today))
        assertTrue(chosen.short.done)
        assertTrue(chosen.long.canStart)
        assertEquals(2, chosen.goalCount)
        assertEquals(1, chosen.doneCount)
        val finished = plan(two + FinishedSession(SessionKind.Reading, today, "day01", 4))
        assertTrue(finished.long.done)
        assertEquals(2, finished.doneCount)
        val optional = plan(two, setOf(today.minusDays(1)))
        assertEquals(ReadingOption.Optional, optional.long.readingOption)
        assertEquals(2, optional.short.remaining)
        val shortDay = plan(two + read("short02-a", today))
        assertEquals(ReadingOption.ShortDay, shortDay.long.readingOption)
        assertFalse(shortDay.long.canStart)
        assertEquals(1, shortDay.goalCount)
    }

    @Test
    fun `어제 한 종류만 읽었어도 오늘 네 편은 기술과 일상이 두 편씩이다`() {
        var history = listOf(read("short01-a", today.minusDays(1)))
        val selected = mutableListOf<PassageKind>()
        repeat(4) {
            val p = plan(history).short.passage!!
            selected += p.kind
            history = history + read(p.id, today)
        }
        assertEquals(2, selected.count { it == PassageKind.Tech })
        assertEquals(2, selected.count { it == PassageKind.Daily })
        assertTrue(plan(history).short.done)
    }
}
