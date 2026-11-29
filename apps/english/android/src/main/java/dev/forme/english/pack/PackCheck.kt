package dev.forme.english.pack

// 묶음이 앱과 학습 기록의 약속을 지키는지 본다. 작성 규칙은 docs/pack.md가 소유하고, 여기에는 기계로 확인할 수 있는 것만 둔다.
// 문제를 모두 모아 돌려주므로 한 번에 여러 파일의 잘못을 고칠 수 있다.

val PASSAGE_WORDS = 150..200
val SHORT_WORDS = 40..80
private const val SENTENCES_PER_WORD = 3
private const val DISTRACTORS_PER_WORD = 3
private const val CHOICES_PER_QUESTION = 3
private val questionOrder = QuestionKind.entries
private val shortQuestionOrder = listOf(QuestionKind.Gist, QuestionKind.Detail)
private val wordIdPattern = Regex("""[a-z]+(?:-[a-z]+)*""")
private val hangul = Regex("""[가-힣]""")
// 낱말 나누기는 ASCII 아포스트로피만 안다. 둥근 따옴표가 섞이면 같은 낱말이 다르게 나뉜다.
private val curlyQuotes = Regex("""[‘’“”]""")

fun checkPack(pack: Pack): List<String> {
    val problems = mutableListOf<String>()
    val wordIds = pack.words.map { it.id }.toSet()

    pack.words.groupBy { it.id }.filterValues { it.size > 1 }.keys.forEach { problems += "단어 id가 겹침: $it" }
    pack.words.forEach { problems += checkWord(it) }

    pack.passages.groupBy { it.id }.filterValues { it.size > 1 }.keys.forEach { problems += "지문 id가 겹침: $it" }
    val days = pack.passages.map { it.day }
    if (days != (1..pack.passages.size).toList()) problems += "지문 day는 1부터 빈칸과 겹침 없이 이어져야 함: $days"
    pack.passages.forEach { problems += checkPassage(it, wordIds, PASSAGE_WORDS, questionOrder, "지문") }

    // 학습 기록은 지문과 짧은 글을 같은 passageId 칸으로 가리키므로 둘 사이에도 id가 겹치면 안 된다.
    (pack.passages + pack.shorts).groupBy { it.id }.filterValues { it.size > 1 }.keys
        .filter { id -> pack.shorts.any { it.id == id } }
        .forEach { problems += "짧은 글 id가 겹침: $it" }
    val shortDays = pack.shorts.groupBy { it.day }
    if (shortDays.keys.sorted() != (1..shortDays.size).toList()) problems += "짧은 글 day는 1부터 빈칸 없이 이어져야 함: ${shortDays.keys.sorted()}"
    shortDays.forEach { (day, shorts) ->
        if (shorts.map { it.kind }.sorted() != PassageKind.entries) problems += "짧은 글 day $day: 기술 문서와 일상 글이 한 편씩이어야 함"
    }
    pack.shorts.forEach { problems += checkPassage(it, wordIds, SHORT_WORDS, shortQuestionOrder, "짧은 글") }

    val baseIds = pack.base.tech + pack.base.general
    baseIds.groupBy { it }.filterValues { it.size > 1 }.keys.forEach { problems += "기본 목록에 두 번 나옴: $it" }
    (baseIds.toSet() - wordIds).forEach { problems += "기본 목록 단어가 words에 없음: $it" }
    return problems
}

private fun checkWord(word: Word): List<String> {
    val where = "단어 ${word.id}"
    val problems = mutableListOf<String>()
    if (!wordIdPattern.matches(word.id)) problems += "$where: id는 소문자 영어와 하이픈만 씀"
    if (word.word.isBlank() || word.meaning.isBlank()) problems += "$where: word와 meaning이 비어 있음"
    if (!hangul.containsMatchIn(word.pron)) problems += "$where: pron은 한글 발음이어야 함"
    if (word.sentences.size != SENTENCES_PER_WORD) problems += "$where: 예문은 ${SENTENCES_PER_WORD}개여야 함(${word.sentences.size}개)"
    word.sentences.forEachIndexed { index, sentence ->
        if (markedParts(sentence.en).size != 1) problems += "$where: ${index + 1}번 예문에 [[ ]]가 정확히 하나여야 함"
        if (curlyQuotes.containsMatchIn(sentence.en)) problems += "$where: ${index + 1}번 예문에 둥근 따옴표"
        if (!hangul.containsMatchIn(sentence.ko)) problems += "$where: ${index + 1}번 예문의 해석이 없음"
    }
    if (word.sentences.map { withoutMarkers(it.en) }.toSet().size != word.sentences.size) problems += "$where: 같은 예문이 겹침"
    if (word.distractors.size != DISTRACTORS_PER_WORD || word.distractors.toSet().size != DISTRACTORS_PER_WORD) {
        problems += "$where: 오답 뜻은 서로 다른 ${DISTRACTORS_PER_WORD}개여야 함"
    }
    if (word.meaning in word.distractors) problems += "$where: 오답 뜻에 정답 뜻이 들어 있음"
    return problems
}

/** 지문과 짧은 글이 함께 쓰는 검사. 길이와 문제 순서만 다르고, label은 문제 문구의 앞머리다. */
private fun checkPassage(
    passage: Passage,
    wordIds: Set<String>,
    length: IntRange,
    order: List<QuestionKind>,
    label: String,
): List<String> {
    val where = "$label ${passage.id}"
    val problems = mutableListOf<String>()
    val count = wordCount(passage.text)
    if (count !in length) problems += "$where: 길이는 ${length.first}~${length.last}단어여야 함(${count}단어)"
    if (curlyQuotes.containsMatchIn(passage.text)) problems += "$where: 본문에 둥근 따옴표"

    val tokens = tokenize(passage.text).toSet()
    (tokens - passage.glossary.keys).sorted().forEach { problems += "$where: 뜻이 없는 낱말 '$it'" }
    (passage.glossary.keys - tokens).sorted().forEach { problems += "$where: 본문에 없는 뜻 키 '$it'" }
    passage.glossary.forEach { (token, gloss) ->
        if (gloss.meaning.isBlank() || !hangul.containsMatchIn(gloss.pron)) problems += "$where: '$token'의 뜻이나 한글 발음이 비어 있음"
        if (gloss.word != null && gloss.word !in wordIds) problems += "$where: '$token'이 가리키는 단어 ${gloss.word}가 words에 없음"
    }

    if (passage.questions.map { it.kind } != order) {
        problems += "$where: 문제는 ${order.joinToString(", ") { it.label }} 순서로 하나씩이어야 함"
    }
    passage.questions.forEach { question ->
        val label = "$where ${question.kind} 문제"
        if (question.choices.size != CHOICES_PER_QUESTION || question.choices.toSet().size != CHOICES_PER_QUESTION) {
            problems += "$label: 선택지는 서로 다른 ${CHOICES_PER_QUESTION}개여야 함"
        }
        if (question.answer !in question.choices.indices) problems += "$label: 정답 번호가 선택지 밖"
        if (question.evidence !in passage.text) problems += "$label: 근거 구절이 본문에 그대로 없음"
        val quote = question.quote
        if (question.kind == QuestionKind.Structure && quote == null) problems += "$label: 인용 문장이 없음"
        if (quote != null) {
            if (markedParts(quote).size != 1) problems += "$label: 인용에 [[ ]]가 정확히 하나여야 함"
            if (withoutMarkers(quote) !in passage.text) problems += "$label: 인용이 본문에 그대로 없음"
        }
    }
    return problems
}
