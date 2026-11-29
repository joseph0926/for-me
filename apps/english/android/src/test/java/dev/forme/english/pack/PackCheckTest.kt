package dev.forme.english.pack

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PackCheckTest {
    private val ensure = Word(
        id = "ensure",
        word = "ensure",
        pron = "인슈어",
        meaning = "반드시 ~하게 하다",
        sentences = listOf(
            Sentence("Run the tests to [[ensure]] nothing broke.", "아무것도 깨지지 않았는지 확실히 하려고 테스트를 돌리세요."),
            Sentence("A lock can [[ensure]] only one writer.", "잠금은 쓰는 쪽을 하나로 보장할 수 있습니다."),
            Sentence("Please [[ensure]] the door is closed.", "문이 닫혔는지 꼭 확인해 주세요."),
        ),
        distractors = listOf("미루다", "감추다", "나누다"),
    )

    // 150단어를 채우려고 같은 문장을 반복한 본문. 낱말은 the, tests, ensure 셋뿐이다.
    private val text = List(50) { "the tests ensure" }.joinToString(" ")

    private val passage = Passage(
        id = "day01-sample",
        day = 1,
        kind = PassageKind.Tech,
        topic = "보기",
        title = "Sample",
        text = text,
        glossary = mapOf(
            "the" to Gloss("그", "더"),
            "tests" to Gloss("테스트들", "테스츠"),
            "ensure" to Gloss("보장하다", "인슈어", word = "ensure"),
        ),
        questions = listOf(
            question(QuestionKind.Gist),
            question(QuestionKind.Detail),
            question(QuestionKind.Inference),
            question(QuestionKind.Structure, quote = "the tests [[ensure]]"),
        ),
    )

    private fun question(kind: QuestionKind, quote: String? = null) = Question(
        kind = kind,
        prompt = "무엇인가요?",
        quote = quote,
        choices = listOf("가", "나", "다"),
        answer = 0,
        evidence = "the tests ensure",
        explain = "설명",
    )

    private fun pack(
        words: List<Word> = listOf(ensure),
        passages: List<Passage> = listOf(passage),
        base: BaseList = BaseList(tech = listOf("ensure"), general = emptyList()),
    ) = Pack(words, passages, base)

    @Test
    fun `규칙을 지킨 묶음에는 문제가 없다`() {
        assertEquals(emptyList<String>(), checkPack(pack()))
    }

    @Test
    fun `같은 단어 id가 두 파일에 있으면 알린다`() {
        assertTrue(checkPack(pack(words = listOf(ensure, ensure))).any { "단어 id가 겹침: ensure" in it })
    }

    @Test
    fun `예문의 목표 단어 표시가 없거나 둘이면 알린다`() {
        val sentences = listOf(
            Sentence("No marker here.", "표시 없음"),
            Sentence("[[Two]] [[markers]].", "표시 둘"),
            ensure.sentences[2],
        )
        val problems = checkPack(pack(words = listOf(ensure.copy(sentences = sentences))))
        assertTrue(problems.any { "1번 예문" in it })
        assertTrue(problems.any { "2번 예문" in it })
    }

    @Test
    fun `오답 뜻에 정답 뜻이 섞이면 알린다`() {
        val word = ensure.copy(distractors = listOf("반드시 ~하게 하다", "감추다", "나누다"))
        assertTrue(checkPack(pack(words = listOf(word))).any { "정답 뜻이 들어 있음" in it })
    }

    @Test
    fun `뜻이 없는 낱말과 본문에 없는 뜻 키를 알린다`() {
        val glossary = passage.glossary - "tests" + ("missing" to Gloss("없음", "미싱"))
        val problems = checkPack(pack(passages = listOf(passage.copy(glossary = glossary))))
        assertTrue(problems.any { "뜻이 없는 낱말 'tests'" in it })
        assertTrue(problems.any { "본문에 없는 뜻 키 'missing'" in it })
    }

    @Test
    fun `뜻이 가리키는 단어가 words에 없으면 알린다`() {
        val glossary = passage.glossary + ("tests" to Gloss("테스트들", "테스츠", word = "test"))
        assertTrue(checkPack(pack(passages = listOf(passage.copy(glossary = glossary)))).any { "단어 test가 words에 없음" in it })
    }

    @Test
    fun `지문이 150단어보다 짧으면 알린다`() {
        val short = passage.copy(text = List(49) { "the tests ensure" }.joinToString(" "))
        assertTrue(checkPack(pack(passages = listOf(short))).any { "(147단어)" in it })
    }

    @Test
    fun `근거 구절과 인용이 본문 글자 그대로가 아니면 알린다`() {
        val questions = passage.questions.map {
            if (it.kind == QuestionKind.Structure) it.copy(quote = "the [[tests]] ensured") else it.copy(evidence = "The tests ensure")
        }
        val problems = checkPack(pack(passages = listOf(passage.copy(questions = questions))))
        assertTrue(problems.any { "근거 구절이 본문에 그대로 없음" in it })
        assertTrue(problems.any { "인용이 본문에 그대로 없음" in it })
    }

    @Test
    fun `문제 순서가 다르거나 정답 번호가 선택지 밖이면 알린다`() {
        val questions = passage.questions.reversed().map { it.copy(answer = 3) }
        val problems = checkPack(pack(passages = listOf(passage.copy(questions = questions))))
        assertTrue(problems.any { "요지, 세부, 추론, 문장 구조 순서" in it })
        assertTrue(problems.any { "정답 번호가 선택지 밖" in it })
    }

    @Test
    fun `지문 day에 빈칸이 있으면 알린다`() {
        assertTrue(checkPack(pack(passages = listOf(passage.copy(day = 2)))).any { "day는 1부터" in it })
    }

    @Test
    fun `기본 목록 단어가 words에 없으면 알린다`() {
        val base = BaseList(tech = listOf("ensure"), general = listOf("reluctant"))
        assertTrue(checkPack(pack(base = base)).any { "기본 목록 단어가 words에 없음: reluctant" in it })
    }

    @Test
    fun `하이픈은 낱말을 나누고 아포스트로피는 붙여 둔다`() {
        assertEquals(listOf("device", "to", "device", "request's", "users"), tokenize("Device-to-device request's users'."))
    }
}
