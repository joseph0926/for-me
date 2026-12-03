package dev.forme.english.study

import dev.forme.english.pack.Pack
import dev.forme.english.pack.Passage
import java.time.LocalDate

// 홈의 "오늘 할 일"을 묶음과 학습 기록으로 계산한다. 화면과 저장 방식을 모르는 순수 계산이라 JVM 테스트로 규칙을 고정한다.
// 규칙의 근거와 사용자 결정은 docs/scope.md의 첫 버전 절과 README의 UI 결정 절에 있다.

/** 하루에 새로 내주는 단어 수(2026-11-29 사용자 확정 "제안대로", 연구 근거 없는 시작값). */
const val DAILY_NEW_WORDS = 5

const val DAILY_SHORTS = 4
const val SHORTS_WITH_LONG = 2
const val UNLOCK_PASSAGES = 6
const val UNLOCK_SCORE = 9

/** 익히기를 시작한 단어 하나의 복습 상태. due가 null이면 졸업해 더 묻지 않는다. */
data class WordProgress(val wordId: String, val stage: Int, val due: LocalDate?, val introducedOn: LocalDate, val reservedRecallSentence: Boolean = false)

enum class SessionKind { Review, Learn, Reading, Short }

/** 끝까지 마친 학습 한 번. 연속 일수와 오늘 마친 일을 이것으로 센다. */
data class FinishedSession(val kind: SessionKind, val on: LocalDate, val passageId: String? = null, val score: Int? = null)

/**
 * 홈과 기록 화면이 읽는 학습 기록. 날짜는 그때의 기기 시간대 날짜다(docs/research.md "오늘의 경계").
 * wordbook은 지문에서 단어장에 넣었고 아직 익히기를 시작하지 않은 단어 id를 넣은 순서대로 둔다.
 * studySeconds는 날마다 공부한 초(마치지 않고 닫은 학습 포함), reviewedByDay는 날마다 일정에 센 복습 답 수다.
 */
data class LearningRecords(
    val words: List<WordProgress> = emptyList(),
    val wordbook: List<String> = emptyList(),
    val sessions: List<FinishedSession> = emptyList(),
    val longReadingStartedOn: Set<LocalDate> = emptySet(),
    val studySeconds: Map<LocalDate, Int> = emptyMap(),
    val reviewedByDay: Map<LocalDate, Int> = emptyMap(),
    val recallByDay: Map<LocalDate, RecallCounts> = emptyMap(),
)

enum class TaskKind { Review, Short, Reading, Learn }

sealed interface ReadingOption {
    data class Locked(val passages: Int, val correct: Int) : ReadingOption
    data object Optional : ReadingOption
    data object ShortDay : ReadingOption
}

/** 완료 기록을 저장된 순서로 읽어 처음 통과한 시점도 보존한다. 다시 읽으면 같은 글의 최신 점수만 쓴다. */
private fun lockedProgress(sessions: List<FinishedSession>): ReadingOption.Locked? {
    val recent = linkedMapOf<String, Int>()
    for (session in sessions) {
        val id = session.passageId ?: continue
        val score = session.score ?: continue
        recent.remove(id)
        recent[id] = score
        if (recent.size > UNLOCK_PASSAGES) recent.remove(recent.keys.first())
        if (recent.size == UNLOCK_PASSAGES && recent.values.sum() >= UNLOCK_SCORE) return null
    }
    return ReadingOption.Locked(recent.size, recent.values.sum())
}

/**
 * 홈의 할 일 판 하나. remaining은 판에 적을 남은 수(단어 수 또는 문제 수)다.
 * 지문 판의 reread가 참이면 묶음의 지문을 모두 읽어, 가장 오래전에 읽은 지문을 다시 읽는다는 뜻이다.
 */
data class TodayTask(
    val kind: TaskKind,
    val remaining: Int,
    val done: Boolean,
    val passage: Passage? = null,
    val reread: Boolean = false,
    val readingOption: ReadingOption? = null,
) {
    val canStart: Boolean get() = !done && readingOption !is ReadingOption.Locked && readingOption != ReadingOption.ShortDay
}

data class TodayPlan(val tasks: List<TodayTask>, val streakDays: Int, val studiedToday: Boolean) {
    val doneCount: Int get() = tasks.count { it.done }
    val goalCount: Int get() = tasks.count { it.readingOption == null }
}

fun todayPlan(pack: Pack, records: LearningRecords, today: LocalDate): TodayPlan {
    val tasks = buildList {
        reviewTask(records, today)?.let(::add)
        addAll(readingTasks(pack, records, today))
        learnTask(pack, records, today)?.let(::add)
    }
    val studiedDays = records.sessions.map { it.on }.toSet()
    return TodayPlan(tasks, streakDays(studiedDays, today), today in studiedDays)
}

fun readingTasks(pack: Pack, records: LearningRecords, today: LocalDate): List<TodayTask> {
    val shorts = records.sessions.filter { it.kind == SessionKind.Short }
    val shortsToday = shorts.filter { it.on == today }
    val locked = if (pack.shorts.isEmpty()) null else lockedProgress(shorts)
    val longFinished = finishedToday(records, SessionKind.Reading, today)
    val longSelected = longFinished || (locked == null && today in records.longReadingStartedOn)
    val readingOption = when {
        longFinished || pack.shorts.isEmpty() -> null
        locked != null -> locked
        longSelected -> null
        shortsToday.size > SHORTS_WITH_LONG -> ReadingOption.ShortDay
        else -> ReadingOption.Optional
    }
    return listOfNotNull(
        shortTask(pack, shorts, shortsToday, if (longSelected) SHORTS_WITH_LONG else DAILY_SHORTS),
        readingTask(pack, records, today, readingOption),
    )
}

private fun finishedToday(records: LearningRecords, kind: SessionKind, today: LocalDate) =
    records.sessions.any { it.kind == kind && it.on == today }

/** 복습할 단어가 없고 오늘 복습도 하지 않았으면 판을 두지 않는다. 복습을 마쳐도 남은 단어가 있으면 마친 것으로 보지 않는다. */
private fun reviewTask(records: LearningRecords, today: LocalDate): TodayTask? {
    val due = records.words.count { progress -> progress.due?.let { it <= today } ?: false }
    val done = due == 0 && finishedToday(records, SessionKind.Review, today)
    return if (due > 0 || done) TodayTask(TaskKind.Review, due, done) else null
}

/**
 * 아직 읽지 않은 지문 중 day가 가장 앞선 것이 오늘의 지문이다. 하루 한 편이라 오늘 읽었으면 마친 것이다.
 * 모두 읽었으면 가장 오래전에 읽은 지문을 다시 읽게 한다(docs/scope.md 첫 버전). 다음 묶음은 앱 업데이트로 들어온다.
 */
private fun readingTask(pack: Pack, records: LearningRecords, today: LocalDate, option: ReadingOption?): TodayTask {
    if (option is ReadingOption.Locked || option == ReadingOption.ShortDay) {
        return TodayTask(TaskKind.Reading, 0, done = false, readingOption = option)
    }
    if (finishedToday(records, SessionKind.Reading, today)) return TodayTask(TaskKind.Reading, 0, done = true)
    val lastRead = records.sessions
        .filter { it.kind == SessionKind.Reading && it.passageId != null }
        .groupBy { it.passageId!! }
        .mapValues { (_, sessions) -> sessions.maxOf { it.on } }
    val ordered = pack.passages.sortedBy { it.day }
    val next = ordered.firstOrNull { it.id !in lastRead }
    if (next != null) return TodayTask(TaskKind.Reading, next.questions.size, done = false, passage = next, readingOption = option)
    val oldest = ordered.minByOrNull { lastRead.getValue(it.id) }
    return TodayTask(TaskKind.Reading, oldest?.questions?.size ?: 0, done = false, passage = oldest, reread = oldest != null, readingOption = option)
}

/** 오늘 덜 읽은 종류를 우선하고, 같은 종류에서는 안 읽은 글부터, 다시 읽을 때는 가장 오래된 글부터 낸다. */
private fun shortTask(pack: Pack, shorts: List<FinishedSession>, shortsToday: List<FinishedSession>, quota: Int): TodayTask? {
    if (pack.shorts.isEmpty()) return null
    val remaining = (quota - shortsToday.size).coerceAtLeast(0)
    if (remaining == 0) return TodayTask(TaskKind.Short, 0, done = true)

    val byId = pack.shorts.associateBy { it.id }
    val byKind = shortsToday.mapNotNull { byId[it.passageId]?.kind }.groupingBy { it }.eachCount()
    val lastRead = shorts.mapIndexed { index, session -> session.passageId to index }.toMap()
    val next = pack.shorts.minWith(compareBy({ byKind[it.kind] ?: 0 }, { lastRead[it.id] ?: -1 }))
    return TodayTask(TaskKind.Short, remaining, done = false, passage = next, reread = next.id in lastRead)
}

/** 오늘 새로 익힐 단어 수는 하루 몫에서 오늘 이미 익힌 수를 뺀 값이고, 내줄 단어가 모자라면 그만큼만이다. */
private fun learnTask(pack: Pack, records: LearningRecords, today: LocalDate): TodayTask? {
    val learnedToday = records.words.count { it.introducedOn == today }
    val remaining = newWordQueue(pack, records).size.coerceAtMost((DAILY_NEW_WORDS - learnedToday).coerceAtLeast(0))
    val done = learnedToday > 0 && remaining == 0
    return if (remaining > 0 || done) TodayTask(TaskKind.Learn, remaining, done) else null
}

/**
 * 새 단어를 내줄 순서. 지문에서 단어장에 넣은 단어가 먼저이고(2026-11-29 사용자 확정), 그다음 기본 목록을
 * 기술 어휘와 일반 어휘에서 하나씩 번갈아 꺼낸다. 이미 익히기를 시작한 단어와 묶음에 없는 id는 뺀다.
 */
fun newWordQueue(pack: Pack, records: LearningRecords): List<String> {
    val started = records.words.map { it.wordId }.toSet()
    val known = pack.words.map { it.id }.toSet()
    val base = interleave(pack.base.tech, pack.base.general)
    return (records.wordbook + base).distinct().filter { it !in started && it in known }
}

private fun interleave(first: List<String>, second: List<String>): List<String> =
    (0 until maxOf(first.size, second.size)).flatMap { listOfNotNull(first.getOrNull(it), second.getOrNull(it)) }

/** 오늘까지 하루도 빠지지 않고 공부한 날 수. 오늘 아직 안 했으면 어제까지 이어진 날을 센다(오늘 하면 이어진다). */
fun streakDays(studiedDays: Set<LocalDate>, today: LocalDate): Int {
    var cursor = if (today in studiedDays) today else today.minusDays(1)
    var count = 0
    while (cursor in studiedDays) {
        count += 1
        cursor = cursor.minusDays(1)
    }
    return count
}
