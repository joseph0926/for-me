package dev.forme.english.pack

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// 앱에 넣는 학습 묶음의 모양. 파일 배치와 작성 규칙은 docs/pack.md가 소유한다.
// 학습 기록은 이 묶음의 ID(단어 id, 지문 id)만 가리키므로, 한 번 내보낸 ID는 바꾸거나 다른 뜻으로 다시 쓰지 않는다.

/** 목표 단어를 [[ ]]로 감싼 영어 예문과 그 해석. */
@Serializable
data class Sentence(val en: String, val ko: String)

/** 단어장과 복습에 쓰는 단어. 기본 목록 단어와 지문에서 넣을 수 있는 낱말이 모두 여기에 있다. */
@Serializable
data class Word(
    val id: String,
    val word: String,
    // 한글로 적은 발음
    val pron: String,
    val meaning: String,
    // 복습과 다시 묻기에 서로 다른 문장을 쓰려고 셋을 둔다.
    val sentences: List<Sentence>,
    // 뜻 고르기에 섞을 오답 뜻
    val distractors: List<String>,
    // 자주 헷갈리는 쓰임. 틀렸을 때 보여 준다.
    val note: String? = null,
)

/** 지문 낱말 하나의 문맥 뜻. word가 있으면 그 단어를 단어장에 넣을 수 있다(기능어는 비워 둔다). */
@Serializable
data class Gloss(val meaning: String, val pron: String, val word: String? = null)

@Serializable
enum class QuestionKind(val label: String) {
    @SerialName("요지") Gist("요지"),
    @SerialName("세부") Detail("세부"),
    @SerialName("추론") Inference("추론"),
    @SerialName("문장 구조") Structure("문장 구조"),
}

@Serializable
data class Question(
    val kind: QuestionKind,
    val prompt: String,
    // 지문의 한 문장을 보여 줄 때. 가리키는 부분을 [[ ]]로 감싼다. 문장 구조 문제에는 반드시 있다.
    val quote: String? = null,
    val choices: List<String>,
    val answer: Int,
    // 정답의 근거가 되는 지문 속 구절. 지문 글자 그대로다.
    val evidence: String,
    val explain: String,
    // 변경 전 값을 설명하는 본문 문장. 이 문장을 답으로 고른 경우만 다른 글에서 다시 묻는다.
    val previousValueSentence: String? = null,
)

@Serializable
enum class PassageKind {
    @SerialName("tech") Tech,
    @SerialName("daily") Daily,
}

@Serializable
data class Passage(
    val id: String,
    // 몇째 날의 지문인지. 1부터 빈칸 없이 이어진다.
    val day: Int,
    val kind: PassageKind,
    val topic: String,
    val title: String,
    // 문단은 빈 줄("\n\n")로 나눈다.
    val text: String,
    // 키는 본문 낱말을 tokenize()로 나눈 소문자 형태다.
    val glossary: Map<String, Gloss>,
    val questions: List<Question>,
)

/** 하루 몇 개씩 새 단어로 내주는 기본 목록. 순서대로 내준다. */
@Serializable
data class BaseList(val tech: List<String>, val general: List<String>)

/**
 * shorts는 짧은 글(0.6.0)이다. 지문과 같은 모양을 쓰되 길이와 문제 수가 다르고, 하루에 기술 문서와 일상 글 한 편씩이다.
 * 2026-11-29 사용자 피드백 "지문 읽는게 너무 길음 단문 읽기도 추가해서 그걸로 연습이 필요함"으로 더했다.
 */
data class Pack(val words: List<Word>, val passages: List<Passage>, val base: BaseList, val shorts: List<Passage> = emptyList())
