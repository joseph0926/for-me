import { useId, useState } from "react";
import { toolNames } from "./document";
import type { Mark, PenStyle } from "./document";

const colors = [
  ["먹색", "#191b20"], ["흰색", "#ffffff"], ["주황색", "#ee5319"],
  ["연두색", "#dcf38a"], ["파란색", "#3575cb"],
] as const;

export function MarkColors({ value, disabled, onChange }: {
  value: string; disabled: boolean; onChange: (color: string) => void;
}) {
  return (
    <div className="mark-colors" role="group" aria-label="표시 색">
      {colors.map(([name, color]) => (
        <button key={color} type="button" aria-label={name} aria-pressed={value === color}
          disabled={disabled} onClick={() => onChange(color)}>
          <span style={{ backgroundColor: color }} />
        </button>
      ))}
    </div>
  );
}

// 범위를 넘은 값은 지우지 않고 그 자리에서 이유를 보이며, 고치기 전까지 Enter로 적용하지 않는다.
// 칸을 떠나면 적용된 값으로 돌아가 칸의 숫자와 실제 크기가 어긋난 채 남지 않게 한다.
function PixelSize({ label, value, max, maxReason, onApply }: {
  label: string; value: number; max: number; maxReason: string; onApply: (size: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const problemId = useId();
  const next = Number(draft);
  const problem = draft === String(value) ? ""
    : !Number.isInteger(next) || next < 1 ? "1 이상의 정수를 입력하세요."
    : next > max ? maxReason
    : "";
  return (
    <label className="pixel-size">{label} (px)
      <input type="number" min="1" max={max} step="1" value={draft}
        aria-invalid={problem ? true : undefined} aria-describedby={problem ? problemId : undefined}
        onChange={event => setDraft(event.target.value)}
        onBlur={() => {
          if (problem) setDraft(String(value));
          else if (next !== value) onApply(next);
        }}
        onKeyDown={event => {
          if (event.key === "Enter" && !problem) event.currentTarget.blur();
          if (event.key === "Escape") {
            setDraft(String(value));
            event.currentTarget.blur();
          }
        }} />
      {problem && <span id={problemId} className="size-problem" role="status">{problem}</span>}
    </label>
  );
}

export function PenSettings({ style, disabled, onChange }: {
  style: PenStyle; disabled: boolean; onChange: (style: PenStyle) => void;
}) {
  return (
    <fieldset className="mark-settings" disabled={disabled} aria-label="펜 설정">
      <strong>펜</strong>
      <label>선 색
        <input type="color" value={style.color} onChange={event => onChange({ ...style, color: event.target.value })} />
      </label>
      <PixelSize label="선 굵기" max={256} maxReason="선 굵기는 최대 256px입니다." key={style.strokeWidth}
        value={style.strokeWidth} onApply={strokeWidth => onChange({ ...style, strokeWidth })} />
      <span className="pen-sample" aria-hidden="true">
        <span style={{ backgroundColor: style.color, height: Math.min(style.strokeWidth, 22) }} />
      </span>
    </fieldset>
  );
}

type Props = {
  mark: Exclude<Mark, { tool: "pen" }>;
  /** 메모가 보이는 이미지 영역 안에 한 덩어리로 들어가는 가장 큰 글자 크기 */
  memoSizeLimit: number;
  disabled: boolean;
  onColor: (color: string) => void;
  onSize: (size: number) => void;
  onBold: () => void;
  onText: () => void;
};

export function MarkSettings({ mark, memoSizeLimit, disabled, onColor, onSize, onBold, onText }: Props) {
  const colorLabel = { memo: "글자색", cover: "채우기 색", highlight: "테두리 색" }[mark.tool];
  return (
    <fieldset className="mark-settings" disabled={disabled} aria-label={toolNames[mark.tool] + " 설정"}>
      <strong>{toolNames[mark.tool]}</strong>
      <label>{colorLabel}
        <input type="color" value={mark.color} onChange={event => onColor(event.target.value)} />
      </label>
      {mark.tool === "memo" && <>
        <PixelSize label="크기" max={memoSizeLimit} maxReason={`이 이미지에서는 최대 ${memoSizeLimit}px입니다.`}
          key={mark.fontSize} value={mark.fontSize} onApply={onSize} />
        <button type="button" aria-pressed={mark.bold} onClick={onBold}>굵게</button>
        <button type="button" onClick={onText}>글 수정</button>
      </>}
    </fieldset>
  );
}
