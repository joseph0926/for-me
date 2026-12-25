// 앱 버전은 시맨틱 버전 하나만 고친다.
val appVersion = "0.8.0"

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}

android {
    namespace = "dev.forme.music"
    // Compose 1.13(BOM 2026.11.01)이 컴파일 SDK 37.1 이상을 요구한다(AAR 메타데이터, 영어 앱 0.0.1 검증 기록).
    // 컴파일 SDK는 쓸 수 있는 API만 정한다. 실행 동작을 바꾸는 대상 SDK는 36 그대로다.
    compileSdk {
        version = release(37) { minorApiLevel = 1 }
    }
    // 정하지 않으면 AGP가 SDK에 다른 Build-Tools를 자동 설치한다(2026-11-28 검증 기록).
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = "dev.forme.music"
        minSdk = 26
        targetSdk = 36
        versionCode = semanticVersionCode(appVersion)
        versionName = appVersion
    }
    buildFeatures {
        buildConfig = true
        compose = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    testOptions { unitTests.isIncludeAndroidResources = true }
    lint {
        warningsAsErrors = true
        // 새 버전 출시 알림은 고정된 빌드의 실패 조건으로 삼지 않는다. 대상 SDK 상향은 기기 검증과 함께 진행한다.
        informational += setOf("GradleDependency", "AndroidGradlePluginVersion", "NewerVersionAvailable", "OldTargetApi")
    }
}

kotlin { jvmToolchain(17) }

// APK 파일 이름을 모듈 폴더 이름(android) 대신 앱 이름으로 만든다: music-debug.apk, music-release-unsigned.apk
base { archivesName.set("music") }

/**
 * Android는 versionCode가 커져야 업데이트로 설치하므로 주 * 10000 + 부 * 100 + 수로 계산한다.
 * 부와 수가 100 이상이면 다음 자리와 겹쳐 순서가 틀어지므로 빌드를 멈춘다.
 */
fun semanticVersionCode(version: String): Int {
    val match = Regex("""(\d+)\.(\d+)\.(\d+)""").matchEntire(version)
        ?: error("appVersion은 주.부.수 형식이어야 합니다: $version")
    val (major, minor, patch) = match.destructured.toList().map(String::toInt)
    check(minor < 100 && patch < 100) { "부와 수 버전은 99 이하여야 합니다: $version" }
    return major * 10_000 + minor * 100 + patch
}
ksp { arg("room.schemaLocation", "$projectDir/schemas") }

dependencies {
    implementation(platform("androidx.compose:compose-bom:2026.11.01"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.activity:activity-compose:1.11.0")
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.9.4")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.9.4")
    implementation("androidx.room:room-runtime:2.8.4")
    ksp("androidx.room:room-compiler:2.8.4")
    implementation("androidx.media3:media3-exoplayer:1.11.1")
    implementation("androidx.media3:media3-session:1.11.1")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.16.1")
    testImplementation("androidx.test:core:1.7.0")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.10.2")
}
