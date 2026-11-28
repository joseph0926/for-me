plugins {
    id("com.android.application") version "8.13.2" apply false
    id("org.jetbrains.kotlin.android") version "2.2.21" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.2.21" apply false
    // 앱 앨범 저장(Room)의 코드 생성. 음악 앱과 같은 버전이다.
    id("com.google.devtools.ksp") version "2.2.21-2.0.5" apply false
}
