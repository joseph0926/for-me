// 가이드의 실제 내용. 출처는 for-me docs/retired-mirror-mobile.md,
// my-wiki raw/agent-harness/phone-remote-official-surfaces-2026-12-09.md와
// 2026-12-09에 다시 읽은 공식 문서(아래 sources)다. 이 Mac의 Claude Code 2.1.340 도움말도 대조했다.
// 문장 안의 `…`는 명령, 메뉴 이름, 화면 글자이며 고정폭 서체로 그린다.
// 갤럭시 S25와 Windows에서 직접 해 보지 않은 단계에는 unverified를 붙인다.

export type Os = "mac" | "windows";
export type Tool = "claude" | "codex";

// 컴퓨터에 따라 달라지는 값. 같으면 값 하나만 둔다.
export type ByOs<T> = T | { mac: T; windows: T };

export function forOs<T>(value: ByOs<T>, os: Os): T {
  if (typeof value === "object" && value !== null && "mac" in value && "windows" in value) return value[os];
  return value as T;
}

export interface Command {
  // 명령을 어디에 입력하는지
  where: ByOs<string>;
  code: ByOs<string>;
  // 블록 아래 한 줄: 실행 뒤 보게 될 것이나 별칭
  after?: ByOs<string>;
}

// 따라 하기의 한 줄. 명령이 있으면 그 줄 아래에 명령 블록을 둔다.
export interface Action {
  text: ByOs<string>;
  command?: Command;
}

export interface Trouble {
  problem: string;
  fix: ByOs<string>;
}

export interface Unverified {
  label: string;
  reason: string;
}

// 단계 묶음. 사용자가 말한 순서(따라 하기, 설정, 확인, 활용)를 그대로 묶음으로 쓴다.
export type Part = "prepare" | "setup" | "check" | "use";

export const partNames: Record<Part, string> = {
  prepare: "준비",
  setup: "설정",
  check: "됐는지 확인",
  use: "매일 쓰기",
};

export interface Step {
  id: string;
  part: Part;
  title: ByOs<string>;
  // 이 단계를 왜 하는지. 제목만으로 알기 어려울 때만 둔다
  why?: ByOs<string>;
  actions: ByOs<Action[]>;
  // 됐는지 눈으로 확인할 것
  checks: ByOs<string[]>;
  trouble?: ByOs<Trouble[]>;
  unverified?: ByOs<Unverified | null>;
}

export interface Track {
  tool: Tool;
  name: string;
  steps: Step[];
}

const s25 = (reason: string): Unverified => ({ label: "S25 미검증", reason });
const windowsUnverified = (reason: string): Unverified => ({ label: "Windows 미검증", reason });

const terminalName: ByOs<string> = { mac: "터미널", windows: "PowerShell" };

export const tracks: Track[] = [
  {
    tool: "claude",
    name: "Claude Code",
    steps: [
      {
        id: "cc-plan",
        part: "prepare",
        title: "요금제 확인",
        why: "Claude Code와 Remote Control은 유료 요금제에서만 됩니다. 무료 요금제와 API 키로는 켤 수 없습니다.",
        actions: [
          { text: "브라우저에서 claude.ai에 로그인해, 쓰는 요금제가 Pro, Max, Ultra, Team, Enterprise 중 하나인지 봅니다." },
          { text: "폰과 컴퓨터에서 이 계정 하나로 로그인할 것이므로 이메일을 기억해 둡니다." },
        ],
        checks: ["요금제가 위 다섯 가지 중 하나입니다."],
      },
      {
        id: "cc-terminal",
        part: "prepare",
        title: { mac: "컴퓨터에서 터미널 열기", windows: "컴퓨터에서 PowerShell 열기" },
        why: {
          mac: "Claude Code는 터미널이라는 글자 입력 창에서 켭니다. 아래 명령은 모두 이 창에 붙여 넣고 Enter를 누릅니다. Mac 키보드에서는 `return`이라고 적힌 키입니다.",
          windows: "Claude Code는 PowerShell이라는 글자 입력 창에서 켭니다. 아래 명령은 모두 이 창에 붙여 넣고 Enter를 누릅니다.",
        },
        actions: {
          mac: [
            { text: "키보드에서 `⌘ Command`와 `스페이스`를 함께 눌러 Spotlight 검색을 엽니다." },
            { text: "`터미널`이라고 입력하고 Enter를 누릅니다." },
            { text: "명령을 붙여 넣을 때는 `⌘ Command`와 `V`를 함께 누릅니다." },
          ],
          windows: [
            { text: "작업 표시줄의 시작 버튼을 누르고 `PowerShell`이라고 입력합니다." },
            { text: "검색 결과의 `Windows PowerShell`을 누릅니다. 관리자 권한으로 열 필요는 없습니다." },
            { text: "명령을 붙여 넣을 때는 `Ctrl`과 `V`를 함께 누르거나 창 안에서 마우스 오른쪽 버튼을 누릅니다." },
          ],
        },
        checks: {
          mac: ["글자를 입력할 수 있는 창이 열리고, 줄 끝에 `%`나 `$`가 보입니다."],
          windows: ["줄 앞에 `PS C:\\`로 시작하는 글자가 보입니다. `PS` 없이 `C:\\`만 보이면 PowerShell이 아니라 CMD입니다."],
        },
      },
      {
        id: "cc-install",
        part: "prepare",
        title: "Claude Code 설치",
        actions: {
          mac: [
            {
              text: "먼저 이미 설치돼 있는지 봅니다. 아래 명령 뒤에 숫자가 나오면 이 단계는 끝난 것이니 '끝냈어요'를 누릅니다.",
              command: { where: "터미널", code: "claude --version", after: "`2.1.340 (Claude Code)`처럼 숫자가 나오면 설치돼 있는 것입니다." },
            },
            {
              text: "`command not found`가 나오면 아래 명령으로 설치합니다. 끝날 때까지 기다립니다.",
              command: { where: "터미널", code: "curl -fsSL https://claude.ai/install.sh | bash" },
            },
            { text: "설치가 끝나면 터미널 창을 닫고 새로 연 뒤, 첫 줄의 `claude --version`을 다시 실행합니다." },
          ],
          windows: [
            {
              text: "먼저 이미 설치돼 있는지 봅니다. 아래 명령 뒤에 숫자가 나오면 이 단계는 끝난 것이니 '끝냈어요'를 누릅니다.",
              command: { where: "PowerShell", code: "claude --version", after: "`2.1.340 (Claude Code)`처럼 숫자가 나오면 설치돼 있는 것입니다." },
            },
            {
              text: "빨간 글자로 찾을 수 없다고 나오면 아래 명령으로 설치합니다. 끝날 때까지 기다립니다.",
              command: { where: "PowerShell", code: "irm https://claude.ai/install.ps1 | iex" },
            },
            { text: "설치가 끝나면 PowerShell 창을 닫고 새로 연 뒤, 첫 줄의 `claude --version`을 다시 실행합니다." },
            { text: "Git for Windows를 함께 설치해 두면 Claude Code가 더 많은 명령을 쓸 수 있습니다. 없어도 동작합니다." },
          ],
        },
        checks: ["`claude --version`이 버전 숫자를 보여 줍니다."],
        trouble: {
          mac: [
            { problem: "새 창에서도 `command not found: claude`가 나옵니다", fix: "`claude doctor`를 실행해 나온 안내를 따릅니다. 그것도 찾을 수 없다고 나오면 설치 명령을 한 번 더 실행합니다." },
          ],
          windows: [
            { problem: "`The token '&&' is not a valid statement separator`가 나옵니다", fix: "PowerShell에 CMD용 명령을 넣은 것입니다. 위의 `irm`으로 시작하는 명령을 씁니다." },
            { problem: "`'irm' is not recognized`가 나옵니다", fix: "CMD 창입니다. 창을 닫고 2단계대로 PowerShell을 엽니다." },
            { problem: "새 창에서도 `claude`를 찾을 수 없다고 나옵니다", fix: "`claude doctor`를 실행해 나온 안내를 따릅니다. 그것도 찾을 수 없으면 설치 명령을 한 번 더 실행합니다." },
          ],
        },
      },
      {
        id: "cc-login",
        part: "prepare",
        title: "Claude Code에 로그인",
        actions: [
          {
            text: "아래 명령을 실행합니다. 처음이면 글자 색 고르기 같은 질문이 나오고, 방향키로 고른 뒤 Enter를 누르면 넘어갑니다.",
            command: { where: terminalName, code: "claude" },
          },
          { text: "로그인 방법을 물으면 Claude 계정(claude.ai) 쪽을 고릅니다. 브라우저가 열리면 1단계의 계정으로 로그인하고 허용을 누릅니다." },
          { text: "터미널로 돌아와 입력 칸이 보이면 `/exit`를 입력하고 Enter를 눌러 나옵니다." },
          {
            text: "로그인 방식을 확인합니다.",
            command: { where: terminalName, code: "claude auth status", after: "`\"loggedIn\": true`와 `\"authMethod\": \"claude.ai\"`가 보이면 됩니다." },
          },
        ],
        checks: ["`claude auth status`에 `\"authMethod\": \"claude.ai\"`가 보입니다."],
        trouble: [
          { problem: "authMethod가 claude.ai가 아니거나 API 키로 로그인돼 있습니다", fix: "`claude`를 실행해 `/login`을 입력하고 Claude 계정으로 다시 로그인합니다. API 키, 회사 전용 주소(`ANTHROPIC_BASE_URL`), Bedrock이나 Vertex로는 Remote Control을 켤 수 없습니다." },
          { problem: "브라우저가 열리지 않습니다", fix: "터미널에 나온 주소를 직접 복사해 브라우저에 붙여 넣습니다." },
        ],
      },
      {
        id: "cc-phone",
        part: "prepare",
        title: "폰에 Claude 앱 설치하고 로그인",
        actions: [
          { text: "갤럭시 S25에서 Play 스토어를 열고 `Claude`를 검색합니다. 개발자가 Anthropic인 앱을 설치합니다." },
          { text: "앱을 열고 1단계와 같은 계정으로 로그인합니다." },
          { text: "알림을 허용할지 물으면 `허용`을 누릅니다. 폰으로 '끝났어요', '확인해 주세요'를 받으려면 필요합니다." },
        ],
        checks: ["앱의 메뉴에서 `Code`가 보입니다."],
        unverified: s25("문서는 앱 메뉴에서 `Code`를 누르라고만 적습니다. S25 앱에서 그 메뉴가 어디 있는지 직접 보지 않았습니다."),
      },
      {
        id: "cc-folder",
        part: "setup",
        title: "일을 맡길 폴더로 이동",
        why: "Claude는 서버를 켠 폴더 안에서 일합니다. 폰에서 맡길 프로젝트 폴더로 먼저 옮겨 갑니다.",
        actions: {
          mac: [
            { text: "터미널에 `cd`와 스페이스 한 칸을 입력합니다. 아직 Enter를 누르지 않습니다." },
            { text: "Finder에서 일을 맡길 폴더를 터미널 창으로 끌어다 놓습니다. 폴더 경로가 저절로 입력됩니다. 그다음 Enter를 누릅니다." },
            {
              text: "지금 있는 폴더를 확인합니다.",
              command: { where: "터미널", code: "pwd", after: "끌어다 놓은 폴더의 경로가 나오면 됩니다." },
            },
          ],
          windows: [
            { text: "PowerShell에 `cd`와 스페이스 한 칸을 입력합니다. 아직 Enter를 누르지 않습니다." },
            { text: "파일 탐색기에서 일을 맡길 폴더를 PowerShell 창으로 끌어다 놓습니다. 폴더 경로가 저절로 입력됩니다. 그다음 Enter를 누릅니다." },
            {
              text: "지금 있는 폴더를 확인합니다.",
              command: { where: "PowerShell", code: "pwd", after: "끌어다 놓은 폴더의 경로가 나오면 됩니다." },
            },
          ],
        },
        checks: ["`pwd`가 일을 맡길 폴더의 경로를 보여 줍니다."],
        trouble: [
          { problem: "경로에 빈칸이 있어 `cd`가 실패합니다", fix: "경로 앞뒤를 큰따옴표로 감쌉니다. 예: `cd \"내 프로젝트\"`" },
        ],
      },
      {
        id: "cc-server",
        part: "setup",
        title: "서버 켜기",
        why: {
          mac: "이 창이 켜져 있는 동안 폰이 이 Mac의 Claude Code에 일을 맡길 수 있습니다. 앞의 `caffeinate -is`는 폰의 지시를 기다리는 동안 Mac이 잠들지 않게 합니다.",
          windows: "이 창이 켜져 있는 동안 폰이 이 PC의 Claude Code에 일을 맡길 수 있습니다.",
        },
        actions: [
          {
            text: "6단계에서 옮겨 간 창에 아래 명령을 붙여 넣고 실행합니다.",
            command: {
              where: terminalName,
              code: {
                mac: "caffeinate -is claude remote-control --chrome --permission-mode auto",
                windows: "claude remote-control --chrome --permission-mode auto",
              },
              after: "`--chrome`은 컴퓨터의 Chrome을 쓰게 하고, `--permission-mode auto`는 폰에서 쓸 권한 모드입니다.",
            },
          },
          { text: "폴더를 믿을지 물으면 `y`를 입력하고 Enter를 누릅니다." },
          { text: "`Enable Remote Control? (y/n)`이 나오면 `y`를 입력하고 Enter를 누릅니다." },
          { text: "주소가 나오면 준비가 끝난 것입니다. 이 창은 닫지 말고 그대로 둡니다. 창을 최소화하는 것은 괜찮습니다." },
        ],
        checks: [
          "창에 `https://`로 시작하는 주소가 보이고, 창이 다음 입력을 기다립니다.",
          "스페이스를 누르면 QR 코드가 보입니다. 9단계에서 씁니다.",
        ],
        trouble: {
          mac: [
            { problem: "Remote Control을 쓸 수 없다고 나옵니다", fix: "4단계의 `claude auth status`로 로그인 방식이 claude.ai인지 봅니다." },
            { problem: "Chrome으로 하는 일이 안 됩니다", fix: "명령에 `--chrome`이 빠졌는지 봅니다. 기본값은 꺼짐입니다. Mac의 Chrome도 켜져 있고 로그인돼 있어야 합니다." },
          ],
          windows: [
            { problem: "Remote Control을 쓸 수 없다고 나옵니다", fix: "4단계의 `claude auth status`로 로그인 방식이 claude.ai인지 봅니다." },
            { problem: "Chrome으로 하는 일이 안 됩니다", fix: "명령에 `--chrome`이 빠졌는지 봅니다. 기본값은 꺼짐입니다. PC의 Chrome도 켜져 있고 로그인돼 있어야 합니다." },
            { problem: "PC가 잠들어 폰에서 오프라인으로 보입니다", fix: "Windows 설정의 전원에서 전원이 연결됐을 때 절전으로 들어가지 않게 바꿉니다." },
          ],
        },
        unverified: {
          mac: {
            label: "Mac 미검증",
            reason: "`caffeinate -is`로 감싸면 기다리는 동안 Mac이 잠들지 않는다는 것은 조사 노트의 판단이고, 실제로 재 보지 않았습니다.",
          },
          windows: windowsUnverified(
            "Remote Control 문서는 Windows를 따로 적지 않습니다. 사용자 보고로는 Windows에서도 쓰이지만 공식 문서로 확인하지 못했고, 직접 해 보지도 않았습니다.",
          ),
        },
      },
      {
        id: "cc-push",
        part: "setup",
        title: "알림 켜기",
        why: "Claude가 일을 끝냈거나 허락이 필요할 때 폰으로 알림이 오게 합니다.",
        actions: [
          { text: "서버 창은 그대로 두고, 새 창을 하나 더 엽니다. 2단계와 같은 방법입니다." },
          {
            text: "새 창에서 Claude Code를 켜고 설정을 엽니다.",
            command: { where: { mac: "새 터미널 창", windows: "새 PowerShell 창" }, code: "claude", after: "입력 칸이 나오면 `/config`를 입력하고 Enter를 누릅니다." },
          },
          { text: "방향키로 `Push when Claude decides`와 `Push when actions required`까지 내려가 둘 다 켭니다. 알림 설정은 이 두 항목뿐입니다." },
          { text: "`Esc`로 설정을 닫고 `/exit`로 나온 뒤 이 창은 닫아도 됩니다." },
          { text: "S25의 설정 → 애플리케이션 → Claude → 배터리에서 `제한 없음`을 고릅니다. 배터리 절약이 알림을 막지 않게 합니다." },
        ],
        checks: ["`/config` 화면에 `No mobile registered`가 보이지 않습니다."],
        trouble: [
          { problem: "`No mobile registered`가 보입니다", fix: "폰에서 Claude 앱을 한 번 열었다가 `/config`를 다시 엽니다. 앱이 열릴 때 폰이 새로 등록됩니다." },
          { problem: "알림이 오지 않습니다", fix: "컴퓨터의 Claude Code 창에서 직접 입력하고 있을 때는 알림을 보내지 않습니다. 컴퓨터를 손에서 놓고 시험합니다." },
        ],
        unverified: s25("S25 배터리 설정의 메뉴 이름과 Android로 알림이 실제로 오는지 확인하지 않았습니다."),
      },
      {
        id: "cc-pick",
        part: "check",
        title: "폰에서 세션 찾기",
        actions: [
          { text: "S25에서 Claude 앱을 열고 `Code`로 갑니다." },
          { text: "컴퓨터 아이콘과 초록 점이 붙은 세션을 누릅니다. 이름 앞에는 컴퓨터 이름이 붙습니다." },
          { text: "목록에 없으면 컴퓨터의 서버 창에서 스페이스를 눌러 QR 코드를 띄우고, 폰 카메라로 찍습니다." },
        ],
        checks: ["세션 옆의 점이 초록색이고, 누르면 대화 화면이 열립니다."],
        trouble: [
          { problem: "세션이 회색이거나, 초록 점인데 보내도 답이 없습니다", fix: "서버 창이 닫혔거나 컴퓨터가 잠든 것입니다. 서버가 꺼져도 폰 목록에는 초록 점이 남을 수 있습니다. 7단계를 다시 하거나, 끈 지 4시간 안이면 13단계의 `--continue`로 다시 붙습니다." },
          { problem: "세션이 아예 보이지 않습니다", fix: "폰과 컴퓨터가 같은 계정인지 봅니다. 4단계의 `claude auth status`와 앱의 계정을 비교합니다." },
        ],
        unverified: s25("S25 앱에서 세션 목록과 초록 점이 어떻게 보이는지 직접 보지 않았습니다."),
      },
      {
        id: "cc-first",
        part: "check",
        title: "첫 일 맡겨 보기",
        why: "파일을 바꾸지 않는 간단한 일로 폰에서 컴퓨터까지 이어졌는지 봅니다.",
        actions: [
          { text: "폰의 대화 화면에서 `이 폴더에 어떤 파일이 있는지 알려 주고, 끝나면 알려줘`라고 보냅니다." },
          { text: "보내자마자 폰 화면을 끄고 기다립니다." },
          { text: "알림이 오면 눌러서 답을 봅니다." },
          { text: "입력 칸 근처의 권한 모드가 `Auto`인지 봅니다. 고를 수 있는 것은 `Manual`, `Accept edits`, `Plan`, `Auto`이고, 모든 확인을 건너뛰는 모드는 원격에서 고를 수 없습니다." },
        ],
        checks: [
          "폰에 그 폴더의 파일 목록이 답으로 옵니다.",
          "화면을 끈 동안 알림이 옵니다.",
        ],
        trouble: [
          { problem: "답은 오는데 알림이 없습니다", fix: "8단계의 두 항목과 배터리 설정을 다시 봅니다." },
        ],
        unverified: s25("S25에서 이 순서를 끝까지 해 보지 않았습니다."),
      },
      {
        id: "cc-task",
        part: "use",
        title: "일 맡기는 법",
        actions: [
          { text: "평소 컴퓨터에서 쓰던 문장 그대로 보냅니다. 예: `/today-ref-use 수집 삭제 동작`" },
          { text: "로그인이 필요한 사이트는 조건을 문장에 붙입니다. 예: `refero.design은 로그인된 화면에서 확인`. 조건이 없으면 공개 화면이 있을 때 로그인 화면을 쓰지 않습니다." },
          { text: "허락을 구하는 질문이 오면 내용을 읽고 허용이나 거절을 누릅니다. 허락 요청과 질문은 답할 때까지 열려 있고, 그 밖의 창은 5분 뒤 닫힙니다." },
          { text: "`/plugin`, `/resume`처럼 컴퓨터 터미널에서만 쓰는 명령은 폰에서 동작하지 않습니다. 폰에서 입력하지 못하는 스킬도 Claude가 스스로 불러올 수는 있습니다." },
        ],
        checks: ["맡긴 일의 결과가 폰에 오고, 바뀐 파일은 컴퓨터의 그 폴더에 있습니다."],
        unverified: s25("폰에서 `/today-ref-use` 같은 사용자 스킬을 슬래시로 바로 입력할 수 있는지 확인하지 않았습니다."),
      },
      {
        id: "cc-desktop",
        part: "use",
        title: "데스크탑 앱 대화를 폰에서 이어 쓰기",
        why: "Claude 데스크탑 앱에서 하던 대화를 밖에서 폰으로 이어 갈 때 씁니다. 서버와 따로 동작합니다.",
        actions: [
          {
            text: "이미 열려 있는 대화라면 그 대화 입력 칸에 아래를 입력합니다.",
            command: { where: "데스크탑 앱의 대화 안에서", code: "/rc", after: "`/remote-control`의 줄임입니다. 다시 입력하면 주소와 QR 코드가 나옵니다." },
          },
          { text: "새로 여는 대화마다 자동으로 잇고 싶으면 데스크탑 앱의 Settings → Code에서 `Connect new sessions to Remote Control`을 켭니다." },
          { text: "폰의 `Code` 목록에서 그 대화를 고릅니다." },
        ],
        checks: ["데스크탑 앱에서 하던 대화가 폰 목록에 초록 점과 함께 보입니다."],
      },
      {
        id: "cc-stop",
        part: "use",
        title: "끄기와 다음에 다시 켜기",
        actions: {
          mac: [
            { text: "다 쓰면 서버 창을 눌러 앞으로 가져온 뒤 `Control`과 `C`를 함께 누릅니다. 폰 목록의 초록 점은 남아 있을 수 있지만, 그 세션에 보내도 답이 오지 않습니다." },
            { text: "다음에는 6단계와 7단계만 다시 하면 됩니다." },
            {
              text: "서버를 끈 지 4시간 안이면, 같은 폴더에서 아래 명령으로 하던 세션에 다시 붙습니다.",
              command: { where: "터미널", code: "caffeinate -is claude remote-control --continue", after: "`-c`로 줄여 쓸 수 있습니다. 4시간이 지났으면 오류가 나니 7단계로 새로 켭니다." },
            },
            { text: "와이파이가 10분 넘게 끊기면 서버가 스스로 꺼집니다. Mac이 잠들었다 깨면 다시 연결되지만, 폰에서 Mac을 깨울 수는 없습니다." },
          ],
          windows: [
            { text: "다 쓰면 서버 창을 눌러 앞으로 가져온 뒤 `Ctrl`과 `C`를 함께 누릅니다. 폰 목록의 초록 점은 남아 있을 수 있지만, 그 세션에 보내도 답이 오지 않습니다." },
            { text: "다음에는 6단계와 7단계만 다시 하면 됩니다." },
            {
              text: "서버를 끈 지 4시간 안이면, 같은 폴더에서 아래 명령으로 하던 세션에 다시 붙습니다.",
              command: { where: "PowerShell", code: "claude remote-control --continue", after: "`-c`로 줄여 쓸 수 있습니다. 4시간이 지났으면 오류가 나니 7단계로 새로 켭니다." },
            },
            { text: "와이파이가 10분 넘게 끊기면 서버가 스스로 꺼집니다. PC가 잠들었다 깨면 다시 연결되지만, 폰에서 PC를 깨울 수는 없습니다." },
          ],
        },
        checks: ["서버 창이 다음 명령을 입력받는 줄로 돌아옵니다."],
      },
      {
        id: "cc-safety",
        part: "use",
        title: "다른 사람이 못 쓰게 막기",
        why: "계정에 로그인한 기기라면 어디서든 이 컴퓨터에 일을 맡길 수 있습니다. 등록한 기기만 쓰게 좁힐 수 있습니다.",
        actions: [
          { text: "브라우저에서 claude.ai의 계정 설정을 열고 `Require trusted devices`를 켭니다. 켜면 등록한 기기에서, 18시간 안에 로그인한 경우에만 원격 세션을 쓸 수 있습니다." },
          { text: "폰을 잃어버리면 같은 계정 설정의 `Trusted devices`에서 그 기기를 지웁니다. 바로 막힙니다." },
          { text: "쓰지 않을 때는 서버를 끕니다." },
        ],
        checks: ["계정 설정의 `Trusted devices`에 S25가 보입니다."],
        unverified: s25("Require trusted devices를 켠 상태로 S25에서 써 보지 않았습니다."),
      },
    ],
  },
  {
    tool: "codex",
    name: "Codex",
    steps: [
      {
        id: "cx-desktop",
        part: "prepare",
        title: "컴퓨터에 ChatGPT 데스크탑 앱 설치",
        why: "Codex는 ChatGPT 데스크탑 앱 안의 화면입니다. 폰은 이 앱을 통해 컴퓨터에 일을 맡깁니다.",
        actions: {
          mac: [
            { text: "응용 프로그램 폴더에 ChatGPT가 이미 있으면 이 단계는 열어서 로그인만 합니다." },
            { text: "없으면 learn.chatgpt.com/codex/app에서 `Download for macOS (Apple Silicon)`을 눌러 받습니다. 받은 파일 이름은 `Codex.dmg`입니다." },
            { text: "받은 파일을 열고 앱 아이콘을 응용 프로그램 폴더로 끌어다 놓습니다." },
            { text: "앱을 열고 ChatGPT 계정으로 로그인합니다." },
          ],
          windows: [
            { text: "learn.chatgpt.com/codex/app의 다운로드 안내에서 Windows용 ChatGPT를 받아 설치합니다." },
            { text: "앱을 열고 ChatGPT 계정으로 로그인합니다." },
          ],
        },
        checks: ["앱 안에 Codex 화면이 보이고, 로그인한 계정이 표시됩니다."],
        unverified: {
          mac: null,
          windows: windowsUnverified("공식 문서에서 Windows 앱을 받는 버튼 이름을 찾지 못했고, Windows에서 설치해 보지 않았습니다."),
        },
      },
      {
        id: "cx-phone",
        part: "prepare",
        title: "폰에 ChatGPT 앱 설치하고 같은 계정으로 로그인",
        actions: [
          { text: "S25의 Play 스토어에서 `ChatGPT`를 검색해 개발자가 OpenAI인 앱을 설치합니다. 이미 있으면 업데이트합니다." },
          { text: "컴퓨터와 같은 계정으로 로그인합니다. 계정에 워크스페이스(개인, 팀)가 여럿이면 컴퓨터와 같은 워크스페이스를 고릅니다." },
          { text: "알림을 허용할지 물으면 `허용`을 누릅니다." },
        ],
        checks: ["폰과 컴퓨터 앱의 계정과 워크스페이스 이름이 같습니다."],
        trouble: [
          { problem: "회사 계정(Business, Enterprise)이라 연결 메뉴가 없습니다", fix: "관리자가 원격 접근을 켜야 할 수 있습니다. 관리자에게 물어봅니다." },
        ],
      },
      {
        id: "cx-connect",
        part: "setup",
        title: "컴퓨터에서 연결 만들기",
        actions: [
          { text: "컴퓨터의 ChatGPT 앱에서 Settings(설정)를 엽니다." },
          { text: "`Connections` → `Control this Mac or PC`로 가서 `Set up`을 누릅니다. 이미 연결한 기기가 있으면 `Add`입니다." },
          { text: "원격 접근을 허용할지 물으면 승인합니다. 화면에 QR 코드가 나옵니다. 이 창을 띄워 둔 채 다음 단계로 갑니다." },
        ],
        checks: ["컴퓨터 화면에 QR 코드가 보입니다."],
        trouble: [
          { problem: "2026-06-08 전에 만든 연결이 있습니다", fix: "컴퓨터와 폰의 앱을 모두 업데이트하고 연결을 다시 만듭니다." },
        ],
        unverified: {
          mac: null,
          windows: windowsUnverified("도움말은 Windows PC를 적지만 2026-05-14 공지는 Windows 연결을 '곧'으로 적었습니다. 지원을 시작한 버전은 찾지 못했고 직접 해 보지 않았습니다."),
        },
      },
      {
        id: "cx-pair",
        part: "setup",
        title: "폰으로 QR 찍기",
        actions: [
          { text: "S25 카메라나 ChatGPT 앱으로 컴퓨터 화면의 QR 코드를 비춥니다." },
          { text: "ChatGPT 앱이 열리면 같은 계정과 워크스페이스인지 보고 연결을 승인합니다." },
          { text: "컴퓨터가 여러 대면 컴퓨터마다 3단계와 이 단계를 따로 합니다. 폰 한 대에서 여러 컴퓨터를 고를 수 있습니다." },
        ],
        checks: ["컴퓨터 앱의 Connections에 이 폰이 연결된 기기로 보입니다."],
        unverified: s25("Android ChatGPT 앱에서 QR을 찍는 화면과 메뉴 이름은 문서에 없고, 직접 보지 않았습니다."),
      },
      {
        id: "cx-awake",
        part: "setup",
        title: "깨어 있기와 Chrome 켜기",
        why: {
          mac: "컴퓨터가 잠들면 폰에서 맡길 수 없습니다. Chrome과 Computer Use를 켜면 로그인한 사이트와 다른 앱도 이 Mac에서 조작합니다.",
          windows: "컴퓨터가 잠들면 폰에서 맡길 수 없습니다. Chrome과 Computer Use를 켜면 로그인한 사이트와 다른 앱도 이 PC에서 조작합니다.",
        },
        actions: {
          mac: [
            { text: "같은 Connections 화면에서 `Keep this Mac awake`를 켭니다. 전원이 연결된 동안 Mac이 잠들지 않습니다." },
            { text: "같은 화면에서 Computer Use와 Chrome 확장도 켭니다." },
            { text: "노트북이면 덮개를 열고 전원을 연결해 둡니다. 덮개를 닫으려면 외부 모니터가 연결돼 있어야 합니다. 직접 잠자기를 고르면 원격 접근도 멈춥니다." },
          ],
          windows: [
            { text: "같은 Connections 화면에서 깨어 있기 항목을 켭니다." },
            { text: "같은 화면에서 Computer Use와 Chrome 확장도 켭니다." },
            { text: "맡긴 동안 PC를 잠그지 않습니다. Windows에서 Computer Use는 잠기지 않은 화면 맨 앞에서 실행됩니다." },
          ],
        },
        checks: ["앱이 열려 있고, 컴퓨터가 깨어 있고, 인터넷에 연결돼 있고, 로그인돼 있습니다. 이 넷이 모두 맞아야 폰에서 보입니다."],
        unverified: {
          mac: { label: "Mac 미검증", reason: "Computer Use와 Chrome 확장 항목의 정확한 이름은 문서에서 찾지 못했고, 이 Mac에서 연결을 만들어 보지 않았습니다." },
          windows: windowsUnverified("Windows의 깨어 있기 항목 이름과 Computer Use, Chrome 확장 항목 이름은 문서에서 찾지 못했습니다."),
        },
      },
      {
        id: "cx-find",
        part: "check",
        title: "폰에서 컴퓨터 찾기",
        actions: [
          { text: "S25의 ChatGPT 앱에서 Codex 화면을 엽니다. iPhone 문서는 `Codex`(예전 이름 `Remote`)라고 적습니다." },
          { text: "연결한 컴퓨터가 목록에 있는지 봅니다." },
        ],
        checks: ["연결한 컴퓨터 이름이 보이고 고를 수 있습니다."],
        trouble: [
          { problem: "컴퓨터가 보이지 않거나 고를 수 없습니다", fix: "5단계의 넷(앱 열림, 깨어 있음, 인터넷, 로그인)을 컴퓨터에서 확인합니다." },
        ],
        unverified: s25("Android 앱에서 Codex 화면으로 가는 메뉴 이름은 문서에 없고, 직접 보지 않았습니다."),
      },
      {
        id: "cx-first",
        part: "check",
        title: "첫 작업 맡겨 보기",
        actions: [
          { text: "`New task`를 누르고, 연결한 컴퓨터와 그 컴퓨터의 프로젝트를 고릅니다. `Cloud`가 아니라 컴퓨터를 고릅니다." },
          { text: "`이 프로젝트에 어떤 파일이 있는지 알려줘`처럼 파일을 바꾸지 않는 일을 보냅니다." },
          { text: "결과가 오면 폰에서 답과 터미널 출력을 봅니다." },
        ],
        checks: ["그 컴퓨터의 프로젝트 파일 목록이 폰에 답으로 옵니다."],
        unverified: s25("Android 앱의 New task와 프로젝트 목록을 확인하지 않았습니다."),
      },
      {
        id: "cx-approve",
        part: "use",
        title: "폰에서 승인하기",
        actions: [
          { text: "Codex가 확인을 구하면 네 가지 중에서 고릅니다." },
          { text: "`Approve`: 이번만 허락합니다. `Always approve`: 같은 종류는 앞으로 묻지 않습니다. `Tell Codex what to do`: 다르게 하라고 글로 답합니다. `Deny`: 거절합니다." },
          { text: "처음에는 `Approve`만 씁니다. 무엇을 허락하는지 익숙해진 뒤에 `Always approve`를 씁니다." },
          { text: "바뀐 파일, 터미널 출력, 테스트 결과와 스크린숏을 폰에서 보고 판단합니다." },
        ],
        checks: ["승인한 뒤 작업이 이어지고, 거절하면 멈추거나 다른 방법을 묻습니다."],
      },
      {
        id: "cx-notify",
        part: "use",
        title: "알림 고르기",
        actions: [
          { text: "컴퓨터 앱의 Settings에서 알림을 받을 때를 고릅니다. 작업이 끝났을 때, 권한이 필요할 때, 질문이 있을 때를 따로 켜고 끕니다." },
          { text: "S25의 설정 → 애플리케이션 → ChatGPT → 배터리에서 `제한 없음`을 고릅니다." },
        ],
        checks: ["작업을 맡기고 폰 화면을 끄면, 끝났을 때 알림이 옵니다."],
        unverified: s25("Android로 Codex 알림이 오는지와 S25 배터리 메뉴 이름을 확인하지 않았습니다."),
      },
      {
        id: "cx-handoff",
        part: "use",
        title: "Mac과 Windows를 함께 쓰기",
        actions: [
          { text: "두 컴퓨터를 각각 3단계와 4단계로 연결해 둡니다." },
          { text: "같은 저장소 프로젝트가 두 컴퓨터에 모두 있으면 대화를 `Hand off`로 다른 컴퓨터에 넘길 수 있습니다. 두 컴퓨터가 모두 켜져 있어야 합니다." },
          { text: "원격으로 연 대화는 웹과 폰의 일반 채팅 기록에는 더해지지 않습니다." },
        ],
        checks: ["폰의 Codex 화면에서 두 컴퓨터를 모두 고를 수 있습니다."],
      },
      {
        id: "cx-stop",
        part: "use",
        title: "끄기",
        actions: [
          { text: "잠시 쉴 때는 컴퓨터 앱을 닫거나 컴퓨터를 잠자기로 둡니다. 폰에서 그 컴퓨터를 고를 수 없게 됩니다." },
          { text: "앱에서 로그아웃하면 원격 제어가 꺼집니다. 연결한 기기 목록은 남으므로 다시 로그인하면 이어집니다." },
        ],
        checks: ["폰에서 그 컴퓨터를 더 고를 수 없습니다."],
      },
    ],
  },
];

export const sources = [
  { name: "Claude Code 설치", url: "https://code.claude.com/docs/en/setup" },
  { name: "Claude Code Remote Control", url: "https://code.claude.com/docs/en/remote-control" },
  { name: "Claude Code 모바일", url: "https://code.claude.com/docs/en/mobile" },
  { name: "Claude Code 데스크탑", url: "https://code.claude.com/docs/en/desktop" },
  { name: "Codex 앱", url: "https://learn.chatgpt.com/codex/app" },
  { name: "Codex 원격 연결", url: "https://learn.chatgpt.com/docs/remote-connections" },
  { name: "Codex 모바일", url: "https://learn.chatgpt.com/codex/mobile" },
  { name: "Work with Codex from anywhere (2026-05-14)", url: "https://openai.com/index/work-with-codex-from-anywhere/" },
];
