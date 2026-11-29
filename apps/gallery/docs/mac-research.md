# Mac 버전 기술 조사 (2026-11-29)

[할 일](scope.md)의 "맥 버전 갤러리 앱 만들기"를 시작하기 전 조사입니다. 화면 디자인은 사용자 요청("uiux -> /today-ref-use 갤러리 앱 (pc)")대로 오늘의레퍼런스에서 따로 정하므로, 이 문서는 사진 출처, 권한, 스택, 첫 버전 기능, 배포만 다룹니다.

웹 자료는 2026-11-29에 확인했습니다. "SDK 헤더"는 이 Mac의 `/Library/Developer/CommandLineTools/SDKs/MacOSX27.2.sdk` 파일을 직접 읽은 결과입니다. 확인하지 못한 내용은 **미확인**으로 표시했습니다.

## 사용자 결정 (2026-11-29)

| 질문 | 답 | 이 문서에 주는 점 |
|---|---|---|
| 첫 버전의 사진 출처 | "폴더 먼저 (Recommended)" | 첫 버전은 사용자가 고른 폴더. 사진 앱 보관함은 다음 단계 |
| 서명 | "Xcode와 Apple 계정 (Recommended)" | Xcode 26.2 실행 확인부터. Apple 계정 로그인은 사용자가 직접 |
| 쓰는 Mac | "이 mac (m2 air), 회사 mac (m4 pro)" | 회사 Mac의 버전은 사용자 답 "macOS 27". 두 Mac 모두 macOS 27이라 최소 macOS는 27. 회사 Mac에 직접 빌드한 앱을 설치할 수 있는지(관리 정책)는 **미확인** |
| 개발 스택(다시 정함) | 첫 SwiftUI 빌드를 본 뒤 "윈도우 앱이랑 uiux가 너무 다른데 (today-ref랑도)", Windows 앱은 "담음과 같음", "개발 스텍부터 다시 정해야하지않을까", "Tauri로 다시 정함" | Tauri 2와 완성작 담음의 React 코드. 아래 "스택" 표의 SwiftUI 권장은 이 결정으로 바뀜 |
| 사진 앱 보관함에 쓰기 | "보기만 (Recommended)" | 사진 앱 보관함을 붙일 때도 보관함을 바꾸지 않음. 즐겨찾기는 앱 안에만 저장하고 삭제는 두지 않음 |

## 이 Mac의 환경

- macOS 27.2.1(26B131), Apple 실리콘, Swift 6.4.2.
- `/Applications/Xcode.app`은 26.2이고 `actool`(아이콘 묶음), `xcodebuild`, `xctrace`(성능 측정)가 들어 있습니다. 개발 도구 경로(`xcode-select -p`)는 Command Line Tools를 가리킵니다. Xcode 26.2가 macOS 27.2에서 실행되는지는 실행해 보지 않아 **미확인**입니다. [Apple 지원 표](https://developer.apple.com/support/xcode/)에서 Xcode 27.2는 macOS 26.6 이상에서 돌아갑니다.
- Xcode 26.2 실행 확인(2026-11-29, `DEVELOPER_DIR`만 바꿔 실행하고 개발 도구 경로는 바꾸지 않음): `xcodebuild -version`은 "Xcode 26.2, Build version 17C52"로 실행됐습니다. `-showsdks`는 Xcode 라이선스에 동의하지 않았다며 멈췄고, `-checkFirstLaunchStatus`는 종료 코드 69로 첫 실행 준비가 남았습니다. 라이선스 동의(`sudo xcodebuild -license`)와 첫 실행 준비(`sudo xcodebuild -runFirstLaunch`)는 관리자 암호와 약관 동의가 필요해 사용자가 합니다. Xcode 26.2에 든 macOS SDK는 26.2라 최소 macOS 27로 빌드할 수 있는지는 **미확인**입니다. 막히면 Command Line Tools의 macOS 27.2 SDK로 빌드하고 Xcode는 Apple 계정과 서명 인증서를 만드는 데만 쓰거나, Xcode 27.2를 설치합니다(설치는 사용자 승인).
- 같은 날 사용자가 App Store에서 Xcode를 27.2(27B52)로 업데이트했습니다. 개발 도구 경로는 그대로 Command Line Tools입니다(처음에는 `DEVELOPER_DIR`을 지정한 명령 안에서 읽어 Xcode로 바뀌었다고 잘못 적었고, `sudo xcodebuild -license`가 Command Line Tools 경로 때문에 실패해 바로잡았습니다). 그 뒤 사용자가 `DEVELOPER_DIR`을 지정한 `sudo xcodebuild -license`와 `-runFirstLaunch`를 실행해, 라이선스 동의 기록이 27.2로 바뀌고 첫 실행 준비 점검이 종료 코드 0이 됐습니다. `xcodebuild -showsdks`에 macOS 27.2 SDK가 보입니다. 같은 날 사용자가 Xcode에 Apple 계정으로 로그인했습니다(Xcode 설정에 계정 목록 키가 생김). 계정에는 무료 개인 팀(Personal Team)과 회사 팀이 함께 있습니다. 사용자가 개인 팀으로 Apple Development 인증서를 만들었고(만료 2027-11-29), 발급자는 Apple 개발자 중간 인증서 G3입니다. 그런데 키체인에는 2023-02-07에 만료된 옛 중간 인증서만 있고 G3가 없어, `security find-identity -v -p codesigning`이 유효한 서명 인증서를 0개로 보입니다(`security verify-cert`는 네트워크로 중간 인증서를 받아 통과). 사용자 승인으로 [Apple 인증 기관 페이지](https://www.apple.com/certificateauthority/)의 `AppleWWDRCAG3.cer`(1,109바이트, SHA-256 `DC:F2:18:78:C7:7F:41:98:E4:B4:61:4F:03:D6:96:D8:9C:66:C6:60:08:D4:24:4E:1B:99:16:1A:AC:91:60:1F`, 만료 2030-02-20)를 내려받았습니다. 넣기 전에 OpenSSL로 이 파일이 시스템 루트의 Apple Root CA로 서명됐고, 개발 인증서가 이 파일로 서명됐음을 확인했습니다(개발 인증서의 Apple 전용 확장 항목은 `-ignore_critical`로 넘김, G3를 빼면 실패). 로그인 키체인에 넣은 뒤 `security find-identity -v -p codesigning`이 유효한 Apple Development 인증서 1개를 보입니다. 시스템 키체인의 만료된 옛 중간 인증서는 그대로 두었습니다. 최소 macOS 27 대상 SwiftUI 앱 컴파일(최소 실험 11)은 아직 하지 않았습니다.
- Command Line Tools의 SDK(macOS 27.2)에 Photos, PhotosUI, ImageCaptureCore, AVKit, QuickLookThumbnailing, SwiftUI가 있습니다.
- 코드 서명 인증서는 없습니다(`security find-identity -v -p codesigning` 0개).
- 사진 앱 보관함(`~/Pictures/Photos Library.photoslibrary`)이 있습니다. 사진 수와 iCloud 사진 사용 여부는 사진 권한 없이 알 수 없어 확인하지 않았습니다.

## 사진 출처

| 출처 | 읽는 방법 | 권한 | 걸리는 점 |
|---|---|---|---|
| 사진 앱 보관함 | PhotoKit(`PHAsset`, `PHCachingImageManager`) | 사진 권한. `NSPhotoLibraryUsageDescription`이 필요하고, 강화된 런타임이나 샌드박스를 켜면 [사진 권한 항목](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.personal-information.photos-library.md)도 넣습니다 | 즐겨찾기와 삭제가 iCloud로 다른 기기에 퍼집니다. 앱 안에서 최근 삭제됨을 조회하거나 되돌리는 공개 API가 없습니다([포럼 840122](https://developer.apple.com/forums/thread/840122)). 원본이 iCloud에만 있으면 내려받기와 오프라인 실패를 처리해야 합니다 |
| 사용자가 고른 폴더 | 열기 창(`NSOpenPanel`)과 폴더 북마크, ImageIO와 `QLThumbnailGenerator` | 고른 폴더만. 바탕화면, 문서, 다운로드, 외장 디스크는 운영체제가 따로 묻습니다([Eclectic Light 2026-04-15](https://eclecticlight.co/2026/04/15/privacy-which-folders-are-protected-in-tahoe/)) | 촬영 날짜를 파일마다 읽어야 해 사진이 많으면 목록 캐시가 필요할 수 있습니다. 폴더 이름 변경이나 OS 업데이트 뒤 북마크를 못 푸는 보고가 있어 다시 고르기 안내가 필요합니다([포럼 778846](https://developer.apple.com/forums/thread/778846), [779247](https://developer.apple.com/forums/thread/779247)) |
| 휴대폰 직접 연결 | ImageCaptureCore | SDK 헤더에서 권한 요청 API가 macOS에서 사용할 수 없음으로 표기 | 테스트 휴대폰은 Android(갤럭시 S25, A16)라 iCloud 사진 경로가 없습니다. Android의 USB 사진 전송은 제3자 안내만 있고 실패 보고도 섞여 있습니다 |

PhotoKit의 제한 접근(사용자가 고른 사진만 허용)은 SDK 헤더에서 선택기가 `API_UNAVAILABLE_BEGIN(macos, tvos, watchos)` 안에 있고, 상태값 `PHAuthorizationStatusLimited`는 iOS 14만 표기돼 있습니다. [Apple 웹 문서](https://developer.apple.com/documentation/photos/phauthorizationstatus/limited.md)의 지원 목록과는 충돌하므로, macOS 권한 창이 허용과 거절 두 갈래뿐인지는 실험으로 확인합니다. 한 번 거절하면 다시 요청해도 창이 뜨지 않는다는 보고가 있습니다([포럼 749286](https://developer.apple.com/forums/thread/749286)).

**권장(AI 해석):** 첫 버전에서 휴대폰 직접 연결은 뺍니다. 휴대폰 사진은 Mac 폴더로 옮긴 뒤 폴더 출처로 봅니다. 사진 앱 보관함과 폴더 중 무엇을 먼저 할지는 사용자가 실제로 사진을 두는 곳으로 정합니다.

## 스택

| 선택지 | 맞는 점 | 걸리는 점 |
|---|---|---|
| SwiftUI와 AppKit(처음 권장, 2026-11-29 바꿈) | PhotoKit, AVKit, Live Photo 보기, ImageIO의 HEIC와 RAW를 그대로 씁니다. TermKeys처럼 외부 패키지 없이 `swiftc`로 빌드할 수 있습니다(`apps/termkeys/scripts/build.sh`) | 사진이 수천 장 이상이면 SwiftUI 격자(`LazyVGrid`)가 macOS에서 끊긴다는 보고가 있고 `NSCollectionView`가 낫다는 의견이 있습니다([포럼 815115](https://developer.apple.com/forums/thread/815115)). 일화 수준이라 실제 사진 수로 재서 고릅니다 |
| Tauri 2(2026-11-29 사용자 결정) | 완성작 담음(React 19, Tailwind 4, Pretendard)을 그대로 시작점으로 써서 화면이 담음, Windows 앱과 같습니다. Windows와 화면 코드를 나눌 수 있습니다(Screen Note가 두 운영체제용) | macOS용 사진 보관함 플러그인이 없어([tauri-plugin-medialibrary 0.16.0](https://docs.rs/crate/tauri-plugin-medialibrary/0.16.0)은 macOS 미지원) Swift 연결을 직접 만들어야 하고, 수만 장 썸네일을 웹뷰로 넘기는 경로도 새로 짜야 합니다 |
| Compose Multiplatform 데스크톱 | Android 앱의 Kotlin 일부를 재사용 | Android 코드는 MediaStore에 묶여 있고 사진 보관함 연결이 따로 필요합니다. 기각을 제안합니다 |

**2026-11-29 바뀐 결정:** SwiftUI 첫 뼈대(`mac/`, 검사 56개 통과, 같은 날 사용자 결정으로 휴지통으로 옮김)를 본 사용자가 화면이 담음, Windows 앱과 너무 다르다고 해 Tauri 2로 다시 정했습니다. 착수 전 실험의 서명, 업데이트 뒤 권한, 폴더 북마크, 앱 안 휴지통 결과는 운영체제 동작이라 그대로 씁니다. 새로 확인할 것: 수만 장 격자의 웹 화면 성능(담음에는 화면 밖 칸을 그리지 않는 처리가 없음), HEIC 썸네일을 Rust 쪽에서 만드는 방법, 웹 화면의 HEIC 표시와 갤럭시 동영상 재생.

Windows 갤러리는 무엇을 할지 아직 정하지 않았습니다. Windows에는 사진 앱 보관함에 해당하는 것이 없어 나눌 수 있는 부분은 폴더 출처와 화면 정도입니다.

## 첫 버전 기능 후보

| Android 첫 버전 | Mac에서 |
|---|---|
| 날짜 격자, 연, 월, 일, 전체 단위 | 그대로 |
| 사진 보기: 넘기기, 확대, 닫기, 동영상 | 방향키와 트랙패드 넘기기, 핀치와 두 번 클릭 확대, Esc로 닫기, AVKit 재생 |
| 사진 정보(위치 숨김) | ImageIO로 읽고 위치는 계속 숨김 |
| 길게 눌러 여러 장 고르기 | ⌘ 클릭과 ⇧ 클릭 |
| 즐겨찾기 | 사진 앱 보관함은 `isFavorite`(iCloud 공유). 폴더는 앱 안에 저장하고 파일에 쓰지 않음 |
| 앨범: 기기 폴더와 앱 앨범 | 폴더를 앨범으로, 앱 앨범은 식별자와 경로, 크기, 촬영 시각을 함께 저장 |
| 최근 삭제됨: 되돌리기와 영구 삭제 | 빼기를 제안합니다. "휴지통으로 보내기"만 두고 복구는 사진 앱이나 Finder에서 합니다 |
| 검색: 날짜, 앨범, 파일 이름 | 사진 앱 보관함의 파일 이름 검색은 사진마다 조회 비용이 있어 재봐야 합니다 |

Android처럼 장소 이름, 주제 검색, 추억은 뺍니다. Mac에서는 휴대폰 직접 연결, 편집, iCloud 공유 앨범, 삼성 모션 포토의 움직임도 빼기를 제안합니다.

## 최소 macOS

macOS 27로 정했습니다(2026-11-29). 쓰는 Mac 두 대(M2 Air, 회사 M4 Pro)가 모두 macOS 27이고, 모든 분기를 이 Mac에서 확인할 수 있습니다. 더 낮은 버전을 지원하려면 macOS 13이 하한이었습니다(앱이 꺼져 있던 동안의 보관함 변경 읽기가 macOS 13부터).

## 서명과 권한 보존

[Apple DTS 답변(포럼 795739)](https://developer.apple.com/forums/thread/795739)에 따르면 임시 서명(`codesign --sign -`) 앱은 새 빌드를 같은 앱으로 알아볼 식별 조건이 없어, 업데이트할 때마다 사진 같은 개인정보 권한을 다시 묻습니다. 이 저장소의 TermKeys도 업데이트마다 손쉬운 사용 권한을 지우고 다시 추가했습니다([TermKeys 검증 기록](../../termkeys/docs/verification.md)). 사진 앱 보관함을 쓰면 AGENTS.md의 "유지 가능한 파일 접근 권한 보존"과 맞지 않습니다.

| 서명 | 업데이트 뒤 사진 권한 | 필요한 것 |
|---|---|---|
| 임시 서명 | 다시 허용 | 없음 |
| 자체 서명 인증서 | [TN2206](https://developer.apple.com/library/tvos/technotes/tn2206/_index.html)으로는 유지될 것으로 보이나 지금 macOS에서는 **미확인** | 사용자가 키체인 접근에서 인증서를 직접 만듦 |
| Apple Development(Xcode와 Apple 계정) | 유지(DTS 권장). 무료 계정으로 macOS 앱을 서명할 수 있는지는 **미확인** | Xcode 실행 확인, Apple 계정 로그인 |
| Developer ID와 공증 | 유지 | 유료 개발자 프로그램. 개인용에는 과함 |

개인용이면 샌드박스는 쓰지 않는 쪽을 권합니다. 설치는 TermKeys처럼 한 경로에 한 벌만 두고, 빌드는 Spotlight 검색 밖(`.noindex`)에서 합니다([macOS 앱 설치본 관리](../../../docs/development.md#macos-앱-설치본-관리)).

## 앱 식별자

Android 앱은 `dev.forme.gallery`, TermKeys는 `dev.for-me.termkeys`입니다. 사진 권한이 식별자와 서명에 묶이므로 첫 설치 전에 정하고 바꾸지 않습니다. 제안(AI 해석): Android와 같은 `dev.forme.gallery`.

## 구현 전 최소 실험

[검증 기준](../../../AGENTS.md)에 따라 화면을 만들기 전에 작은 실험 앱으로 확인합니다. 권한 창의 허용은 사용자가 직접 누릅니다. 2026-11-29에 3(일부), 4, 8(외장 디스크 제외), 11과 앱 안 휴지통을 했습니다([Mac 검증 기록](mac-verification.md)).

1. 사진 권한 첫 요청의 선택지(제한 선택이 있는지)와 상태값, 사용 이유 문구가 없을 때의 동작.
2. 거절 뒤 재요청, 시스템 설정에서 켠 뒤 실행 중인 앱에 반영되는지.
3. 서명 방식별로 버전을 올려 같은 경로에 덮어 설치한 뒤 사진 권한이 남는지. 두 빌드의 식별 조건을 `codesign -dr -`로 비교하고 재시동 뒤에도 확인.
4. 폴더 출처에서 둘러보기 전후 원본 파일의 SHA-256, 수정 시각, 확장 속성이 같은지.
5. 사진 앱 보관함 변경 요청의 확인 창, 취소, 최근 삭제됨 이동, iCloud 반영. 실제 보관함이 바뀌므로 시험용 사진과 사용자 승인을 받은 뒤 합니다.
6. 원본이 iCloud에만 있을 때 내려받기를 끄고 켠 경우와 오프라인 오류.
7. 사진 앱에서 추가하거나 지운 변경이 실행 중 알림과 다시 연 뒤 토큰으로 들어오는지.
8. 폴더 북마크: 선택 취소, 보호 폴더와 외장 디스크 거절, 이름 바꾸기, 이동, 휴지통, 외장 분리 뒤 다시 실행.
9. 실제 사진 수로 SwiftUI 격자와 `NSCollectionView`의 스크롤 비교(release 빌드).
10. 갤럭시에서 찍은 동영상의 코덱과 해상도를 기록하고 AVKit 재생.
11. Command Line Tools만으로 SwiftUI 앱을 빌드하고 아이콘을 넣을 수 있는지, 아니면 Xcode 26.2를 써야 하는지.

권한 상태, 북마크 실패, 취소 같은 실패 경로는 자동 검사에 넣습니다.
