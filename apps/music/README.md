# Trackfold

![Trackfold에서 네 장의 커버로 표시한 음악 폴더와 같은 곡을 재생하는 화면, 대기열](docs/images/overview.webp)

휴대폰에 저장한 음악 파일을 재생하는 Android 앱입니다. 2026-11-28에 사용자가 영어 이름 Trackfold를 선택했습니다. [로고와 아이콘](docs/brand.md)은 접힌 음반 속지와 레코드를 담았습니다. 앱 식별자는 `dev.forme.music`입니다(2026-11-28 사용자 결정: "그대로 확정"). 이어듣기 기록과 재생 목록을 지키기 위해 바꾸지 않습니다.

2026-12-12에 Android 가상 기기에 시험 음원 여덟 곡을 넣어 촬영했습니다. [견본 커버 제작 방법](../../docs/sample-photos.md)

공통 개발 절차는 [개발 절차](../../docs/development.md), 조작과 증거 수집 방법은 [QA 절차](../../docs/qa.md)를 따릅니다.

## 현재 상태

현재 버전은 0.9.0입니다. MP3에 기록된 음악 데이터 크기보다 실제 크기가 3% 넘게 작으면 곡 이름 아래에 파일이 잘렸을 수 있다고 표시합니다. 화면에 보이는 곡부터 확인하며 검사 중에도 재생할 수 있습니다. 크기를 확인할 수 없으면 경고를 표시하지 않습니다. 보관함 탭의 내 재생 목록 아래에서 버전을 확인할 수 있습니다. 0.7.0부터 대기열과 재생 목록에서 뺀 곡과 지운 대기열을 되돌릴 수 있고, 곡을 대기열에 담으면 결과를 알려 줍니다. 상세에 다녀와도 보관함의 기준과 스크롤 위치가 남고, 순서를 바꿀 때 화면 밖까지 한 번에 끌 수 있습니다. Android 14 가상 기기에서 확인했고 실제 휴대폰에서는 아직 확인하지 않았습니다. [0.7.0 검증](docs/verification.md#2026-12-23-070-보관함-복귀-대기열-되돌리기와-끌기)

0.6.0부터 보관함에서 내 재생 목록을 열면 커버가 펼쳐지고, 셔플을 누르면 곡이 재생되면서 커버가 잠깐 포개졌다 다시 펼쳐집니다. 네 장으로 된 커버는 목록을 아래로 스크롤하면 각 곡 옆으로 이동하고 맨 위로 돌아오면 다시 모입니다. Android 17 가상 기기에서 확인했고 실제 휴대폰에서는 아직 확인하지 않았습니다. [재생 목록 검증](docs/verification.md#2026-12-12-060-내-재생-목록과-셔플)

0.4.0부터 셔플을 켜면 전체 대기열을 새로 섞어 첫 곡부터 재생하고, 끄면 재생 위치와 남은 순서를 유지합니다. [셔플 검증](docs/verification.md#2026-12-09-040-셔플-시작과-다시-켜기)

0.3.2에서는 곡 검색창과 재생 목록 이름 입력칸을 상태 기반으로 옮겼습니다. [입력 전환 검증](docs/verification.md#2026-12-09-032-곡-검색과-재생-목록-이름-입력-전환) 2026-11-28에 0.1.0으로 [첫 버전의 목표](docs/scope.md#첫-버전의-목표)를 구현했습니다. 재생 엔진은 Media3입니다(버전은 `android/build.gradle.kts`가 정합니다). Android 17 가상 기기에서 사용자 음악 사본으로 재생, 화면 밖 재생, 이어듣기, 덮어 설치, 권한 거절, 파일 삭제를 확인했습니다([검증 기록](docs/verification.md#2026-11-28-010-가상-기기-검증)). 0.3.0에서 [재설계 화면](docs/redesign.md#바꿔-끼움)을 기본으로 바꾸고 옛 화면을 없앴습니다(Android 14 가상 기기에서 덮어 설치와 보존 확인). 사용자는 12월 1일 실제 휴대폰에서 앱을 써 봤다고 확인했습니다. 기기와 설치 빌드, 이어폰이나 블루투스 연결을 끊었을 때의 동작은 보고되지 않았습니다. [사용자 확인 기록](docs/scope.md#할-일) 0.3.1은 기능 변경 없이 빌드 도구를 영어 앱과 같은 최신 안정판으로 옮긴 버전입니다([검증 기록](docs/verification.md#2026-12-08-031-빌드-도구-최신-안정판으로-옮긴-뒤-확인)).

## 문서

- [범위](docs/scope.md): 목표, 첫 버전의 기능과 완료 기준, 할 일
- [기술 조사](docs/research.md): 재생 엔진 후보, Android 17 백그라운드 오디오 제한, 음악 파일 접근과 형식 지원
- [리뷰에서 찾은 문제와 수정 결과](docs/qa-issues.md)
- [검증 기록](docs/verification.md): 재생 엔진 실험과 실행 결과
- [화면 재설계](docs/redesign.md): 묶어 찾기와 여러 곡 담기, 바꿔 끼움, 행동 목록과 전후 결과

## 개발 환경

[영어 앱](../english/README.md)과 같습니다. JDK 17과 이 폴더의 `gradlew`를 씁니다. 필요한 SDK Platform과 Build-Tools는 `android/build.gradle.kts`의 `compileSdk`와 `buildToolsVersion`, Gradle 버전은 `gradle/wrapper/gradle-wrapper.properties`, AGP, Kotlin, KSP 버전은 이 폴더 `build.gradle.kts`의 플러그인 선언이 정합니다. AGP 9는 Kotlin을 내장해 `org.jetbrains.kotlin.android` 플러그인을 쓰지 않고, Compose 플러그인의 Kotlin 버전으로 Kotlin Gradle 플러그인 버전이 맞춰집니다. 이 폴더(`apps/music`)가 Gradle 빌드의 기준 폴더이고, SDK 위치는 `ANDROID_HOME` 또는 Git에서 제외한 `apps/music/local.properties`의 `sdk.dir`로 지정합니다.

`android/build.gradle.kts`에서 `buildToolsVersion`을 지우지 않습니다. 정하지 않으면 Android Gradle 플러그인이 SDK에 다른 Build-Tools를 자동으로 설치합니다.

## Android

최소 Android 버전은 8.0(API 26), 대상 SDK는 36, 컴파일 SDK는 37.1입니다(Compose 1.13 요구). Gradle 모듈은 `:android`입니다.

### 자동 검사

`apps/music` 폴더에서 실행합니다.

```bash
./gradlew --no-daemon :android:lintDebug :android:testDebugUnitTest :android:assembleDebug :android:assembleRelease
```

- 코드 검사: Android Lint 경고를 오류로 처리합니다. 새 버전 알림과 대상 SDK 알림은 장면과 같이 정보로 표시합니다.
- 테스트: 곡 이름 만들기, 정렬과 검색, 재생 목록과 대기열 저장, 잘린 MP3의 길이 보정을 검사합니다. Room 테스트는 Robolectric을 쓰며 실제 기기 동작을 확인하는 검사가 아닙니다.
- 앱 빌드: 디버그 APK(`android/build/outputs/apk/debug/music-debug.apk`)와 서명하지 않은 릴리스 APK(`android/build/outputs/apk/release/music-release-unsigned.apk`)를 만듭니다.

Room의 저장 구조는 `android/schemas`에 남깁니다. 구조를 바꿀 때는 기존 재생 목록과 이어듣기 기록을 보존하는 변환과 검사를 함께 추가합니다.

재생 중에는 5초마다, 그리고 일시정지, 곡 넘김, 위치 이동 때 대기열과 위치를 저장합니다. 강제 종료되면 마지막 저장 뒤 최대 5초가 빠질 수 있습니다.

### 서체

화면은 Wanted Sans 가변 서체(`res/font/wanted_sans.ttf`, npm `wanted-sans` 1.0.3, SIL Open Font License 1.1)를 앱에 넣어 씁니다.

### 버전

장면과 같은 [시맨틱 버전 규칙](../video/README.md#버전)을 씁니다. 버전은 `android/build.gradle.kts`의 `appVersion` 한 곳에서만 바꿉니다. 0.1.0부터 시작했습니다.

## UI 결정

화면(`ui` 패키지)의 결정입니다. 다음 화면 작업은 이 절을 먼저 읽습니다. 이 저장소에서는 파일만 두고 커밋은 사용자가 합니다(2026-11-28 사용자 결정: "apps/music에 둠").

### 정체성

오늘의레퍼런스 완성작 속지의 값입니다. 토큰은 `ui/SokjiTheme.kt` 한 곳에 있습니다.

- 서체: Wanted Sans 하나. 제목 굵게(700), 자간 -0.02em. 화면 제목 28, 상세 제목 26, 재생 화면 곡 제목 24, 목록 행 15와 보조 줄 14.
- 바탕과 강조색: 무채색 바탕 `#f4f4f5`, 면 `#ffffff`와 `#e9e9eb`, 강조색 주홍 `#d93a1c` 하나(작은 글자는 `#c1351b`). 재생 화면은 커버 색을 어둡게 깔고 강조색은 `#ff6a45`.
- 모서리: 4dp 하나.
- 모션: 감속 곡선(0.22, 1, 0.36, 1). 시트 320ms, 화면 이동 260ms, 작은 움직임 220ms, 곡이 바뀔 때 재생 화면 배경 600ms. 흐림 등장은 쓰지 않습니다.
- 근거: 레코드 라벨의 주홍. 면을 채운 칸, 떠 있는 카드, 테두리 원으로 묶지 않습니다.

### 보호 목록

- 저장과 재생: `MusicViewModel`, `PlayerConnection`, `playback`, `data`의 동작. 2026-11-28 재설계는 보기만 바꾸고, 여러 곡 담기와 묶음 계산은 기존 동작을 바꾸지 않고 더했습니다.
- 곡을 누르면 그 목록 순서로 바로 재생, 곡 이름은 확장자를 뺀 파일 이름, 다시 열 때 저절로 재생하지 않음.
- [행동 목록](docs/redesign.md#행동-목록과-전후-결과)의 21줄.

### 사용자 결정

- 2026-11-28 "속지를 제대로 옮기기": 재설계 정체성은 속지를 유지합니다. 어두운 무대(라임), 카세트 라벨(자주) 안은 고르지 않았습니다.
- 2026-11-28 묶음 기준은 폴더, 파일 이름의 가수, 태그 아티스트(채널), 추가한 달 네 가지 모두.
- 2026-11-28 모으기는 여러 곡 골라 담기와 묶음째 재생 목록 만들기 둘 다.
- 속지 완성작의 사용자 결정(고운바탕과 IBM Plex Sans KR로 돌아가지 않음, 누런 바탕과 흙빛 커버로 돌아가지 않음, 상자로 묶지 않음)을 따릅니다.
