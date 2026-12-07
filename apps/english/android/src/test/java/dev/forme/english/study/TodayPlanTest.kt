package dev.forme.english.study

import dev.forme.english.pack.BaseList
import dev.forme.english.pack.Pack
import dev.forme.english.pack.Passage
import dev.forme.english.pack.PassageKind
import dev.forme.english.pack.Question
import dev.forme.english.pack.QuestionKind
import dev.forme.english.pack.Word
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TodayPlanTest {
    private val today = LocalDate.of(2026, 11, 29)
    private val yesterday = today.minusDays(1)

    private fun word(id: String) = Word(id, id, "발음", "뜻", emptyList(), emptyList())

    private fun passage(day: Int) = Passage(
        id = "day0$day",
        day = day,
        kind = PassageKind.Tech,
        topic = "주제",
        title = "Title",
        text = "",
        glossary = emptyMap(),
        questions = QuestionKind.entries.map { Question(it, "질문", null, listOf("가", "나", "다"), 0, "", "") },
    )

    // 기본 목록: 기술 t1~t4, 일반 g1~g3. 지문에서 넣을 수 있는 단어 picked1, picked2도 묶음에 있다.
    private val pack = Pack(
        words = listOf("t1", "t2", "t3", "t4", "g1", "g2", "g3", "picked1", "picked2").map(::word),
        passages = listOf(passage(2), passage(1)),
        base = BaseList(tech = listOf("t1", "t2", "t3", "t4"), general = listOf("g1", "g2", "g3")),
    )

    private fun plan(records: LearningRecords = LearningRecords()) = todayPlan(pack, records, today)
    private fun TodayPlan.task(kind: TaskKind) = tasks.firstOrNull { it.kind == kind }

    @Test
    fun `아무것도 하지 않은 첫날은 첫 지문과 새 단어 네 개를 내주고 복습 판은 없다`() {
        val plan = plan()
        assertEquals(listOf(TaskKind.Learn, TaskKind.Reading), plan.tasks.map { it.kind })
        assertEquals("day01", plan.task(TaskKind.Reading)?.passage?.id)
        assertEquals(4, plan.task(TaskKind.Reading)?.remaining)
        assertEquals(4, plan.task(TaskKind.Learn)?.remaining)
        assertEquals(0, plan.streakDays)
        assertFalse(plan.studiedToday)
    }

    @Test
    fun `복습할 단어는 오늘이나 그 전이 기한인 단어이고 졸업한 단어와 기한이 남은 단어는 세지 않는다`() {
        val records = LearningRecords(
            words = listOf(
                WordProgress("t1", 1, today, yesterday),
                WordProgress("t2", 2, yesterday.minusDays(3), yesterday.minusDays(6)),
                WordProgress("t3", 3, today.plusDays(1), yesterday),
                WordProgress("t4", 6, null, yesterday.minusDays(60)),
            ),
        )
        val review = plan(records).task(TaskKind.Review)
        assertEquals(2, review?.remaining)
        assertEquals(false, review?.done)
    }

    @Test
    fun `복습을 마쳤어도 남은 단어가 있으면 마친 것으로 보지 않는다`() {
        val finished = FinishedSession(SessionKind.Review, today)
        val clear = LearningRecords(words = listOf(WordProgress("t1", 2, today.plusDays(3), yesterday)), sessions = listOf(finished))
        val left = clear.copy(words = clear.words + WordProgress("t2", 1, today, yesterday))
        assertNull(plan(clear).task(TaskKind.Review))
        assertTrue(plan(clear).task(TaskKind.Learn)!!.canStart)
        assertEquals(false, plan(left).task(TaskKind.Review)?.done)
        assertNull(plan(left).task(TaskKind.Learn))
    }

    @Test
    fun `어제 첫 지문을 읽었으면 오늘은 다음 지문이고 오늘 읽었으면 지문 판은 마친 것이다`() {
        val readYesterday = LearningRecords(sessions = listOf(FinishedSession(SessionKind.Reading, yesterday, "day01")))
        assertEquals("day02", plan(readYesterday).task(TaskKind.Reading)?.passage?.id)

        val readToday = LearningRecords(sessions = listOf(FinishedSession(SessionKind.Reading, today, "day01")))
        assertEquals(true, plan(readToday).task(TaskKind.Reading)?.done)
    }

    @Test
    fun `묶음의 지문을 모두 읽었으면 가장 오래전에 읽은 지문을 다시 읽게 한다`() {
        val records = LearningRecords(
            sessions = listOf(
                FinishedSession(SessionKind.Reading, yesterday.minusDays(3), "day01"),
                FinishedSession(SessionKind.Reading, yesterday.minusDays(2), "day02"),
                FinishedSession(SessionKind.Reading, yesterday, "day01"),
            ),
        )
        val reading = plan(records).task(TaskKind.Reading)
        assertEquals("day02", reading?.passage?.id)
        assertEquals(true, reading?.reread)
        assertEquals(false, reading?.done)
    }

    @Test
    fun `새 단어는 단어장 단어를 먼저 내고 기본 목록은 기술과 일반을 번갈아 내며 시작한 단어는 뺀다`() {
        val records = LearningRecords(
            words = listOf(WordProgress("t1", 1, today, yesterday)),
            wordbook = listOf("picked2", "picked1"),
        )
        assertEquals(listOf("picked2", "picked1", "g1", "t2", "g2", "t3", "g3", "t4"), newWordQueue(pack, records))
    }

    @Test
    fun `다섯 개를 익혀도 시간이 남으면 다음 묶음을 열고 단어 10분에서 멈춘다`() {
        val five = LearningRecords(
            words = listOf("t1", "g1", "t2", "g2", "t3").map { WordProgress(it, 0, today.plusDays(1), today) },
            studyTime = mapOf(today to StudyTime(wordSeconds = 107, readingSeconds = 171)),
        )
        assertEquals(2, plan(five).task(TaskKind.Learn)?.remaining)
        assertEquals(493, plan(five).task(TaskKind.Learn)?.secondsLeft)
        assertTrue(plan(five.copy(studyTime = mapOf(today to StudyTime(599)))).task(TaskKind.Learn)!!.canStart)
        assertTrue(plan(five.copy(studyTime = mapOf(today to StudyTime(600)))).task(TaskKind.Learn)!!.done)
    }

    @Test
    fun `복습은 10분 목표를 채워도 계속 시작할 수 있다`() {
        val due = pack.words.map { WordProgress(it.id, 1, yesterday, yesterday) }
        val records = LearningRecords(words = due, studyTime = mapOf(today to StudyTime(620)))
        assertTrue(plan(records).task(TaskKind.Review)!!.done)
        assertTrue(plan(records).task(TaskKind.Review)!!.canStart)
        val tomorrow = todayPlan(pack, records, today.plusDays(1)).task(TaskKind.Review)!!
        assertEquals(5, tomorrow.remaining)
        assertEquals(600, tomorrow.secondsLeft)
    }

    @Test
    fun `내줄 새 단어가 없고 오늘 익힌 단어도 없으면 새 단어 판을 두지 않는다`() {
        val all = pack.words.map { WordProgress(it.id, 2, today.plusDays(2), yesterday) }
        assertNull(plan(LearningRecords(words = all)).task(TaskKind.Learn))
    }

    @Test
    fun `연속 일수는 오늘부터 거꾸로 이어진 날이고 오늘 안 했으면 어제부터 센다`() {
        val days = setOf(today, yesterday, today.minusDays(3))
        assertEquals(2, streakDays(days, today))
        assertEquals(2, streakDays(setOf(yesterday, yesterday.minusDays(1)), today))
        assertEquals(0, streakDays(setOf(today.minusDays(2)), today))
    }

    @Test
    fun `학습을 하나라도 마친 날이면 오늘 공부한 날로 보고 진행 원에 마친 판 수를 센다`() {
        val records = LearningRecords(sessions = listOf(FinishedSession(SessionKind.Reading, today, "day01")))
        val plan = plan(records)
        assertTrue(plan.studiedToday)
        assertEquals(1, plan.doneCount)
        assertEquals(1, plan.streakDays)
    }
}
