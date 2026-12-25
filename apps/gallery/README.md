# Stillfold

<img src="artwork/stillfold-logo.png" alt="Stillfold" width="220">

Stillfold는 Android와 Mac에서 사진과 동영상을 보는 개인 갤러리입니다. 이름에는 사진 한 장(still)과 접힌 인화지(fold)를 담았습니다. 두 플랫폼의 앱 식별자는 `dev.forme.gallery`입니다. [로고와 아이콘](docs/brand.md)

공통 개발 절차는 [개발 절차](../../docs/development.md), 조작과 증거 수집 방법은 [QA 절차](../../docs/qa.md)를 따릅니다.

![Stillfold의 Android 월별 사진 보관함과 Windows에서 열차와 등대를 나란히 비교하는 화면](docs/images/overview.webp)

2026-12-12에 촬영했습니다. 왼쪽은 Android 가상 기기에서 월별 보관함을 연 화면입니다. 오른쪽은 Windows의 사진 비교 화면을 같은 앱 코드로 시험 창에 띄운 모습입니다. [견본 사진 출처](../../docs/sample-photos.md)

## 현재 상태

현재 버전은 Android 0.8.0, Mac 0.7.0, Windows 0.4.0입니다. Android에서는 앨범 탭의 최근 삭제됨 아래, Mac과 Windows에서는 보관함 목록의 휴지통 아래에 버전이 표시됩니다. Android 14 가상 기기와 Mac 설치본에서 확인했습니다. Windows는 화면 코드만 확인했습니다.

사진이나 동영상을 크게 보고 있을 때 Mac은 `⌘+Enter`, Windows는 `Ctrl+Enter`로 전체 화면을 켜고 끕니다. 두 앱 모두 `F11`도 쓸 수 있습니다. 사진은 아래쪽 확대 버튼 오른쪽, 동영상은 재생 막대 오른쪽의 화살표 버튼을 눌러도 됩니다. 전체 화면에서 좌우 방향키로 항목을 넘길 수 있습니다. `Esc`를 한 번 누르면 크게 보기로, 다시 누르면 목록으로 돌아갑니다. [Mac 검증](docs/mac-verification.md#2026-12-14-사진과-동영상-전체-화면)과 [Windows 확인 범위](docs/verification.md#2026-12-14-windows-전체-화면-조작)를 참고하세요.

Android에서 사진이 있는 폴더나 앨범을 열고 닫으면 표지가 제자리에서 기울며 사진 목록으로 이어집니다. 보관함으로 돌아오면 마지막에 고른 날짜 단위에 파란 표시가 바로 나타납니다. 연도나 월을 누르면 그 자리에서 날짜별 사진이 펼쳐집니다. [조작과 검증 범위](docs/verification.md#2026-12-12-android-071-폴더와-보관함-복귀)

Mac 0.4.0, Windows 0.2.0, Android 0.6.0부터 보관함은 최근에 수정한 파일부터 보여 줍니다. 정렬 메뉴에서 수정 시간, 생성 시간(Android에서는 기기에 추가된 시간), 이름순을 고르고 방향도 바꿀 수 있습니다. 이름순에서는 사진2가 사진10보다 먼저 옵니다. 선택한 기준과 기준별 방향은 기기마다 기억합니다.

Android 0.5.1에서는 앨범의 사진을 닫으면 보던 칸으로 돌아갑니다. 사용자는 12월 1일 실제 휴대폰 확인을 마쳤다고 알렸습니다. 기기, 설치 빌드와 항목별 결과는 기록되지 않았습니다. [앨범 복귀 검증](docs/verification.md#2026-11-30-android-051-앨범-사진에서-뒤로-가기), [휴대폰 확인 기록](docs/scope.md#할-일) Android 0.5.2는 기능 변경 없이 빌드 도구를 영어 앱과 같은 최신 안정판으로 옮긴 버전입니다([검증 기록](docs/verification.md#2026-12-08-android-052-빌드-도구-최신-안정판으로-옮긴-뒤-확인)).

0.4.1에서 사진 표지, 동영상 재생과 재시도, 앱 앨범의 사진 번호 복구, 보던 화면 복원 문제를 고쳤습니다. [QA 이슈](docs/qa-issues.md)에 최초 실패와 수정 후 결과가 있습니다.

2026-11-28에 0.1.0으로 보관함을 만들었습니다. 기기의 사진과 동영상을 연, 월, 일, 전체 단위로 묶어 보여 주고, 전체 허용, 부분 허용, 거절마다 다른 안내를 보입니다. 같은 날 0.2.0에서 사진 보기를 더했습니다. 칸을 누르면 열리고, 좌우로 넘기고, 두 번 눌러 확대하고, 아래로 끌어 닫고, 동영상을 재생합니다. 같은 날 0.3.0에서 화면을 오늘의레퍼런스 완성작 "낱장"대로 다시 만들었습니다([화면 재설계](docs/redesign.md)). SUIT 서체, 어두운 화면, 칸 자리에서 커지는 사진 보기가 들어갔습니다. 같은 날 0.4.0에서 아래 탭(보관함, 앨범, 검색), 사진 보기 아래 단추 줄(즐겨찾기, 정보, 휴지통), 여러 장 고르기, 앨범(기기 폴더, 즐겨찾기, 앱에서 만든 앨범, 최근 삭제됨), 검색(날짜, 앨범 이름, 파일 이름)을 더했습니다. 모두 Android 14 가상 기기에서 확인했습니다([보관함](docs/verification.md#2026-11-28-010-보관함-가상-기기-확인), [사진 보기](docs/verification.md#2026-11-28-020-사진-보기-가상-기기-확인), [0.3.0](docs/verification.md#2026-11-28-030-재설계-화면으로-바꿔-끼운-뒤-확인), [0.4.0](docs/verification.md#2026-11-28-040-단추-줄-고르기-앨범-검색-확인)).

사진 원본은 앱이 직접 바꾸지 않습니다. 즐겨찾기, 휴지통, 되돌리기, 영구 삭제는 MediaStore 요청으로 시스템에 넘기고, 시스템이 확인 창을 띄우거나 미디어 관리 권한이 있으면 바로 처리합니다. 휴지통으로 옮기기와 되돌리기는 확인 창 없이 끝났을 때만 5초 동안 실행 취소할 수 있습니다. 처음 휴지통 요청 때 한 번 미디어 관리 허용을 안내합니다.

개발 스택은 정했습니다(Android 14 이상, MediaStore, Media3 영상 재생, Kotlin과 Compose). 확인 창 없이 휴지통을 처리하는 미디어 관리 권한은 Android 14와 17 가상 기기 최소 실험을 통과했습니다. 사진 읽기가 전체 허용일 때만 확인 창이 생략됩니다.

## 문서

- [범위](docs/scope.md): 목표, 첫 버전에 넣는 기능과 뺀 기능, 할 일
- [기술 조사](docs/research.md): 개발 스택 결정과 착수 전 최소 실험, 사진과 영상 읽기 권한(부분 허용 포함), Google Play 사진 권한 정책, MediaStore 휴지통 요청, 썸네일 성능, 참고할 오픈소스 갤러리
- [검증 기록](docs/verification.md): 미디어 관리 권한 가상 기기 실험(Android 14, 17), 빌드 구성 확인, 0.1.0 보관함부터 0.5.1의 앨범 목록 위치 복원, 0.5.2의 빌드 도구 전환과 전후 수치까지
- [Mac 버전 기술 조사](docs/mac-research.md): 사진 출처(사진 앱 보관함, 폴더, 휴대폰), 스택, 서명과 권한 보존, 구현 전 최소 실험
- [Mac 검증 기록](docs/mac-verification.md): 폴더 권한과 원본 보존, Finder에서 열기, 두 장 비교, 편집기 연결과 시작 시간 측정
- [Mac 버전 화면](docs/mac-ui.md): 완성작 "갤러리 앱(PC)"에서 옮길 부분과 사용자 결정
- [화면 재설계](docs/redesign.md): 바뀐 것, 행동 목록과 전후 결과, 바꿔 끼운 과정

데스크톱(Mac) 0.1.0은 2026-11-29에 Tauri 2로 시작했습니다. 오늘의레퍼런스 완성작 담음(갤러리 앱 PC)의 화면을 그대로 쓰고, 사용자가 고른 폴더의 실제 사진과 동영상을 보여 줍니다. 처음 만든 SwiftUI 뼈대(`mac/`)는 화면이 담음, Windows 앱과 달라 같은 날 휴지통으로 옮겼습니다([Mac 버전 기술 조사](docs/mac-research.md#사용자-결정-2026-11-29)).

Windows 앱(Tauri 2, 앱 식별자 `local.gallery.desktop`)은 `windows` 폴더에 있습니다. 2026-11-23부터 `~/dev/comfyui/gallery`에서 만들던 것을 2026-11-29에 이 저장소로 옮겼습니다. 실행, 동작과 저장 위치는 [Windows 앱 README](windows/README.md)에 있습니다. Mac 데스크톱(`desktop`)과 화면 출처는 같지만 코드는 아직 따로입니다.

## 개발 환경

[영어 앱](../english/README.md)과 같습니다. JDK 17과 이 폴더의 `gradlew`를 씁니다. 필요한 SDK Platform과 Build-Tools는 `android/build.gradle.kts`의 `compileSdk`와 `buildToolsVersion`, Gradle 버전은 `gradle/wrapper/gradle-wrapper.properties`, AGP, Kotlin, KSP 버전은 이 폴더 `build.gradle.kts`의 플러그인 선언이 정합니다. AGP 9는 Kotlin을 내장해 `org.jetbrains.kotlin.android` 플러그인을 쓰지 않고, Compose 플러그인의 Kotlin 버전으로 Kotlin Gradle 플러그인 버전이 맞춰집니다. 이 폴더(`apps/gallery`)가 Gradle 빌드의 기준 폴더이고, SDK 위치는 `ANDROID_HOME` 또는 Git에서 제외한 `apps/gallery/local.properties`의 `sdk.dir`로 지정합니다.

- `android/build.gradle.kts`에서 `buildToolsVersion`을 지우지 않습니다. 정하지 않으면 Android Gradle 플러그인이 SDK에 다른 Build-Tools를 자동으로 설치합니다.

## Android

최소 Android 버전은 14(API 34), 대상 SDK는 36, 컴파일 SDK는 37.1입니다(Compose 1.13 요구). Gradle 모듈은 `:android`입니다.

### 자동 검사

`apps/gallery` 폴더에서 실행합니다.

```bash
./gradlew --no-daemon :android:lintDebug :android:testDebugUnitTest :android:assembleDebug :android:assembleRelease
```

- 코드 검사: Android Lint 경고를 오류로 처리합니다. 새 버전 알림과 대상 SDK 알림은 장면과 같이 정보로 표시합니다.
- 테스트: 날짜 묶기(기기 시간대 기준), 연과 월 카드의 대표 사진, 일 단위의 큰 칸 고르기, 카드에서 내려갈 단위와 줄, 날짜와 개수와 재생 길이 표기, 사진 보기에서 넘기는 순서와 목록이 바뀐 뒤 보여 줄 항목, 기기 폴더 묶기, 번호가 바뀐 앨범 사진 다시 찾기, 요청 한 번의 최대 개수(2000개와 2001개), 검색 날짜 읽기와 맞는 순서, 파일 크기와 형식과 노출 표기를 검사합니다. Android 없이 도는 JVM 검사이며 MediaStore, Room, 썸네일, 확대와 재생은 검사하지 않습니다.
- 앱 빌드: 디버그 APK(`android/build/outputs/apk/debug/stillfold-debug.apk`)와 서명하지 않은 릴리스 APK(`android/build/outputs/apk/release/stillfold-release-unsigned.apk`)를 만듭니다.

라이브러리는 Compose, Activity, Core, Lifecycle과 사진 보기의 Telephoto(`zoomable`, `sub-sampling-image`), Media3(`media3-exoplayer`)를 넣었습니다. 이미지 로더는 쓰지 않습니다. 격자 썸네일은 시스템 썸네일(`ContentResolver.loadThumbnail`)을 받아 메모리에만 캐시하고(2026-11-28 사용자 결정 "직접 로더"), 사진 보기는 Telephoto가 content 주소에서 보이는 부분만 원본 화질로 나눠 읽습니다(2026-11-28 사용자 결정 "Telephoto만"). GIF, AVIF, SVG는 나눠 읽지 못하므로 화면 크기로 한 번 읽어 확대만 하고, 움직이는 GIF는 첫 장면만 보입니다. 앱에서 만든 앨범은 Room(`albums.db`, 2026-11-28 사용자 결정 "Room")에 두고, 구조는 `android/schemas`에 버전마다 남깁니다. 앨범에는 사진 번호와 함께 폴더, 파일 이름, 크기, 촬영 시각을 저장해, 미디어 정보가 다시 만들어져 번호가 바뀌면 이 값들이 일치하는 파일을 찾습니다. 0.4.1부터는 저장소와 색인 버전, 항목이 처음 등록된 세대도 함께 저장해 같은 항목의 이름 변경과 편집을 따라갑니다. 기존 앨범은 처음 확인한 파일부터 이 값을 채웁니다. 사진 정보의 촬영 기기와 노출은 ExifInterface로 읽기만 합니다(Telephoto가 이미 가져오는 라이브러리라 `android/build.gradle.kts`에 같은 버전으로 선언합니다). 위치는 읽지 않습니다.

사진 목록은 저장하지 않습니다. 화면이 다시 보일 때와 기기의 미디어가 바뀌었다는 알림이 올 때 MediaStore에서 새로 읽습니다. 앱은 `media_access` 설정에 사진 읽기 권한을 물었는지(`asked`)와 미디어 관리 권한을 안내했는지(`manage_media_asked`)를 따로 저장합니다.

### 서체

SUIT 가변 서체(`res/font/suit.ttf`, npm `@sun-typeface/suit` 2.0.5, SIL Open Font License 1.1)를 앱에 넣어 씁니다.

### 버전

장면과 같은 [시맨틱 버전 규칙](../video/README.md#버전)을 씁니다. 버전은 `android/build.gradle.kts`의 `appVersion` 한 곳에서만 바꿉니다. 빌드 구성만 있는 0.0.1부터 시작했고, 보관함을 넣은 0.1.0이 첫 기능 버전, 사진 보기를 넣은 0.2.0, 화면을 다시 만든 0.3.0, 단추 줄과 고르기, 앨범, 검색을 넣은 0.4.0을 거쳐 0.4.1에서 재생과 복원을 고쳤고, 0.5.0에서 Stillfold 이름과 아이콘을 적용했습니다. 0.5.1은 앨범에서 사진을 닫을 때 목록 위치를 복원합니다. 0.5.2는 빌드 도구만 옮겼습니다. 0.5.3은 검색어와 새 앨범 이름을 상태 기반 입력칸으로 옮겼습니다.

## 데스크톱(Mac)

Finder에서 MP4, MOV, M4V, WebM 파일을 열 때 Stillfold를 선택할 수 있습니다. 기본 앱으로 쓰려면 파일을 선택하고 Command+I를 누른 뒤 **다음으로 열기**에서 Stillfold를 고르고 **모두 변경**을 누릅니다. 형식별로 한 번씩 지정합니다.

- Finder에서 동영상 하나를 열면 그 파일만 음소거 상태로 재생합니다. 사진 한 장을 열면 그 사진부터 같은 폴더의 사진과 GIF를 넘겨 봅니다. 사진과 동영상을 여러 개 골라 열면 선택한 파일만 보입니다. Finder에서 연 파일은 보관함에 추가하지 않습니다.
- 격자에서 한 번 누르면 크게 봅니다. 사진 두 장의 선택 원을 누른 뒤 **비교**를 고르면 나란히 보거나 슬라이더로 겹쳐 볼 수 있습니다. PNG, JPEG, WebP 사진에서 크게 보기의 연필이나 오른쪽 클릭 메뉴의 **Screen Note로 편집**을 누르면 편집 도구가 바로 열립니다. GIF는 재생 화면으로 열립니다.
- 트랙패드로 두 손가락을 벌리거나 오므리면 크게 보기와 비교 화면의 배율을 조금씩 바꿀 수 있습니다. 확대된 사진과 사진 목록, 필름 띠는 스크롤 입력 거리의 절반만큼 스크롤합니다.
- 폴더를 여러 개 골라 추가하거나 창에 끌어 놓습니다. 파일을 놓으면 그 파일이 든 폴더를 등록합니다. 하위 폴더 탐색, 숨기기, 보관함에서 빼기를 지원하고 등록한 폴더의 변경을 자동으로 반영합니다. 최근 추가에는 지난 7일 안에 만들어진 파일이 나옵니다.
- 오른쪽 클릭으로 Finder에서 보기, 경로 복사, 다른 폴더로 옮기기를 쓸 수 있습니다. 격자는 보이는 곳과 그 주변의 칸만 그립니다.
- 이미지 형식은 JPEG, PNG, GIF, HEIC, HEIF, WebP, TIFF, BMP, AVIF입니다. 동영상은 MP4, M4V, MOV, WebM을 목록에 넣고 이 Mac의 재생기가 해석하는 코덱으로 재생합니다.

`desktop` 폴더가 Tauri 앱입니다. Node와 pnpm은 `package.json`의 `packageManager`(corepack), Rust는 `src-tauri/rust-toolchain.toml`을 따릅니다. 폴더 북마크와 휴지통은 macOS 기능을 쓰고, Windows 쪽은 아직 연결하지 않았습니다.

```bash
cd desktop && corepack pnpm install && corepack pnpm typecheck
```

```bash
cd desktop/src-tauri && cargo test
```

```bash
cd desktop && bash scripts/build-mac.sh
```

- 빌드 스크립트는 키체인의 Apple Development 인증서로 서명합니다. 임시 서명은 업데이트마다 폴더 접근 권한을 다시 묻습니다. 결과물은 Spotlight 검색 밖인 `desktop/src-tauri/target.noindex`에 둡니다.
- 이 Mac의 `/Applications/Stillfold.app`은 저장소 루트에서 `node scripts/build-sync.mjs gallery-mac --apply`로 맞춥니다. 위 의존성 설치, Rust 테스트와 빌드를 실행하고 기존 앱을 백업한 뒤 바꿉니다([빌드와 설치본 맞추기](../../docs/development.md#빌드와-설치본-맞추기)).
- 앱이 저장하는 보관함 정보는 고른 폴더의 북마크와 숨김 여부, 항목마다의 즐겨찾기, 태그, 별점, 메모, 색과 앱 안 휴지통 목록이며 `~/Library/Application Support/dev.forme.gallery/library.json` 한 파일에 둡니다. 원본 파일에는 이름 바꾸기, 옮기기, 휴지통으로 보내기를 고를 때만 손대고, 같은 이름이 있으면 덮어쓰지 않습니다.
- Mac 0.5.1은 사진 크기와 촬영 정보를 보관함과 같은 폴더의 `image-info-v1.json`에 저장합니다. 앱의 웹 화면 저장소에는 사진과 동영상의 작은 사본을 합쳐 최대 1,024장, 사진의 대표 색과 동영상 크기 및 길이를 저장합니다. 폴더를 다시 읽을 때 파일이 바뀌거나 목록에서 사라지면 이전 정보를 쓰지 않습니다. 이 정보는 원본에서 다시 만들 수 있습니다. [성능 비교](docs/mac-verification.md#2026-12-14-사진과-동영상-탭의-성능)
- 파일을 끌어 놓으면 원래 폴더를 등록합니다. 원본을 복사하는 가져오기와 Android의 연, 월, 일 단위 전환은 아직 넣지 않았습니다.

## UI 결정

화면의 결정입니다. 다음 화면 작업은 이 절을 먼저 읽습니다. 이 저장소에서는 파일만 두고 커밋은 사용자가 합니다(2026-11-28 음악 앱에서 정한 저장소 결정 "apps/music에 둠"을 따름).

### 정체성

오늘의레퍼런스 완성작 낱장의 값입니다. 토큰은 `ui/NatjangTheme.kt` 한 곳에 있습니다.

- 서체: SUIT 하나. 굵기만 나눕니다. 화면 제목 30sp 700 자간 -0.025em, 사진 위 날짜 26sp 700, 연 카드 40sp. 장수, 재생 길이는 고정폭 숫자. 영문 대문자 머리말은 쓰지 않습니다.
- 바탕과 강조색: 무채색 바탕 `#f5f5f4`, 면 `#ffffff`와 `#e8e8e6`, 강조색 코발트 `#2f5bd8` 하나. 어두운 화면은 바탕 `#0e0e0f`, 강조색 `#7f9dff`. 사진 보기는 테마와 관계없이 검은 바탕.
- 모서리: 6dp(카드, 단추, 안내 띠). 사진 칸은 모서리 없이 2dp 간격. 단위 전환의 고른 칸 표시만 4dp.
- 모션: 칸에서 사진이 커지고 칸으로 돌아가는 튕김 없는 스프링(약 260ms). 그 밖의 전환은 곡선(0.25, 1, 0.5, 1)으로 180~200ms. 흐림 등장은 쓰지 않습니다.
- 근거: 사진이 화면의 색을 정하므로 바탕은 무채색으로 물러서고 색은 강조색 하나에만 둡니다(완성작 topic.json).

### 보호 목록

- 권한 처리(`MainActivity`, `MediaAccess`), 목록 읽기와 갱신(`GalleryViewModel`, `library`), 사진 보기의 몸짓과 재생(`ui/Viewer.kt`, `PhotoPage.kt`, `VideoPage.kt`). 재설계는 보기만 바꾸고, 사진 비율을 위한 읽기 값(가로, 세로, 회전)만 더했습니다.
- 넘기는 순서는 화면의 칸 순서, 확대한 채 끌면 닫지 않음, 사진 보기를 떠나면 재생을 멈춤.
- 사진 원본을 바꾸는 일은 MediaStore 요청으로만 한다(`ui/MediaChanges.kt`). 실행 취소는 확인 창 없이 끝난 휴지통과 되돌리기에만 둔다. 앱 앨범 저장 구조(`albums.db`)를 바꾸면 버전을 올리고 기존 앨범을 옮기는 변환과 검사를 함께 더한다.
- [행동 목록](docs/redesign.md#행동-목록과-전후-결과)의 25줄.

### 사용자 결정

- 2026-11-28 "바꿔 끼우기": 재설계 화면을 기본 화면으로 바꾸고 옛 화면과 빌드 옵션을 없앴습니다(0.3.0).
- 2026-11-28 "낱장 제대로 옮기기 (권장)": 재설계 정체성은 낱장을 유지합니다. "어두운 무대"(보관함까지 검은 바탕), "편집 앨범"(흰 바탕, 사진 밖 큰 날짜, 초록 강조) 안은 고르지 않았습니다.
- 2026-11-28 "있는 기능만 (권장)": 앨범, 검색 탭, 선택 단추, 사진 보기 아래 단추 줄은 기능을 만들 때 새 화면에 바로 넣습니다.
- 2026-11-28 첫 버전에서 뺀 기능(장소 이름, 주제 검색, 추억)은 화면에도 두지 않습니다. 검색 첫 화면의 장소와 주제 줄은 앨범 표지 줄과 최근 달 단추로 바꿨습니다(AI 해석).
- 2026-11-28 "Room (권장)": 앱 앨범 저장. "복구와 영구 삭제 (권장)": 앨범 탭 아래 최근 삭제됨.
- 낱장 완성작의 결정(남보라 대신 코발트, 제목 굵기 700, 명조와 종이색 바탕을 쓰지 않음)을 따릅니다.
