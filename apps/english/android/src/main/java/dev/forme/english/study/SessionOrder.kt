package dev.forme.english.study

import java.time.LocalDate
import kotlin.random.Random

// 단어 회차의 문제 순서. 2026-11-29 사용자 피드백 "3개 단어 학습이면 3개 차례대로 보여주고 문제도 순서대로 나옴"으로
// 설명, 첫 문제, 둘째 문제를 모두 같은 단어 순서로 쌓던 배치를 섞는다. 순서가 다음 답의 단서가 되지 않게 하려는 것이다.

/** 설명 카드와 그 단어의 첫 문제 사이에 둘 다른 문제 수. 설명을 보자마자 물으면 방금 본 뜻을 옮겨 적는 일이 된다. */
const val EXPLAIN_GAP = 1

/** 같은 단어의 두 문제 사이에 둘 다른 문제 수. 새 단어 두 번 묻기와 사이를 채우는 단어에 쓴다. */
const val QUIZ_GAP = 2

/** 섞은 배치를 몇 번까지 시도하는지. 회차가 많아야 열다섯 문제 안팎이라 이만큼이면 조건에 맞는 배치를 찾는다. */
private const val ATTEMPTS = 200

/** 같은 날 같은 회차를 다시 열면 같은 순서가 나오도록 날짜로 섞는다. */
fun sessionRandom(today: LocalDate): Random = Random(today.toEpochDay())

/** 한 단어의 문제 하나. 같은 단어의 앞 문제 뒤에 다른 문제를 gapBefore개 이상 둔 다음에 낸다. */
internal data class Step(val item: SessionItem, val gapBefore: Int)

/**
 * 단어마다 정해진 순서(tracks)를 지키며 여러 단어의 문제를 섞는다.
 * 조건에 맞는 배치 중 shuffleScore가 가장 높은 것을 고르고, 하나도 찾지 못하면 단어 순서대로 쌓은 plain을 쓴다.
 */
internal fun arrange(
    tracks: List<List<Step>>,
    random: Random,
    plain: List<SessionItem>,
    shuffleScore: (List<SessionItem>) -> Int,
    maxScore: Int,
): List<SessionItem> {
    var best: List<SessionItem>? = null
    var bestScore = -1
    repeat(ATTEMPTS) {
        val queue = interleave(tracks, random) ?: return@repeat
        val score = shuffleScore(queue)
        if (score > bestScore) {
            best = queue
            bestScore = score
        }
        if (bestScore >= maxScore) return best!!
    }
    return best ?: plain
}

/** 한 번 시도한다. 매번 낼 수 있는 단어 중 하나를 무작위로 고르고, 더 낼 수 있는 단어가 없는데 남은 문제가 있으면 null이다. */
private fun interleave(tracks: List<List<Step>>, random: Random): List<SessionItem>? {
    val next = IntArray(tracks.size)
    val lastAt = IntArray(tracks.size) { -1 }
    val queue = mutableListOf<SessionItem>()
    val total = tracks.sumOf { it.size }
    while (queue.size < total) {
        val ready = tracks.indices.filter { track ->
            val step = tracks[track].getOrNull(next[track]) ?: return@filter false
            lastAt[track] < 0 || queue.size - lastAt[track] - 1 >= step.gapBefore
        }
        if (ready.isEmpty()) return null
        val track = ready[random.nextInt(ready.size)]
        queue += tracks[track][next[track]].item
        lastAt[track] = queue.size - 1
        next[track] += 1
    }
    return queue
}
