package dev.forme.english.pack

import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json

// 묶음 파일 배치(assets/pack 아래):
//   base.json            기본 목록(BaseList)
//   words/*.json         단어 배열(List<Word>). 여러 파일로 나눠도 되고, 합친 뒤 id가 겹치면 안 된다.
//   passages/*.json      지문 하나씩(Passage)
//   shorts/*.json        짧은 글 하나씩(Passage). 같은 day에 기술 문서와 일상 글이 한 편씩 있다.
const val PACK_DIR = "pack"

// 모르는 필드를 허용하지 않아 이름을 잘못 쓴 필드가 조용히 버려지지 않게 한다.
private val packJson = Json { ignoreUnknownKeys = false }

/**
 * 파일 내용으로 묶음을 만든다. 앱은 assets에서, JVM 테스트는 소스 폴더에서 같은 파일을 읽어 이 함수에 넘긴다.
 * 해석할 수 없는 파일은 그 파일 이름을 붙여 예외로 알린다.
 */
fun parsePack(
    base: String,
    wordFiles: Map<String, String>,
    passageFiles: Map<String, String>,
    shortFiles: Map<String, String> = emptyMap(),
): Pack {
    fun <T> parse(name: String, block: () -> T): T =
        try {
            block()
        } catch (error: IllegalArgumentException) {
            throw IllegalArgumentException("$name: ${error.message}", error)
        }

    val words = wordFiles.toSortedMap().flatMap { (name, content) ->
        parse(name) { packJson.decodeFromString(ListSerializer(Word.serializer()), content) }
    }
    val passages = passageFiles.toSortedMap()
        .map { (name, content) -> parse(name) { packJson.decodeFromString(Passage.serializer(), content) } }
        .sortedBy { it.day }
    val shorts = shortFiles.toSortedMap()
        .map { (name, content) -> parse(name) { packJson.decodeFromString(Passage.serializer(), content) } }
        .sortedWith(compareBy({ it.day }, { it.kind }))
    return Pack(words, passages, parse("base.json") { packJson.decodeFromString(BaseList.serializer(), base) }, shorts)
}
