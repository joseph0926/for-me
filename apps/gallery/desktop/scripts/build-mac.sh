#!/bin/bash
# Stillfold Mac 앱을 빌드하고 개인 팀의 Apple Development 인증서로 서명한다.
# 임시 서명은 업데이트마다 다른 앱으로 보여 폴더 접근 권한을 다시 묻는다(../docs/mac-verification.md).
# 인증서 이름에는 개인 이름이 들어 있어 설정 파일에 적지 않고 키체인에서 찾아 넘긴다.
# 결과물은 Spotlight가 색인하지 않는 src-tauri/target.noindex에 둔다(docs/development.md의 macOS 앱 설치본 관리).
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
identity=$(security find-identity -v -p codesigning | sed -n 's/.*"\(Apple Development: [^"]*\)".*/\1/p' | head -n 1)
if [ -z "$identity" ]; then
    echo "Apple Development 인증서가 없습니다. Xcode 설정의 Accounts에서 만듭니다." >&2
    exit 1
fi
cd "$root"
export CARGO_TARGET_DIR="$root/src-tauri/target.noindex"
APPLE_SIGNING_IDENTITY="$identity" corepack pnpm tauri build --bundles app -- --locked
app="$CARGO_TARGET_DIR/release/bundle/macos/Stillfold.app"
codesign --verify --deep --strict "$app"
printf '빌드 완료: %s\n' "$app"
