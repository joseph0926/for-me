import com.android.build.api.artifact.SingleArtifact

// 앱 버전은 시맨틱 버전 하나만 고친다. 올리는 규칙은 README의 버전 절을 따른다.
val appVersion = "0.20.0"
val appId = "dev.forme.english"

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
    id("com.google.devtools.ksp")
}

android {
    namespace = "dev.forme.english"
    // Compose 1.13(BOM 2026.11.01)이 컴파일 SDK 37.1 이상을, androidx core 1.19가 37을 요구한다(AAR 메타데이터).
    // 컴파일 SDK는 쓸 수 있는 API만 정한다. 실행 동작을 바꾸는 대상 SDK는 다른 앱과 같은 36이다.
    compileSdk {
        version = release(37) { minorApiLevel = 1 }
    }
    // 정하지 않으면 AGP가 SDK에 다른 Build-Tools를 자동 설치한다(음악 앱 2026-11-28 검증 기록).
    buildToolsVersion = "36.0.0"

    defaultConfig {
        // 출시 뒤 바꾸지 않는다(2026-11-29 사용자 결정, docs/research.md#개발-스택).
        applicationId = appId
        minSdk = 34
        targetSdk = 36
        versionCode = semanticVersionCode(appVersion)
        versionName = appVersion
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    lint {
        warningsAsErrors = true
        // 새 버전 출시 알림은 고정된 빌드의 실패 조건으로 삼지 않는다. 대상 SDK 상향은 기기 검증과 함께 진행한다.
        informational += setOf("GradleDependency", "AndroidGradlePluginVersion", "NewerVersionAvailable", "OldTargetApi")
    }
}

// APK 파일 이름을 모듈 폴더 이름(android) 대신 앱 이름으로 만든다: english-debug.apk, english-release-unsigned.apk
base { archivesName.set("english") }

// 학습 기록 저장 구조를 남긴다. 구조를 바꿀 때 기존 기록을 옮기는 변환을 이 기록과 함께 검사한다.
ksp { arg("room.schemaLocation", "$projectDir/schemas") }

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

/**
 * 병합된 매니페스트를 검사한다. 의존성이 병합으로 권한을 더할 수 있어(Stillfold에서 ACCESS_NETWORK_STATE, WAKE_LOCK)
 * 허용한 권한 밖의 권한이 생기면 빌드를 멈춘다. 학습 내용과 소리는 기기 안에서 끝나므로 인터넷 권한이 없어야 한다.
 * 음성 읽기는 Android 11 이상을 대상으로 하면 TTS_SERVICE 조회 선언이 있어야 엔진을 찾는다.
 */
abstract class VerifyManifestTask : DefaultTask() {
    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val mergedManifest: RegularFileProperty

    @get:Input
    abstract val allowedPermissions: SetProperty<String>

    @TaskAction
    fun verify() {
        val manifest = mergedManifest.get().asFile.readText()
        val declared = Regex("""<uses-permission(?:-sdk-23)?\s[^>]*android:name="([^"]+)"""")
            .findAll(manifest)
            .map { it.groupValues[1] }
            .toSet()
        val unexpected = declared - allowedPermissions.get()
        check(unexpected.isEmpty()) {
            "허용하지 않은 권한이 병합 매니페스트에 있습니다: ${unexpected.sorted()} (${mergedManifest.get().asFile})"
        }
        val ttsQuery = Regex("""<action\s[^>]*android:name="android\.intent\.action\.TTS_SERVICE"""")
        check(ttsQuery.containsMatchIn(manifest)) {
            "병합 매니페스트에 TTS_SERVICE 조회 선언(<queries>)이 없습니다."
        }
    }
}

androidComponents {
    onVariants { variant ->
        val name = variant.name.replaceFirstChar(Char::uppercase)
        val verify = tasks.register<VerifyManifestTask>("verify${name}Manifest") {
            mergedManifest.set(variant.artifacts.get(SingleArtifact.MERGED_MANIFEST))
            allowedPermissions.set(setOf(
                "$appId.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION",
                "android.permission.POST_NOTIFICATIONS",
                "android.permission.RECEIVE_BOOT_COMPLETED",
            ))
        }
        tasks.named("check") { dependsOn(verify) }
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2026.11.01"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.core:core-ktx:1.19.1")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.11.1")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.11.1")
    // 학습 기록 저장(2026-11-29 사용자 확정 "Room")
    implementation("androidx.room:room-runtime:2.8.5")
    ksp("androidx.room:room-compiler:2.8.5")
    // assets의 학습 묶음 읽기(2026-11-29 사용자 결정 "kotlinx.serialization")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")

    testImplementation("junit:junit:4.13.2")
}
