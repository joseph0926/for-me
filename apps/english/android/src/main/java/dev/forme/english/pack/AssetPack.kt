package dev.forme.english.pack

import android.content.res.AssetManager

/** 앱에 넣은 묶음을 읽는다. 파일 배치는 PackFiles.kt, 내용 규칙은 PackCheck.kt(JVM 테스트에서 검사)가 소유한다. */
fun loadPack(assets: AssetManager): Pack {
    fun read(path: String) = assets.open(path).bufferedReader().use { it.readText() }
    fun jsonFiles(dir: String): Map<String, String> =
        assets.list("$PACK_DIR/$dir").orEmpty()
            .filter { it.endsWith(".json") }
            .associateWith { read("$PACK_DIR/$dir/$it") }

    return parsePack(read("$PACK_DIR/base.json"), jsonFiles("words"), jsonFiles("passages"), jsonFiles("shorts"))
}
