// 2026-12-08 영어 앱과 같은 최신 안정판으로 옮겼다(2026-11-29 사용자 결정, ../english/docs/research.md#개발-스택).
// AGP 9는 Kotlin을 내장해 org.jetbrains.kotlin.android 플러그인을 쓰지 않는다.
// AGP 9.5가 기본으로 가져오는 Kotlin Gradle 플러그인은 2.2.10이고, 아래 Kotlin 플러그인의 버전(2.4.21)으로 맞춰진다.
plugins {
    id("com.android.application") version "9.5.1" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.4.21" apply false
    // 앱 앨범 저장(Room)의 코드 생성. KSP 2.3부터 버전이 Kotlin 버전과 따로 간다. 2.3.13은 결함 공지가 있어 2.3.14를 쓴다.
    id("com.google.devtools.ksp") version "2.3.14" apply false
}
