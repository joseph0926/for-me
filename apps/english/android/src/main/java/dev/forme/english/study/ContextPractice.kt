package dev.forme.english.study

/** 두 빈칸의 순서대로 카드를 놓는다. 두 문장 모두 뜻이 갈리는 단서를 담는다. */
data class WordPair(val first: String, val second: String, val firstPrompt: String, val secondPrompt: String)

private val pairs = listOf(
    WordPair("explicit", "implicit", "The manual gives ____ instructions in writing.", "His silence suggested ____ agreement, without a word."),
    WordPair("preceding", "subsequent", "Read the ____ chapter before this one.", "The bug was fixed in a ____ release, two weeks later."),
    WordPair("mandatory", "voluntary", "Attendance is ____ for everyone by law.", "The extra workshop is ____ and you may skip it."),
    WordPair("send", "receive", "Press this button to ____ the email to me.", "You will ____ my reply in your inbox."),
    WordPair("rise", "raise", "Prices ____ when tickets sell out.", "Please ____ your hand to ask a question."),
    WordPair("save", "delete", "Click here to ____ a copy for tomorrow.", "Click here to ____ the file permanently."),
)
internal val pairByWord = pairs.flatMap { listOf(it.first to it, it.second to it) }.toMap()

/** 전체 문장의 어순 대신 목표 단어가 들어간 표현의 어순을 연습한다. */
data class Phrase(val english: String, val meaning: String)

internal val phraseByWord = mapOf(
    "reluctant" to Phrase("reluctant to change plans", "계획 바꾸기를 꺼리는"),
    "eligible" to Phrase("eligible for a refund", "환불받을 자격이 있는"),
    "depend" to Phrase("depend on the weather", "날씨에 달려 있다"),
    "look" to Phrase("look forward to the trip", "여행을 고대하다"),
    "take" to Phrase("take part in the meeting", "회의에 참여하다"),
    "pay" to Phrase("pay attention to the signs", "표지판에 주의를 기울이다"),
    "wait" to Phrase("wait for a reply", "답장을 기다리다"),
    "apply" to Phrase("apply for a job", "일자리에 지원하다"),
)
