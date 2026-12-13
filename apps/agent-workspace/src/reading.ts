// 읽을거리 하나가 화면에 보인 시간을 재는 계산. 실제 시계와 창 상태는 useReadingLog가 넣어 준다.

/** 보인 시간을 더하는 간격. */
export const tickMs = 1000;
/** 한 번에 더하는 가장 긴 시간. Mac이 잠들었다 깨면 간격이 길게 벌어지는데, 그 사이는 본 시간이 아니다. */
export const maxStepMs = 2 * tickMs;
/** 이만큼 더 볼 때마다 기록한다. 앱이 갑자기 꺼져도 10초 넘게 본 사실은 남는다. */
export const reportEveryMs = 10_000;

/** 읽음 기록 한 줄. 같은 viewId로 여러 번 남고, 읽는 쪽은 마지막 줄을 쓴다. */
export type ViewRecord = { viewId: string; noteId: string; startedAt: string; at: string; visibleMs: number };

export type View = {
  viewId: string;
  noteId: string;
  startedAt: string;
  visibleMs: number;
  /** 마지막으로 시간을 더한 때(단조 시계). */
  lastMs: number;
  /** 마지막으로 기록한 visibleMs. 아직 기록하지 않았으면 null이다. */
  reportedMs: number | null;
};

export function beginView(noteId: string, viewId: string, startedAt: string, nowMs: number): View {
  return { viewId, noteId, startedAt, visibleMs: 0, lastMs: nowMs, reportedMs: null };
}

export function advance(view: View, nowMs: number): View {
  const step = Math.min(Math.max(nowMs - view.lastMs, 0), maxStepMs);
  return { ...view, visibleMs: view.visibleMs + step, lastMs: nowMs };
}

export function reportDue(view: View): boolean {
  return view.visibleMs - (view.reportedMs ?? 0) >= reportEveryMs;
}

/** 지난 기록 뒤로 달라진 것이 있으면 남길 한 줄을 돌려준다. */
export function report(view: View, at: string): { view: View; record: ViewRecord | null } {
  if (view.reportedMs === view.visibleMs) return { view, record: null };
  const visibleMs = Math.round(view.visibleMs);
  const record = { viewId: view.viewId, noteId: view.noteId, startedAt: view.startedAt, at, visibleMs };
  return { view: { ...view, reportedMs: view.visibleMs }, record };
}
