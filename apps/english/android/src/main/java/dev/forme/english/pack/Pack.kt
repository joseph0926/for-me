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
enum class QuestionKind {
    @SerialName("요지") Gist,
    @SerialName("세부") Detail,
    @SerialName("추론") Inference,
    @SerialName("문장 구조") Structure,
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

data class Pack(val words: List<Word>, val passages: List<Passage>, val base: BaseList)
