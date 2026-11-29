# Stillfold

<img src="artwork/stillfold-logo.png" alt="Stillfold" width="220">

Stillfold는 Android와 Mac에서 사진과 동영상을 보는 개인 갤러리입니다. 이름에는 사진 한 장(still)과 접힌 인화지(fold)를 담았습니다. 두 플랫폼의 앱 식별자는 `dev.forme.gallery`입니다. [로고와 아이콘](docs/brand.md)

공통 개발 절차는 [개발 절차](../../docs/development.md), 조작과 증거 수집 방법은 [QA 절차](../../docs/qa.md)를 따릅니다.

## 현재 상태

Android 0.4.1에서 사진 표지, 동영상 재생과 재시도, 앱 앨범의 사진 번호 복구, 보던 화면 복원 문제를 고쳤습니다. [QA 이슈](docs/qa-issues.md)에 최초 실패와 수정 후 결과가 있습니다.

2026-11-28에 0.1.0으로 보관함을 만들었습니다. 기기의 사진과 동영상을 연, 월, 일, 전체 단위로 묶어 보여 주고, 전체 허용, 부분 허용, 거절마다 다른 안내를 보입니다. 같은 날 0.2.0에서 사진 보기를 더했습니다. 칸을 누르면 열리고, 좌우로 넘기고, 두 번 눌러 확대하고, 아래로 끌어 닫고, 동영상을 재생합니다. 같은 날 0.3.0에서 화면을 오늘의레퍼런스 완성작 "낱장"대로 다시 만들었습니다([화면 재설계](docs/redesign.md)). SUIT 서체, 어두운 화면, 칸 자리에서 커지는 사진 보기가 들어갔습니다. 같은 날 0.4.0에서 아래 탭(보관함, 앨범, 검색), 사진 보기 아래 단추 줄(즐겨찾기, 정보, 휴지통), 여러 장 고르기, 앨범(기기 폴더, 즐겨찾기, 앱에서 만든 앨범, 최근 삭제됨), 검색(날짜, 앨범 이름, 파일 이름)을 더했습니다. 모두 Android 14 가상 기기에서 확인했습니다([보관함](docs/verification.md#2026-11-28-010-보관함-가상-기기-확인), [사진 보기](docs/verification.md#2026-11-28-020-사진-보기-가상-기기-확인), [0.3.0](docs/verification.md#2026-11-28-030-재설계-화면으로-바꿔-끼운-뒤-확인), [0.4.0](docs/verification.md#2026-11-28-040-단추-줄-고르기-앨범-검색-확인)).

사진 원본은 앱이 직접 바꾸지 않습니다. 즐겨찾기, 휴지통, 되돌리기, 영구 삭제는 MediaStore 요청으로 시스템에 넘기고, 시스템이 확인 창을 띄우거나 미디어 관리 권한이 있으면 바로 처리합니다. 휴지통으로 옮기기와 되돌리기는 확인 창 없이 끝났을 때만 5초 동안 실행 취소할 수 있습니다. 처음 휴지통 요청 때 한 번 미디어 관리 허용을 안내합니다.

개발 스택은 정했습니다(Android 14 이상, MediaStore, Media3 영상 재생, Kotlin과 Compose). 확인 창 없이 휴지통을 처리하는 미디어 관리 권한은 Android 14와 17 가상 기기 최소 실험을 통과했습니다. 사진 읽기가 전체 허용일 때만 확인 창이 생략됩니다. 실제 휴대폰은 미검증입니다.

## 문서

- [범위](docs/scope.md): 목표, 첫 버전에 넣는 기능과 뺀 기능, 할 일
- [기술 조사](docs/research.md): 개발 스택 결정과 착수 전 최소 실험, 사진과 영상 읽기 권한(부분 허용 포함), Google Play 사진 권한 정책, MediaStore 휴지통 요청, 썸네일 성능, 참고할 오픈소스 갤러리
- [검증 기록](docs/verification.md): 미디어 관리 권한 가상 기기 실험(Android 14, 17), 빌드 구성 확인, 0.1.0 보관함, 0.2.0 사진 보기, 0.3.0 재설계, 0.4.0 단추 줄과 고르기, 앨범, 검색 확인
- [Mac 버전 기술 조사](docs/mac-research.md): 사진 출처(사진 앱 보관함, 폴더, 휴대폰), 스택, 서명과 권한 보존, 구현 전 최소 실험
- [Mac 검증 기록](docs/mac-verification.md): 착수 전 최소 실험(빌드와 서명, 업데이트 뒤 권한, 원본 비수정, 폴더 북마크, 앱 안 휴지통)
- [Mac 버전 화면](docs/mac-ui.md): 완성작 "갤러리 앱(PC)"에서 옮길 부분과 사용자 결정
- [화면 재설계](docs/redesign.md): 바뀐 것, 행동 목록과 전후 결과, 바꿔 끼운 과정

데스크톱(Mac) 0.1.0은 2026-11-29에 Tauri 2로 시작했습니다. 오늘의레퍼런스 완성작 담음(갤러리 앱 PC)의 화면을 그대로 쓰고, 사용자가 고른 폴더의 실제 사진과 동영상을 보여 줍니다. 처음 만든 SwiftUI 뼈대(`mac/`)는 화면이 담음, Windows 앱과 달라 같은 날 휴지통으로 옮겼습니다([Mac 버전 기술 조사](docs/mac-research.md#사용자-결정-2026-11-29)).

Windows 앱(0.1.0, Tauri 2, 앱 식별자 `local.gallery.desktop`)은 `windows` 폴더에 있습니다. 2026-11-23부터 `~/dev/comfyui/gallery`에서 만들던 것을 2026-11-29에 이 저장소로 옮겼습니다. 실행, 동작과 저장 위치는 [Windows 앱 README](windows/README.md)에 있습니다. Mac 데스크톱(`desktop`)과 화면 출처는 같지만 코드는 아직 따로입니다.

## 개발 환경

[장면](../video/README.md#개발-환경)과 같습니다. JDK 17, Android SDK Platform 36, Build-Tools 36.0.0, 이 폴더의 `gradlew`(Gradle 8.14.3)를 씁니다. 이 폴더(`apps/gallery`)가 Gradle 빌드의 기준 폴더이고, SDK 위치는 `ANDROID_HOME` 또는 Git에서 제외한 `apps/gallery/local.properties`의 `sdk.dir`로 지정합니다.

- `android/build.gradle.kts`에서 `buildToolsVersion`을 지우지 않습니다. 정하지 않으면 Android Gradle 플러그인이 SDK에 다른 Build-Tools를 자동으로 설치합니다.

## Android

최소 Android 버전은 14(API 34)이고 빌드와 대상 SDK는 36입니다. Gradle 모듈은 `:android`입니다.

### 자동 검사

`apps/gallery` 폴더에서 실행합니다.

```bash
./gradlew --no-daemon :android:lintDebug :android:testDebugUnitTest :android:assembleDebug :android:assembleRelease
```

- 코드 검사: Android Lint 경고를 오류로 처리합니다. 새 버전 알림과 대상 SDK 알림은 장면과 같이 정보로 표시합니다.
- 테스트: 날짜 묶기(기기 시간대 기준), 연과 월 카드의 대표 사진, 일 단위의 큰 칸 고르기, 카드에서 내려갈 단위와 줄, 날짜와 개수와 재생 길이 표기, 사진 보기에서 넘기는 순서와 목록이 바뀐 뒤 보여 줄 항목, 기기 폴더 묶기, 번호가 바뀐 앨범 사진 다시 찾기, 요청 한 번의 최대 개수(2000개와 2001개), 검색 날짜 읽기와 맞는 순서, 파일 크기와 형식과 노출 표기를 검사합니다. Android 없이 도는 JVM 검사이며 MediaStore, Room, 썸네일, 확대와 재생은 검사하지 않습니다.
- 앱 빌드: 디버그 APK(`android/build/outputs/apk/debug/stillfold-debug.apk`)와 서명하지 않은 릴리스 APK(`android/build/outputs/apk/release/stillfold-release-unsigned.apk`)를 만듭니다.

라이브러리는 Compose, Activity, Core, Lifecycle과 사진 보기의 Telephoto(`zoomable`, `sub-sampling-image`), Media3(`media3-exoplayer`)를 넣었습니다. 이미지 로더는 쓰지 않습니다. 격자 썸네일은 시스템 썸네일(`ContentResolver.loadThumbnail`)을 받아 메모리에만 캐시하고(2026-11-28 사용자 결정 "직접 로더"), 사진 보기는 Telephoto가 content 주소에서 보이는 부분만 원본 화질로 나눠 읽습니다(2026-11-28 사용자 결정 "Telephoto만"). GIF, AVIF, SVG는 나눠 읽지 못하므로 화면 크기로 한 번 읽어 확대만 하고, 움직이는 GIF는 첫 장면만 보입니다. 앱에서 만든 앨범은 Room 2.8.4(`albums.db`, 2026-11-28 사용자 결정 "Room")에 두고, 구조는 `android/schemas`에 버전마다 남깁니다. 앨범에는 사진 번호와 함께 폴더, 파일 이름, 크기, 촬영 시각을 저장해, 미디어 정보가 다시 만들어져 번호가 바뀌면 이 값들이 일치하는 파일을 찾습니다. 0.4.1부터는 저장소와 색인 버전, 항목이 처음 등록된 세대도 함께 저장해 같은 항목의 이름 변경과 편집을 따라갑니다. 기존 앨범은 처음 확인한 파일부터 이 값을 채웁니다. 사진 정보의 촬영 기기와 노출은 ExifInterface 1.4.1로 읽기만 합니다(Telephoto가 이미 가져오는 버전). 위치는 읽지 않습니다.

사진 목록은 저장하지 않습니다. 화면이 다시 보일 때와 기기의 미디어가 바뀌었다는 알림이 올 때 MediaStore에서 새로 읽습니다. 앱이 저장하는 값은 권한을 한 번 물었는지(`media_access` 설정 파일의 `asked`) 하나뿐입니다.

### 서체

SUIT 가변 서체(`res/font/suit.ttf`, npm `@sun-typeface/suit` 2.0.5, SIL Open Font License 1.1)를 앱에 넣어 씁니다.

### 버전

장면과 같은 [시맨틱 버전 규칙](../video/README.md#버전)을 씁니다. 버전은 `android/build.gradle.kts`의 `appVersion` 한 곳에서만 바꿉니다. 빌드 구성만 있는 0.0.1부터 시작했고, 보관함을 넣은 0.1.0이 첫 기능 버전, 사진 보기를 넣은 0.2.0, 화면을 다시 만든 0.3.0, 단추 줄과 고르기, 앨범, 검색을 넣은 0.4.0을 거쳐 0.4.1에서 재생과 복원을 고쳤고, 0.5.0에서 Stillfold 이름과 아이콘을 적용했습니다.

## 데스크톱(Mac)

`desktop` 폴더가 Tauri 앱입니다. Node와 pnpm은 `package.json`의 `packageManager`(pnpm 12.21.0, corepack), Rust는 `src-tauri/rust-toolchain.toml`(1.100.0)을 따릅니다. 폴더 북마크와 휴지통은 macOS 기능을 쓰고, Windows 쪽은 아직 연결하지 않았습니다.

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
- 앱이 저장하는 것은 고른 폴더의 북마크, 항목마다의 즐겨찾기, 태그, 별점, 메모, 색과 앱 안 휴지통 목록뿐이며 `~/Library/Application Support/dev.forme.gallery/library.json` 한 파일에 둡니다. 원본 파일에는 이름 바꾸기, 옮기기, 휴지통으로 보내기를 고를 때만 손대고, 같은 이름이 있으면 덮어쓰지 않습니다.
- 가져오기(끌어 놓기)와 Android의 연, 월, 일 단위 전환은 아직 넣지 않았습니다.

## UI 결정

화면의 결정입니다. 다음 화면 작업은 이 절을 먼저 읽습니다. 이 저장소에서는 파일만 두고 커밋은 사용자가 합니다(2026-11-28 음악 앱에서 정한 저장소 결정 "apps/music에 둠"을 따름).

### 정체성

오늘의레퍼런스 완성작 [낱장](../today-ref/works/2026-11-28-gallery-app/README.md)의 값입니다. 토큰은 `ui/NatjangTheme.kt` 한 곳에 있습니다.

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
