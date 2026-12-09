package dev.forme.gallery.library

import java.time.DateTimeException
import java.time.LocalDate
import java.time.YearMonth
import java.util.Locale

/**
 * 검색어가 가리키는 날짜. 보관함의 날짜 표기("2025년 12월 24일", "11월 22일", "11월", "2026년")와
 * 숫자 표기("2025-12-24", "2025.12", "2025/12/24")를 받는다. 해가 없는 "11월 22일"과 "11월"은 모든 해에서 찾는다.
 */
sealed interface DateTerm {
    fun matches(date: LocalDate): Boolean

    data class Day(val date: LocalDate) : DateTerm {
        override fun matches(date: LocalDate) = date == this.date
    }

    data class Month(val month: YearMonth) : DateTerm {
        override fun matches(date: LocalDate) = YearMonth.from(date) == month
    }

    data class Year(val year: Int) : DateTerm {
        override fun matches(date: LocalDate) = date.year == year
    }

    data class MonthDayOfAnyYear(val month: Int, val day: Int) : DateTerm {
        override fun matches(date: LocalDate) = date.monthValue == month && date.dayOfMonth == day
    }

    data class MonthOfAnyYear(val month: Int) : DateTerm {
        override fun matches(date: LocalDate) = date.monthValue == month
    }
}

private val koreanDay = Regex("""(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일""")
private val koreanMonth = Regex("""(\d{4})년\s*(\d{1,2})월""")
private val koreanYear = Regex("""(\d{4})년""")
private val koreanMonthDay = Regex("""(\d{1,2})월\s*(\d{1,2})일""")
private val koreanMonthOnly = Regex("""(\d{1,2})월""")
private val numericDay = Regex("""(\d{4})[-./](\d{1,2})[-./](\d{1,2})""")
private val numericMonth = Regex("""(\d{4})[-./](\d{1,2})""")

/** 날짜로 읽을 수 없거나 없는 날짜(13월, 2월 30일)면 null */
fun parseDateTerm(query: String): DateTerm? {
    val text = query.trim()
    fun MatchResult.n(index: Int) = groupValues[index].toInt()
    return try {
        koreanDay.matchEntire(text)?.let { DateTerm.Day(LocalDate.of(it.n(1), it.n(2), it.n(3))) }
            ?: numericDay.matchEntire(text)?.let { DateTerm.Day(LocalDate.of(it.n(1), it.n(2), it.n(3))) }
            ?: koreanMonth.matchEntire(text)?.let { DateTerm.Month(YearMonth.of(it.n(1), it.n(2))) }
            ?: numericMonth.matchEntire(text)?.let { DateTerm.Month(YearMonth.of(it.n(1), it.n(2))) }
            ?: koreanYear.matchEntire(text)?.let { DateTerm.Year(it.n(1)) }
            ?: koreanMonthDay.matchEntire(text)?.let {
                // 2월 29일도 받도록 윤년으로 날짜가 있는지만 확인한다.
                LocalDate.of(2024, it.n(1), it.n(2))
                DateTerm.MonthDayOfAnyYear(it.n(1), it.n(2))
            }
            ?: koreanMonthOnly.matchEntire(text)?.let { match -> match.n(1).takeIf { it in 1..12 }?.let(DateTerm::MonthOfAnyYear) }
    } catch (e: DateTimeException) {
        null
    }
}

/** 검색 결과. [best]는 잘 맞는 순서, [recentByDay]는 같은 결과를 날짜별 최근 순으로 묶은 것이다. */
data class SearchResult(val best: List<MediaItem>, val recentByDay: List<MediaGroup>) {
    val count: Int get() = best.size
}

/** 맞는 정도. 날짜가 맞으면 앨범 이름보다, 앨범 이름이 맞으면 파일 이름보다 앞에 둔다. */
private const val DATE_SCORE = 3
private const val COLLECTION_SCORE = 2
private const val FILE_NAME_SCORE = 1

/**
 * 날짜, 앨범 이름, 파일 이름으로 찾는다. [collectionNames]는 항목마다 속한 모음의 이름이다
 * (기기 폴더, 앱 앨범, 즐겨찾기). 이름 비교는 대소문자를 가리지 않는다.
 */
fun search(query: String, library: Library, collectionNames: Map<Long, List<String>>): SearchResult {
    val text = query.trim()
    if (text.isEmpty()) return SearchResult(emptyList(), emptyList())
    val lower = text.lowercase(Locale.ROOT)
    val dateTerm = parseDateTerm(text)

    fun score(item: MediaItem): Int = when {
        dateTerm?.matches(library.dateOf(item)) == true -> DATE_SCORE
        collectionNames[item.id].orEmpty().any { lower in it.lowercase(Locale.ROOT) } -> COLLECTION_SCORE
        lower in item.displayName.lowercase(Locale.ROOT) -> FILE_NAME_SCORE
        else -> 0
    }

    val scored = library.items.map { it to score(it) }.filter { it.second > 0 }
    val captureOrder = compareByDescending<MediaItem> { it.takenAtMillis }.thenByDescending { it.id }
    val best = scored.sortedWith(compareByDescending<Pair<MediaItem, Int>> { it.second }.thenComparator { a, b -> captureOrder.compare(a.first, b.first) })
        .map { it.first }
    val recent = scored.map { it.first }.sortedWith(captureOrder)
    val byDay = recent.groupBy { library.dateOf(it) }.map { (date, items) -> MediaGroup(date.toString(), date, items) }
    return SearchResult(best, byDay)
}
