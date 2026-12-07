package dev.forme.english.study

import java.time.LocalDate
import java.time.YearMonth

// 기록 화면의 숫자. 완성작 "밑줄" screens/Record.tsx의 계산을 실제 기록으로 옮긴다.
// 진행은 실제 학습 결과로만 센다(완성작 README "기록").

/** 하루 학습 목표(주제 brief "하루 30분 안쪽")와 일주일 목표. */
const val GOAL_MINUTES = WORD_MINUTES + READING_MINUTES
const val WEEK_GOAL_MINUTES = GOAL_MINUTES * 7

/** 1주 간격(4단계)에 이른 단어부터 "1주 넘게 기억"으로 센다. */
private const val LASTING_STAGE = 4

data class DayActivity(val date: LocalDate, val seconds: Int, val reviewed: Int, val passages: Int) {
    val minutes: Int get() = (seconds + 59) / 60
    val reachedGoal: Boolean get() = seconds >= GOAL_MINUTES * 60
}

data class MemoryCounts(val learning: Int, val lasting: Int, val graduated: Int) {
    val total: Int get() = learning + lasting + graduated
}

data class RecallCounts(val recalled: Int, val rated: Int, val unrated: Int)

data class RecallPeriod(val recalled: Int, val rated: Int, val unrated: Int, val due: Int) {
    val percent: Int? get() = if (rated == 0) null else Math.round(100f * recalled / rated)
}

private fun recallPeriod(records: LearningRecords, end: LocalDate): RecallPeriod {
    val days = end.minusDays(6)..end
    val counts = records.recallByDay.filterKeys { it in days }.values
    val due = records.words.count { it.reservedRecallSentence && it.introducedOn.plusDays(1) in days }
    return RecallPeriod(counts.sumOf { it.recalled }, counts.sumOf { it.rated }, counts.sumOf { it.unrated }, due)
}

data class RecordSummary(
    // 오늘을 마지막으로 한 7일
    val week: List<DayActivity>,
    val recallWeek: RecallPeriod,
    val previousRecallWeek: RecallPeriod,
    val streakDays: Int,
    val memory: MemoryCounts,
    // 지금까지 공부한 날 수와 이번 달에 공부한 날
    val totalStudiedDays: Int,
    val month: YearMonth,
    val studiedThisMonth: Set<LocalDate>,
    val recovery: List<RecoveryDay> = emptyList(),
) {
    val weekMinutes: Int get() = week.sumOf { it.minutes }
    val weekReviewed: Int get() = week.sumOf { it.reviewed }
    val weekPassages: Int get() = week.sumOf { it.passages }
    val goalDays: Int get() = week.count { it.reachedGoal }

    /** 이번 주 목표 원의 비율. 목표를 넘기면 가득 찬 원이다. */
    val weekRatio: Float get() = (weekMinutes.toFloat() / WEEK_GOAL_MINUTES).coerceAtMost(1f)

    val weekPercent: Int get() = Math.round(weekMinutes * 100f / WEEK_GOAL_MINUTES)
}

fun recordSummary(records: LearningRecords, today: LocalDate): RecordSummary {
    val readByDay = records.sessions.filter { it.kind == SessionKind.Reading }.groupingBy { it.on }.eachCount()
    val week = (6 downTo 0).map { back ->
        val date = today.minusDays(back.toLong())
        // 분은 올림한다. 1초라도 공부한 날이 0분으로 보이지 않게 한다.
        val seconds = records.studyTime[date]?.totalSeconds ?: 0
        DayActivity(date, seconds, records.reviewedByDay[date] ?: 0, readByDay[date] ?: 0)
    }
    val studiedDays = records.sessions.map { it.on }.toSet()
    val month = YearMonth.from(today)
    val memory = MemoryCounts(
        learning = records.words.count { it.stage in 1 until LASTING_STAGE || it.stage == 0 },
        lasting = records.words.count { it.stage in LASTING_STAGE until GRADUATED_STAGE },
        graduated = records.words.count { it.stage >= GRADUATED_STAGE },
    )
    return RecordSummary(
        week = week,
        recovery = week.map { recoveryDay(records, it.date) },
        recallWeek = recallPeriod(records, today),
        previousRecallWeek = recallPeriod(records, today.minusDays(7)),
        streakDays = streakDays(studiedDays, today),
        memory = memory,
        totalStudiedDays = studiedDays.size,
        month = month,
        studiedThisMonth = studiedDays.filter { YearMonth.from(it) == month }.toSet(),
    )
}
