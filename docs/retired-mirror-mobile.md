# 폰 거울 폐기 기록

폰 거울은 갤럭시 S25에서 개인 Mac과 Windows의 Claude Code와 Codex 대화를 시작하고 이어 쓰며 승인하려던 앱입니다. 2026-12-08에 범위를 정했고, 2026-12-09 최소 실험을 마친 뒤 사용자 판단으로 폐기했습니다. 앱 코드는 만들지 않았습니다. `apps/mirror-mobile` 폴더는 제거했고 이 문서만 남깁니다. 범위 문서와 실험 기록 전문은 커밋 `a1f7b957`에 있습니다.

## 왜 시작했나

2026-12-08 사용자는 “어떻게보면 ~/dev/p/tools/mirror 메뉴바를 폰으로 옮기는거라고 봐주시면 좀더 이해가될듯합니다”라고 설명했습니다. 가장 기대한 쓰임은 밖에서 오늘의레퍼런스 수집이나 제작을 맡기고 나중에 책상에서 결과를 보는 것이었습니다. 데스크탑이 실제 Chrome으로 제품 화면을 확인하고, 폰은 처리 상태를 받습니다. 글로 끝나는 거울 할 일에는 폰에서 답장하려 했습니다.

## 어디까지 확인했나

2026-12-09 개인 Mac에서 폰 대신 터미널이 폰 역할을 맡아 확인했습니다. 실제 폰과 Windows는 시험하지 않았습니다.

| 단계 | Claude Code | Codex |
|---|---|---|
| 시작과 이어 쓰기 | `claude -p`와 `--resume <ID>`로 됨. 데스크탑 앱 사이드바에는 저절로 나타나지 않아 `claude --desktop --resume <ID>`로 넣어야 보였고, 화면이 그 대화로 옮겨짐 | `codex exec`와 `codex app-server`로 됨. `codex://threads/<ID>`로 앱에 열 수 있음 |
| 승인 | `--permission-prompt-tool`에 연결한 MCP 도구가 허용과 거절을 돌려줌 | 앱 서버의 `item/commandExecution/requestApproval`에 accept나 decline을 돌려줌 |
| 데스크탑과 동시에 열기 | 앱이 대화를 연 채 폰에서 쓰면 대화가 갈라져 폰 쪽 차례가 맥락에서 빠짐 | 쓰기 잠금 때문에 폰 쪽 쓰기가 `already has an active writer`로 거절됨. 읽기는 됨 |
| 사용자 Chrome | `-p --chrome`이 기존 로그인으로 x.com과 Refero 로그인 화면을 조작함 | 앱 안에서는 됨. 따로 띄운 앱 서버에는 브라우저 연결 통로가 없어 실패함 |

- 사용자 결정: 폰 대화도 데스크탑 권한 설정을 따르기, 앱에서 열린 대화의 폰 답장은 초안으로 두기, 책상 세션을 닫고 보내는 버튼 두기, Codex는 공식 원격 연결에 맡기기.
- today-ref 수집을 `/today-ref-use 수집 <주제>` 한 줄로 세 번 맡겼습니다. 세 번 모두 절차를 끝까지 돌아 5~11분 만에 결과를 남겼습니다. 주제 문장에 "refero.design은 로그인된 화면에서 확인"이라는 조건을 붙이자 사용자 Chrome의 로그인 상태로 로그인 전용 화면을 조작했습니다. 이 수집물은 사용자 요청으로 버렸습니다.
- 앞의 두 수집에서는 금지된 `curl -A` 브라우저 위장이 나와 today-ref 실패 기록에 남겼습니다.

## 왜 폐기했나

두 도구 모두 폰에서 같은 일을 하는 공식 기능이 있었습니다.

- **Codex:** ChatGPT 모바일 앱의 원격 연결이 2026-05-14부터 미리보기로 제공됩니다. 데스크탑 Codex 앱을 등록하면 폰에서 새 대화를 시작하고, 이어 쓰고, 승인합니다. Chrome과 컴퓨터 조작은 Mac에서 실행됩니다. 직접 만든 중계로는 Codex의 Chrome을 쓸 수 없었습니다.
- **Claude Code:** Remote Control이 있습니다. 컴퓨터에서 `claude remote-control`을 켜 두면 Claude 앱(Android 포함)에서 그 폴더에 새 대화를 열 수 있습니다. `--chrome`으로 사용자 Chrome을 쓰고, 승인 요청과 푸시 알림도 폰으로 옵니다. 데스크탑 앱 대화도 연결할 수 있고, 들어오는 포트 없이 동작합니다.

2026-12-09 사용자 판단: “미러-모바일은 결국 둘다 공식기능이 있어서 폐기로 등록해주세요”.

공식 기능에 없는 것은 두 컴퓨터의 거울 할 일을 한 목록으로 보는 화면과, 꺼진 컴퓨터의 초안 보존입니다. 이 차이만으로는 앱을 유지하지 않았습니다.

공식 기능 설명은 2026-12-09에 읽은 문서 기준입니다. [Codex 원격 연결 공지](https://openai.com/index/work-with-codex-from-anywhere/), [Codex 원격 연결 설정](https://learn.chatgpt.com/docs/remote-connections), [Claude Code Remote Control](https://code.claude.com/docs/en/remote-control), [Claude Code 모바일](https://code.claude.com/docs/en/mobile)

두 공식 기능을 처음부터 설정하고 확인하며 매일 쓰는 순서는 [폰 원격 설정 가이드](../apps/remote-guide/README.md)에 있습니다.
