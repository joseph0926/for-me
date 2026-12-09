# for-me

![Lineglow의 오늘 할 일, Trackfold의 여러 곡 고르기, Stillfold의 사진 비교 화면](docs/images/for-me.webp)

## 목적

평소 사용하는 앱을 직접 만들고, 쓰고, 유지보수하는 개인 프로젝트입니다.

음악 앱과 동영상 앱처럼 일상에서 쓰는 앱이 대상입니다. 특히 광고가 붙은 앱 중 직접 대체할 수 있는 것을 후보로 삼습니다.

## 앱

앱마다 `apps/<앱>/` 폴더에 문서, 코드와 빌드 설정을 둡니다. 앱마다 언어와 빌드 도구가 다를 수 있어 저장소 루트에는 어느 앱의 빌드 파일도 두지 않습니다.

| 앱 | 폴더 | 대상 | 상태 |
|---|---|---|---|
| [장면](apps/video/README.md) | `apps/video` | Android, 이후 Windows와 macOS | 0.8.1. 영상과 자막을 열고 보던 위치에서 이어봅니다. 사용자가 휴대폰에서 보관함 탭과 첫 재생 대기 문제 해결을 확인했고, 재생바를 띄울 때의 끊김 개선은 가상 기기에서 확인했습니다. |
| [Trackfold](apps/music/README.md) | `apps/music` | Android | 0.3.0. 음악을 묶어 찾고 여러 곡을 재생 목록에 담습니다. 사용자가 휴대폰에서 사용했습니다. 이어폰과 블루투스 분리 동작은 미확인입니다. |
| [Stillfold](apps/gallery/README.md) | `apps/gallery` | Android, macOS, Windows | Android 0.5.1은 날짜별 보관함과 앨범을 제공합니다. 사용자가 휴대폰 확인을 마쳤다고 알렸습니다. Mac 0.3.3과 Windows Gallery 0.1.1에서는 폴더의 사진을 훑고 두 장을 비교할 수 있습니다. |
| [Lineglow](apps/english/README.md) | `apps/english` | Android | 0.11.0. 단어를 복습하고 짧은 글부터 독해를 연습합니다. 사용자가 휴대폰에서 긴 글 잠금, 문제 도중 원문 보기, 학습 기록 내보내기를 확인했습니다. |
| [screen-gif](apps/screen-gif/README.md) | `apps/screen-gif` | Windows, macOS | 선택한 영역이나 창을 GIF로 저장합니다. Windows 개발 빌드에서 녹화와 저장을 확인했고, Mac에서는 사용자가 취소와 정지를 번갈아 조작해 GIF 세 개를 저장했습니다. |
| [TermKeys](apps/termkeys/README.md) | `apps/termkeys` | macOS | 0.6.0. 기본 터미널에서 줄의 처음과 끝으로 이동하고 링크를 엽니다. 보안 키보드 입력이 켜져 있으면 Ghostty에서 한 번 알려 줍니다. |
| [Screen Note](apps/screen-note/README.md) | `apps/screen-note` | macOS, Windows | 이미지를 보기 모드로 열고 GIF를 재생합니다. Stillfold에서 편집을 선택하면 정지 이미지에 바로 메모하거나 자른 뒤 복사본을 저장할 수 있습니다. |
| [사용과 개발 기록](apps/journal/README.md) | `apps/journal` | 로컬 웹과 개발 AI | 요청, 사용 경험, 변경, 검증과 버전을 연결합니다. 개인 기록은 로컬 파일에 보관합니다. |
| [폰 원격 설정 가이드](apps/remote-guide/README.md) | `apps/remote-guide` | 로컬 웹 | 갤럭시 S25에서 컴퓨터의 Claude Code와 Codex에 일을 맡기는 공식 기능을 처음부터 따라 하는 가이드입니다. 화면은 브라우저에서 확인했고, 가이드 내용은 S25와 Windows에서 따라 해 보지 않았습니다. |

UI 레퍼런스를 수집하고 화면을 만드는 오늘의레퍼런스는 남의 제품 화면 캡처를 다뤄 2026-12-03 비공개 저장소로 옮겼습니다. Lineglow, Trackfold와 Stillfold 문서에 남은 완성작 이름은 그 저장소의 완성작을 가리킵니다.

폐기한 도구는 폴더를 지우고 기록만 남깁니다. 이미지 생성으로 UI 레퍼런스를 만들던 Viewgrain은 2026-11-18에 폐기했고 이유는 [폐기 기록](docs/retired-viewgrain.md)에 있습니다. 갤럭시 S25에서 데스크탑의 Claude Code와 Codex 대화를 맡기려던 폰 거울은 두 도구 모두 폰에서 같은 일을 하는 공식 기능이 있어 2026-12-09에 폐기했습니다([폐기 기록](docs/retired-mirror-mobile.md)).

## 사용과 변화 기록

개발 AI는 사용자 요청과 작업 결과를 [기록 절차](apps/journal/docs/agent.md)에 따라 남깁니다. 웹에서는 시작 이유, 사용 경험, 변경 이력과 버전별 확인 범위를 봅니다. 직접 입력도 가능합니다.

```sh
node apps/journal/src/server.mjs
```

실행 후 `http://127.0.0.1:4318`을 엽니다. 별도 패키지 설치는 필요하지 않습니다. 기록 보존과 백업 방법은 [사용법](apps/journal/README.md)에 있습니다.

## 개발

모든 앱에 공통인 절차와 규칙입니다. 앱별 개발 환경, 검사 명령과 기록은 각 앱의 README에 있습니다.

- [개발 절차](docs/development.md): 저장소 구성, 앱 추가 방법, Windows와 macOS 공통 규칙, [빌드와 설치본 점검](docs/development.md#빌드와-설치본-점검)(`node scripts/build-status.mjs`), [할 일](docs/development.md#할-일)(`node scripts/todos.mjs`)
- [QA 절차](docs/qa.md)
- [작업 규칙](AGENTS.md)
- [Git 규칙](.docs/git-convention.md)

## 제외 대상

쿠팡플레이와 유튜브처럼 콘텐츠를 직접 확보할 수 없어 대체하기 어려운 서비스는 제외합니다.
