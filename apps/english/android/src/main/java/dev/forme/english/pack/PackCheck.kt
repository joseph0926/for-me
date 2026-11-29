package dev.forme.english.pack

// 묶음이 앱과 학습 기록의 약속을 지키는지 본다. 작성 규칙은 docs/pack.md가 소유하고, 여기에는 기계로 확인할 수 있는 것만 둔다.
// 문제를 모두 모아 돌려주므로 한 번에 여러 파일의 잘못을 고칠 수 있다.

val PASSAGE_WORDS = 150..200
private const val SENTENCES_PER_WORD = 3
private const val DISTRACTORS_PER_WORD = 3
private const val CHOICES_PER_QUESTION = 3
private val questionOrder = QuestionKind.entries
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
    pack.passages.forEach { problems += checkPassage(it, wordIds) }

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

private fun checkPassage(passage: Passage, wordIds: Set<String>): List<String> {
    val where = "지문 ${passage.id}"
    val problems = mutableListOf<String>()
    val count = wordCount(passage.text)
    if (count !in PASSAGE_WORDS) problems += "$where: 길이는 ${PASSAGE_WORDS.first}~${PASSAGE_WORDS.last}단어여야 함(${count}단어)"
    if (curlyQuotes.containsMatchIn(passage.text)) problems += "$where: 본문에 둥근 따옴표"

    val tokens = tokenize(passage.text).toSet()
    (tokens - passage.glossary.keys).sorted().forEach { problems += "$where: 뜻이 없는 낱말 '$it'" }
    (passage.glossary.keys - tokens).sorted().forEach { problems += "$where: 본문에 없는 뜻 키 '$it'" }
    passage.glossary.forEach { (token, gloss) ->
        if (gloss.meaning.isBlank() || !hangul.containsMatchIn(gloss.pron)) problems += "$where: '$token'의 뜻이나 한글 발음이 비어 있음"
        if (gloss.word != null && gloss.word !in wordIds) problems += "$where: '$token'이 가리키는 단어 ${gloss.word}가 words에 없음"
    }

    if (passage.questions.map { it.kind } != questionOrder) {
        problems += "$where: 문제는 요지, 세부, 추론, 문장 구조 순서로 하나씩이어야 함"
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
