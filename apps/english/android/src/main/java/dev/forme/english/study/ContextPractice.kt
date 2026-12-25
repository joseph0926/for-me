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

/** 배열 전용 예문이다. 뜻을 물을 때까지 남겨 둔 예문은 카드로 미리 보여 주지 않는다. */
data class Phrase(val english: String, val meaning: String)

// 배열 답의 sentenceIndex로 다시 찾으므로 기존 예문의 순서를 유지한다.
internal val phrasesByWord = mapOf(
    "reluctant" to listOf(
        Phrase("I am reluctant to change my plans.", "나는 계획을 바꾸기를 꺼린다."),
        Phrase("Minsu was reluctant to try spicy food.", "민수는 매운 음식을 먹어 보기를 꺼렸다."),
        Phrase("Jisu is reluctant to speak English.", "지수는 영어로 말하기를 꺼린다."),
    ),
    "eligible" to listOf(
        Phrase("You are eligible for a refund.", "당신은 환불을 받을 자격이 있다."),
        Phrase("Mina was eligible for the scholarship.", "미나는 그 장학금을 받을 자격이 있었다."),
        Phrase("New members will be eligible to vote.", "새 회원들은 투표할 자격을 얻게 된다."),
    ),
    "depend" to listOf(
        Phrase("Our plans depend on the weather.", "우리 계획은 날씨에 달려 있다."),
        Phrase("The farmers had to depend on rain.", "농부들은 비에 의존해야 했다."),
        Phrase("You can depend on me.", "너는 나를 믿고 의지해도 된다."),
    ),
    "look" to listOf(
        Phrase("We look forward to the trip.", "우리는 여행을 기대한다."),
        Phrase("I will look for my glasses.", "나는 안경을 찾아볼 것이다."),
        Phrase("Did you look for the key?", "너는 열쇠를 찾아봤니?"),
    ),
    "take" to listOf(
        Phrase("We take lunch to work.", "우리는 직장에 점심을 가져간다."),
        Phrase("Did the repairs take long?", "수리하는 데 오래 걸렸니?"),
        Phrase("I will take an umbrella.", "나는 우산을 가져갈 것이다."),
    ),
    "pay" to listOf(
        Phrase("We pay rent every month.", "우리는 매달 집세를 낸다."),
        Phrase("I had to pay for parking.", "나는 주차 요금을 내야 했다."),
        Phrase("Will you pay by card?", "카드로 결제하시겠어요?"),
    ),
    "wait" to listOf(
        Phrase("I will wait for a reply.", "나는 답장을 기다릴 것이다."),
        Phrase("Did you wait for the bus?", "너는 버스를 기다렸니?"),
        Phrase("We have to wait outside.", "우리는 밖에서 기다려야 한다."),
    ),
    "apply" to listOf(
        Phrase("I will apply for a job.", "나는 일자리에 지원할 것이다."),
        Phrase("Did Jisu apply for a visa?", "지수는 비자를 신청했니?"),
        Phrase("Students can apply for financial aid.", "학생들은 학비 지원을 신청할 수 있다."),
    ),
)

data class ArrangementAttempt(val wordId: String, val sentenceIndex: Int, val grade: String) {
    fun nextIndex(): Int {
        val count = phrasesByWord.getValue(wordId).size
        if (sentenceIndex !in 0 until count) return 0
        return if (grade == Grade.Fail.code) sentenceIndex else (sentenceIndex + 1) % count
    }
}
