package dev.forme.english.pack

// 지문 본문을 누를 수 있는 낱말로 나누는 규칙. 뜻 사전(glossary)의 키와 화면의 낱말 나누기가 이 하나를 쓴다.
// 하이픈은 낱말을 나누고(device-to-device는 device, to, device), 낱말 안의 아포스트로피는 붙여 둔다(request's).
private val tokenPattern = Regex("""[A-Za-z]+(?:'[A-Za-z]+)*""")

fun tokenize(text: String): List<String> = tokenRanges(text).map { it.second }

/** 본문에서 누를 수 있는 낱말의 자리와 뜻 사전 키(소문자). 화면이 낱말을 누를 수 있게 만들 때 쓴다. */
fun tokenRanges(text: String): List<Pair<IntRange, String>> =
    tokenPattern.findAll(text).map { it.range to it.value.lowercase() }.toList()

/** 지문 길이 규칙에 쓰는 단어 수. 공백으로 나눈 덩어리 수로, 화면의 "n단어" 표기와 같다. */
fun wordCount(text: String): Int = text.split(Regex("""\s+""")).count { it.isNotEmpty() }

private val markerPattern = Regex("""\[\[([^\[\]]+)]]""")

/** [[ ]]로 감싼 부분들. 예문의 목표 단어와 문장 구조 문제의 가리킨 부분을 찾는다. */
fun markedParts(text: String): List<String> = markerPattern.findAll(text).map { it.groupValues[1] }.toList()

/** [[ ]] 표시를 지운 글. */
fun withoutMarkers(text: String): String = markerPattern.replace(text) { it.groupValues[1] }
