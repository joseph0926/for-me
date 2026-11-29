package dev.forme.english.study

import java.time.LocalDate

// 단어 복습 일정. 완성작 "밑줄" src/schedule.ts의 규칙을 옮긴다(2026-11-29 사용자 확정).
// 간격은 1, 3, 7, 14, 30일이고, 30일 간격에서 맞히면 졸업한다. 판정은 네 단계로 남긴다.
// 나중에 단어마다 간격을 계산하는 방식(FSRS)으로 옮길 때 Again, Hard, Good, Easy로 대응한다.
// 근거: my-wiki concepts/spaced-repetition-scheduling.md, concepts/english-reading-coverage-and-word-practice.md

val INTERVAL_DAYS = listOf(1, 3, 7, 14, 30)

/** 단계 0은 첫 복습 전, 1~5는 INTERVAL_DAYS의 몇 번째 간격에 있는지, 6은 졸업이다. */
val GRADUATED_STAGE = INTERVAL_DAYS.size + 1

/** 선택지를 연 뒤 이 시간 안에 맞히면 즉답이다. 판정 기록에만 쓰고 간격은 성공과 같다. */
const val INSTANT_MS = 4_000L

/** 실패: 틀림. 힌트: 힌트를 본 뒤 맞힘. 성공: 힌트 없이 맞힘. 즉답: 힌트 없이 빨리 맞힘. 저장할 때는 code를 쓴다. */
enum class Grade(val code: String) {
    Fail("fail"),
    Hinted("hinted"),
    Pass("pass"),
    Instant("instant"),
}

fun gradeFor(correct: Boolean, hinted: Boolean, elapsedMs: Long): Grade = when {
    !correct -> Grade.Fail
    hinted -> Grade.Hinted
    elapsedMs < INSTANT_MS -> Grade.Instant
    else -> Grade.Pass
}

/** 틀리면 첫 간격으로 돌아가고, 힌트 뒤 맞히면 간격을 그대로 두며, 성공과 즉답은 한 단계 올린다. */
fun nextStage(stage: Int, grade: Grade): Int = when (grade) {
    Grade.Fail -> 1
    Grade.Hinted -> maxOf(stage, 1)
    Grade.Pass, Grade.Instant -> minOf(stage + 1, GRADUATED_STAGE)
}

/** 다음 복습까지 날 수. 졸업했으면 null이다. */
fun daysUntilNext(stage: Int): Int? = if (stage >= GRADUATED_STAGE) null else INTERVAL_DAYS[maxOf(stage, 1) - 1]

fun nextDue(stage: Int, today: LocalDate): LocalDate? = daysUntilNext(stage)?.let { today.plusDays(it.toLong()) }

fun nextReviewLabel(stage: Int): String = when (val days = daysUntilNext(stage)) {
    null -> "졸업"
    1 -> "내일 복습"
    7 -> "1주 뒤 복습"
    14 -> "2주 뒤 복습"
    30 -> "한 달 뒤 복습"
    else -> "${days}일 뒤 복습"
}
