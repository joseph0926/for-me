package dev.forme.english.study

import java.time.LocalDate
import java.time.LocalTime
import java.time.ZonedDateTime
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DailyStudyTest {
    private val today = LocalDate.of(2026, 12, 23)
    private val sixDays = (1L..6L).map { today.minusDays(it) }

    @Test
    fun `완료일이나 이미 보낸 날에는 다시 보내지 않는다`() {
        assertEquals("오늘 한 번만 마치면 7일 연속이에요.", reminderText(today, sixDays.toSet(), today.minusDays(1)))
        assertNull(reminderText(today, sixDays.toSet() + today, null))
        assertNull(reminderText(today, emptySet(), today))
        assertFalse(reminderText(today, setOf(today.minusDays(2)), null)!!.contains("연속"))
    }

    @Test
    fun `경계 시각은 다음 날로 넘기고 서머타임이 바뀌어도 현지 시각을 지킨다`() {
        val now = ZonedDateTime.parse("2026-03-07T20:00:00-05:00[America/New_York]")
        val time = LocalTime.of(20, 0)
        assertEquals(now, nextReminder(now.minusSeconds(1), time))
        assertEquals(now.plusHours(23), nextReminder(now, time))
        assertEquals(now.plusDays(1), nextReminder(now.plusSeconds(1), time))
    }

    @Test
    fun `시각을 바꾼 뒤의 옛 예약과 날짜를 넘긴 알림은 버린다`() {
        val now = ZonedDateTime.parse("2026-12-23T20:00:00+09:00[Asia/Seoul]")
        val at = now.toInstant().toEpochMilli()
        val time = now.toLocalTime()
        assertTrue(isDue(at, time, now.plusSeconds(20)))
        assertFalse(isDue(at, time.plusHours(1), now))
        assertFalse(isDue(at, time, now.minusSeconds(1)))
        assertFalse(isDue(at, time, now.plusDays(1)))
    }

    @Test
    fun `시스템이 예약을 거절하면 켜짐으로 처리하지 않는다`() {
        assertFalse(registerReminder { throw SecurityException() })
        assertTrue(registerReminder {})
    }

    @Test
    fun `기록을 기다리다 시간이 지나면 학습하지 않은 날과 구분한다`() = runBlocking {
        assertNull(readReminderDays(25) { awaitCancellation() })
        assertEquals(emptySet<LocalDate>(), readReminderDays { emptySet() })
    }

    @Test
    fun `오늘 첫 완료만 축하하고 공부한 날만 표시한다`() {
        assertNull(firstAchievement(today, sixDays))
        assertNull(firstAchievement(today, sixDays + today + today))
        val result = firstAchievement(today, sixDays + today)!!
        assertEquals(7, result.days)
        assertTrue(result.week.all { it })
        val restart = firstAchievement(today, sixDays.drop(1) + today)!!
        assertEquals(1, restart.days)
        assertEquals(listOf(true, true, true, true, true, false, true), restart.week)
        assertFalse(restart.milestone)
    }

    @Test
    fun `기념일은 삼일 일주일 삼십일이다`() {
        val special = (1..31).filter { n ->
            firstAchievement(today, (0L until n.toLong()).map { today.minusDays(it) })!!.milestone
        }
        assertEquals(listOf(3, 7, 30), special)
    }
}
