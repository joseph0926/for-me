package dev.forme.english.pack

import dev.forme.english.study.LearningRecords
import dev.forme.english.study.newWordQueue
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Test

// 앱에 넣은 실제 묶음을 검사한다. 앱과 같은 parsePack과 checkPack을 쓴다.
// 분량은 첫 묶음의 사용자 결정(docs/scope.md 첫 버전: 지문 28편 기술 14와 일상 14, 기본 목록 약 200단어 반씩)이다.
class PackContentTest {
    // Gradle은 JVM 테스트를 모듈 폴더(android)에서 실행한다.
    private val packDir = File("src/main/assets/$PACK_DIR")

    private fun jsonFiles(dir: String): Map<String, String> =
        File(packDir, dir).listFiles { file -> file.extension == "json" }.orEmpty().associate { it.name to it.readText() }

    private val pack = parsePack(
        base = File(packDir, "base.json").readText(),
        wordFiles = jsonFiles("words"),
        passageFiles = jsonFiles("passages"),
        shortFiles = jsonFiles("shorts"),
    )

    @Test
    fun `묶음이 형식 규칙을 지킨다`() {
        val problems = checkPack(pack)
        assertEquals("문제 ${problems.size}건:\n" + problems.joinToString("\n"), emptyList<String>(), problems)
    }

    @Test
    fun `단수 안내에서 저장한 낱말을 원형으로 한 번씩 기본 목록보다 먼저 익힌다`() {
        val glossary = pack.shorts.single { it.id == "short04-water-shutoff" }.glossary
        val saved = listOf("water", "workers", "washing", "water").map { glossary.getValue(it).word }
        assertEquals(listOf("water", "worker", "wash", "water"), saved)
        assertEquals(null, glossary.getValue("of").word)
        assertEquals(null, glossary.getValue("riverside").word)
        val queue = newWordQueue(pack, LearningRecords(wordbook = saved.filterNotNull()))
        assertEquals(listOf("water", "worker", "wash"), queue.take(3))
        assertEquals(1, queue.count { it == "water" })
    }

    @Test
    fun `첫 묶음은 지문 28편을 기술과 일상 반씩 담는다`() {
        assertEquals(28, pack.passages.size)
        assertEquals(14, pack.passages.count { it.kind == PassageKind.Tech })
        assertEquals(14, pack.passages.count { it.kind == PassageKind.Daily })
    }

    @Test
    fun `짧은 글은 28일치를 하루 기술 문서와 일상 글 한 편씩 담는다`() {
        // 2026-11-29 사용자가 고른 수정 계획의 권장안: 40~80단어 글 하루 2편, 4주 분량
        assertEquals(56, pack.shorts.size)
        assertEquals((1..28).toList(), pack.shorts.map { it.day }.distinct())
    }

    @Test
    fun `첫 묶음의 기본 목록은 기술 어휘와 일반 어휘 100개씩이다`() {
        assertEquals(100, pack.base.tech.size)
        assertEquals(100, pack.base.general.size)
    }
}
