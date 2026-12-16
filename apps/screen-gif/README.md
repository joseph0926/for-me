# screen-gif

![산 사진에 겹친 screen-gif의 녹화 영역 테두리와 시간, 취소, 정지 버튼](docs/images/overview.webp)

표지에는 배포용 화면에서 캡처한 녹화 테두리와 조작 막대를 담았습니다. 산 사진과 7초 표시는 촬영용 예시입니다.

화면의 일부를 녹화해 GIF 또는 무음 MP4 파일로 만드는 데스크톱 앱입니다. Windows와 macOS를 대상으로 합니다.

공통 개발 절차는 [개발 절차](../../docs/development.md), 조작과 증거 수집 방법은 [QA 절차](../../docs/qa.md)를 따릅니다.

## 현재 상태

Windows에서는 디버그 빌드로 영역을 녹화하고 새 GIF가 탐색기에서 선택되는 것을 확인했습니다. 같은 코드의 릴리스 설치본에서는 실행과 트레이 메뉴를 확인했습니다. [Windows 검증 기록](docs/verification.md#2026-11-20-windows-설치본)

- 앱은 Tauri 2, GIF 변환은 `gif` 크레이트와 직접 만든 인코더로 정했습니다.
- 메뉴에서 **GIF 녹화** 또는 **MP4 녹화**를 누른 뒤 영역을 드래그하거나 창을 클릭합니다. 조작 막대에 형식과 경과 시간이 표시됩니다. 정지하면 파일을 저장하고 폴더를 엽니다. 취소하면 녹화를 버립니다.
- MP4는 운영체제의 H.264 영상 압축 기능을 사용합니다. 별도 변환 프로그램이 필요 없습니다. [검증 기록](docs/verification.md)에서 Mac 영상 저장 검사와 아직 확인하지 못한 범위를 확인할 수 있습니다.
- 자르기 창과 품질 모드 선택은 아직 없습니다. 지금은 정지하면 기본 모드로 바로 저장합니다.
- 녹화하는 동안 녹화 범위를 테두리로 보여 주고, 테두리는 GIF에 나오지 않게 했습니다.
- 저장 폴더는 `~/.screen-gif`(Windows는 `C:\Users\<사용자>\.screen-gif`)입니다. 2026-11-14 이전 시제품은 `사진\screen-gif`에 저장했습니다.
- macOS에서는 ScreenCaptureKit으로 녹화합니다. 사용자가 취소와 정지를 번갈아 여섯 번 조작했고 저장 폴더에 GIF 세 개가 생겼습니다. 이 검사에서 GIF의 프레임 내용은 확인하지 않았습니다. [Mac 녹화 기록](docs/verification.md#2026-11-19-macos-반복-녹화와-선택-화면-닫기)

## 문서

- [범위](docs/scope.md): 만들 기능과 완료 기준
- [기술 조사](docs/research.md): 후보 비교와 기술 결정
- [화면 설계](docs/ui.md): 화면 흐름, 화면 값과 움직임
- [검증 기록](docs/verification.md): 실행한 검사와 결과
- [QA 이슈](docs/qa-issues.md): 발견한 문제의 상태와 다음 조치

## 개발 환경

- Rust 1.100.0: `rust-toolchain.toml`이 고정하며, rustup이 없으면 자동으로 받습니다.
- Node.js와 pnpm: 이 폴더의 `.node-version`이 Node.js 버전을, `package.json`의 `packageManager`가 pnpm 버전을 정합니다. 버전을 바꾸는 방법은 [개발 절차](../../docs/development.md#node와-pnpm-버전)에 있습니다.
- Windows: Visual Studio의 C++ 빌드 도구와 WebView2 런타임
- macOS: 12.3 이상과 Command Line Tools(`xcode-select --install`). 화면 캡처 크레이트가 Swift 코드를 함께 빌드합니다. Homebrew의 `rustup`은 PATH에 걸리지 않으므로 `/opt/homebrew/opt/rustup/bin`을 PATH에 더해 씁니다.

이 폴더(`apps/screen-gif`)가 Cargo 작업 공간과 pnpm 프로젝트의 기준 폴더입니다.

| 폴더 | 내용 |
|---|---|
| `encoder/` | 녹화한 프레임을 GIF로 저장하는 라이브러리(`screen-gif-encoder`) |
| `src-tauri/` | Tauri 앱. 트레이, 창 관리, 화면 캡처와 저장. 운영체제별 코드는 `targets/`와 `recording/` 아래 `win32.rs`(`windows-capture`)와 `macos.rs`(`screencapturekit`) |
| `src/` | 선택 오버레이와 조작 막대 화면(React) |

## 실행

`apps/screen-gif` 폴더에서 실행합니다.

```bash
pnpm install
pnpm tauri dev
```

트레이 아이콘(macOS는 메뉴 막대)에서 녹화 형식을 고르면 선택 화면이 뜹니다. Esc로 선택을 취소합니다. macOS에서는 녹화를 반복한 뒤 다시 연 선택 화면이 Esc로 닫히지 않는 문제가 남아 있습니다. [QA-005](docs/qa-issues.md#qa-005-macos에서-다시-연-선택-화면이-esc로-닫히지-않음)

macOS에서는 처음 녹화할 때 화면 기록 권한을 요청합니다. `pnpm tauri dev`처럼 터미널에서 실행하면 권한은 그 터미널 앱에 붙습니다. 시스템 설정의 개인정보 보호 및 보안 > 화면 및 시스템 오디오 녹음에서 허용한 뒤 터미널과 앱을 다시 실행합니다.

설치 파일 없이 실행 파일만 만들려면 다음을 씁니다. 결과는 `target/debug/screen-gif.exe`(macOS는 `target/debug/screen-gif`)입니다.

```bash
pnpm tauri build --debug --no-bundle
```

macOS 앱은 다음 명령으로 만듭니다. Windows 설치 파일은 만들 때 도구를 내려받아야 해서 `bundle.active`를 꺼 두었으므로, 이 명령에서만 켜고 로컬 실행용 임시 서명을 붙입니다. 결과는 `target/release/bundle/macos/screen-gif.app`이고, `/Applications/screen-gif.app`에는 [설치본 관리 절차](../../docs/development.md#macos-앱-설치본-관리)대로 설치합니다.

```bash
pnpm tauri build --bundles app --config '{"bundle":{"active":true,"macOS":{"signingIdentity":"-"}}}' -- --locked
```

## 자동 검사

`apps/screen-gif` 폴더에서 실행합니다.

```bash
pnpm typecheck
cargo test --workspace
cargo clippy --workspace --all-targets
cargo fmt --check
```

운영체제의 영상 변환 기능과 영상 검사 프로그램 `ffprobe`를 사용할 수 있는 환경에서는 다음 검사도 실행합니다. 두 색상 화면을 실제 MP4로 저장해 크기, 화면 전환 시각, 재생 길이와 음성 트랙이 없는지 확인합니다.

```bash
cargo test mp4_preserves_size_timing_and_silence -- --ignored
```
