# for-me

![Trackfold의 음악 묶음, Stillfold의 월별 보관함, 장면의 영상 정보, Screen Note의 사진 편집 화면](docs/images/for-me.webp)

## 목적

평소 사용하는 앱을 직접 만들고, 쓰고, 유지보수하는 개인 프로젝트입니다.

음악 앱과 동영상 앱처럼 일상에서 쓰는 앱이 대상입니다. 특히 광고가 붙은 앱 중 직접 대체할 수 있는 것을 후보로 삼습니다.

## 앱

앱마다 `apps/<앱>/` 폴더에 문서, 코드와 빌드 설정을 둡니다. 앱마다 언어와 빌드 도구가 다를 수 있어 저장소 루트에는 어느 앱의 빌드 파일도 두지 않습니다.

현재 버전과 어느 기기에서 무엇을 확인했는지는 각 앱 README의 현재 상태 절이 소유합니다. 이 표에는 버전과 확인 범위를 적지 않습니다.

| 앱 | 폴더 | 대상 | 하는 일 |
|---|---|---|---|
| [장면](apps/video/README.md) | `apps/video` | Android, Windows, 이후 macOS | 영상과 자막을 열고 보던 위치에서 이어보며, 여러 편을 골라 지울 수 있습니다. Android에서는 구간을 골라 새 영상으로 저장합니다. |
| [Trackfold](apps/music/README.md) | `apps/music` | Android | 음악을 묶어 찾고 여러 곡을 재생 목록에 담습니다. |
| [Stillfold](apps/gallery/README.md) | `apps/gallery` | Android, macOS, Windows | Android는 날짜별 보관함과 앨범을, Mac과 Windows는 폴더의 사진 훑기와 두 장 비교를 제공합니다. |
| [Lineglow](apps/english/README.md) | `apps/english` | Android | 단어를 복습하고 짧은 글부터 독해를 연습합니다. |
| [screen-gif](apps/screen-gif/README.md) | `apps/screen-gif` | Windows, macOS | 선택한 영역이나 창을 GIF 또는 무음 MP4로 저장합니다. |
| [TermKeys](apps/termkeys/README.md) | `apps/termkeys` | macOS | 기본 터미널에서 줄의 처음과 끝으로 이동하고 링크를 엽니다. |
| [Screen Note](apps/screen-note/README.md) | `apps/screen-note` | macOS, Windows | 이미지를 보기 모드로 열고 GIF를 재생합니다. Stillfold에서 편집을 선택하면 정지 이미지에 바로 메모하거나 자른 뒤 복사본을 저장할 수 있습니다. |
| [그림 비교](apps/image-compare/README.md) | `apps/image-compare` | 로컬 웹 | 사진 두 장을 겹치고 펜과 화살표로 의견을 표시합니다. 부분 지우개로 고친 뒤 이미지나 다시 열 수 있는 편집본을 저장합니다. |
| [사용과 개발 기록](apps/journal/README.md) | `apps/journal` | 로컬 웹과 개발 AI | 요청, 사용 경험, 변경, 검증과 버전을 연결합니다. 개인 기록은 로컬 파일에 보관합니다. |
| [폰 원격 설정 가이드](apps/remote-guide/README.md) | `apps/remote-guide` | 로컬 웹 | 갤럭시 S25에서 컴퓨터의 Claude Code와 Codex에 일을 맡기는 공식 기능을 처음부터 따라 하는 가이드입니다. |

UI 레퍼런스를 수집하고 화면을 만드는 오늘의레퍼런스는 남의 제품 화면 캡처를 다뤄 2026-12-03 비공개 저장소로 옮겼습니다. Lineglow, Trackfold와 Stillfold 문서에 남은 완성작 이름은 그 저장소의 완성작을 가리킵니다.

폐기한 도구는 폴더를 지우고 기록만 남깁니다. 이미지 생성으로 UI 레퍼런스를 만들던 Viewgrain은 2026-11-18에 폐기했고 이유는 [폐기 기록](docs/retired-viewgrain.md)에 있습니다. 갤럭시 S25에서 데스크탑의 Claude Code와 Codex 대화를 맡기려던 폰 거울은 두 도구 모두 폰에서 같은 일을 하는 공식 기능이 있어 2026-12-09에 폐기했습니다([폐기 기록](docs/retired-mirror-mobile.md)). 에이전트가 쓴 코드 중 자신 없는 한 곳을 읽게 하던 Linemark는 쓰지 않게 되어 2026-12-22에 폐기했습니다([폐기 기록](docs/retired-linemark.md)).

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
