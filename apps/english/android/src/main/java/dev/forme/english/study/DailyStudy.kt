package dev.forme.english.study

import java.time.LocalDate
import java.time.LocalTime
import java.time.ZonedDateTime
import kotlinx.coroutines.withTimeoutOrNull

/** 기기 시각을 기준으로 매일 새로 계산한다. 하루 길이가 바뀌어도 같은 시각에 맞춘다. */
fun nextReminder(now: ZonedDateTime, time: LocalTime): ZonedDateTime {
    val today = now.toLocalDate()
    val candidate = today.atTime(time).atZone(now.zone)
    return if (candidate.isAfter(now)) candidate else today.plusDays(1).atTime(time).atZone(now.zone)
}

/** 예약이 바뀌었거나 전날 예약이 늦게 도착하면 새 시각의 알림으로 쓰지 않는다. */
fun isDue(atMillis: Long, time: LocalTime, now: ZonedDateTime): Boolean {
    val scheduled = now.toLocalDate().atTime(time).atZone(now.zone)
    return atMillis == scheduled.toInstant().toEpochMilli() && !scheduled.isAfter(now)
}

internal fun registerReminder(register: () -> Unit): Boolean = try {
    register()
    true
} catch (_: SecurityException) {
    false
}

internal suspend fun readReminderDays(limitMillis: Long = 7000, load: suspend () -> Set<LocalDate>): Set<LocalDate>? =
    withTimeoutOrNull(limitMillis) { load() }

fun reminderText(today: LocalDate, studied: Set<LocalDate>, lastSent: LocalDate?): String? {
    if (today in studied || today == lastSent) return null
    val days = streakDays(studied, today)
    return if (days == 0) "오늘은 단어나 짧은 글 한 번으로 시작해 볼까요?"
    else "오늘 한 번만 마치면 ${days + 1}일 연속이에요."
}

data class DailyAchievement(val date: LocalDate, val days: Int, val week: List<Boolean>) {
    val milestone: Boolean get() = days == 3 || days == 7 || days == 30
}

/** 완료 저장 직후에만 호출한다. 앱을 다시 열거나 두 번째 회차를 마치면 재생하지 않는다. */
fun firstAchievement(today: LocalDate, completions: List<LocalDate>): DailyAchievement? {
    if (completions.count { it == today } != 1) return null
    val dates = completions.toSet()
    return DailyAchievement(today, streakDays(dates, today), (6L downTo 0L).map { today.minusDays(it) in dates })
}
