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
// 하루 두 편(기술 문서와 일상 글)은 같은 날 사용자가 고른 수정 계획의 권장안이다.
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
    fun `짧은 글 판은 복습 다음, 오늘의 지문 앞에 두 편으로 놓인다`() {
        val plan = todayPlan(pack, LearningRecords(), today)
        assertEquals(listOf(TaskKind.Short, TaskKind.Reading), plan.tasks.map { it.kind })
        val task = shortTask()
        assertEquals(2, task.remaining)
        assertEquals("short01-a", task.passage?.id)
        assertFalse(task.done)
    }

    @Test
    fun `한 편을 읽으면 같은 날의 다음 글이 남고 두 편을 읽으면 마친다`() {
        val one = shortTask(read("short01-a", today))
        assertEquals(1, one.remaining)
        assertEquals("short01-b", one.passage?.id)
        assertTrue(shortTask(read("short01-a", today), read("short01-b", today)).done)
    }

    @Test
    fun `다음 날에는 읽지 않은 글부터 다시 두 편을 낸다`() {
        val task = shortTask(read("short01-a", today), read("short01-b", today), day = today.plusDays(1))
        assertEquals(2, task.remaining)
        assertEquals("short02-a", task.passage?.id)
    }

    @Test
    fun `모두 읽었으면 가장 오래전에 읽은 글을 다시 읽게 한다`() {
        val task = shortTask(
            read("short01-a", today.minusDays(3)),
            read("short01-b", today.minusDays(5)),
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
}
