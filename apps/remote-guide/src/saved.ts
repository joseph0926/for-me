import type { Os, Tool } from "./guide";

// 단계 표시는 이 브라우저에만 남긴다. 다른 탭이나 예전 형식이 쓴 값일 수 있어 읽을 때 모양을 확인한다.
export type StepStatus = "done" | "skipped";
export type Statuses = Record<Tool, Record<string, StepStatus>>;

const storageKey = "remote-guide:beginner:v1";
const tools: Tool[] = ["claude", "codex"];
const oses: Os[] = ["mac", "windows"];

export function loadStatuses(): Statuses {
  const empty: Statuses = { claude: {}, codex: {} };
  let parsed: unknown;
  try {
    parsed = JSON.parse(localStorage.getItem(storageKey) ?? "null");
  } catch {
    return empty;
  }
  if (typeof parsed !== "object" || parsed === null) return empty;
  for (const tool of tools) {
    const byStep: unknown = (parsed as Record<string, unknown>)[tool];
    if (typeof byStep !== "object" || byStep === null) continue;
    for (const [stepId, status] of Object.entries(byStep)) {
      if (status === "done" || status === "skipped") empty[tool][stepId] = status;
    }
  }
  return empty;
}

export function saveStatuses(statuses: Statuses) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(statuses));
  } catch {
    // 저장소를 쓸 수 없는 창(사생활 보호 모드 등)에서는 이 창에서만 표시가 남는다.
  }
}

// 고른 도구와 컴퓨터는 주소에 남겨 링크로 건넨다(r1).
export function readChoice(): { tool: Tool; os: Os } {
  const params = new URLSearchParams(location.search);
  const tool = params.get("tool");
  const os = params.get("os");
  return {
    tool: tools.includes(tool as Tool) ? (tool as Tool) : "claude",
    os: oses.includes(os as Os) ? (os as Os) : navigator.userAgent.includes("Windows") ? "windows" : "mac",
  };
}

export function writeChoice(tool: Tool, os: Os) {
  const url = new URL(location.href);
  url.searchParams.set("tool", tool);
  url.searchParams.set("os", os);
  history.replaceState(null, "", url);
}
