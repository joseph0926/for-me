import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { revisionSteps, stageOf, type Stage } from "../data";
import { StageMark } from "../icons";
import { indicator, small } from "../motion";

// r2의 본문 안 조작 상자. 단계를 고르면 그때의 문장이, 고친 자국을 켜면 직전 단계에서 지운 말과 넣은 말이 보인다.
export function RevisionBox() {
  const [stage, setStage] = useState<Stage>(3);
  const [marks, setMarks] = useState(true);
  const step = revisionSteps.find((s) => s.stage === stage)!;
  const hasMarks = step.segs.some((s) => s.k);
  const showMarks = marks && hasMarks;

  return (
    <figure
      className="not-prose -mx-5 my-10 rounded-work bg-sunken p-5 sm:mx-0 sm:p-6"
      aria-label="같은 문장의 교정 단계"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <figcaption className="text-[14px] font-semibold">
          같은 문장, 세 번의 교정
        </figcaption>
        <div role="group" aria-label="교정 단계" className="inline-flex gap-1">
          {revisionSteps.map((s) => {
            const on = s.stage === stage;
            return (
              <button
                key={s.stage}
                type="button"
                aria-pressed={on}
                onClick={() => setStage(s.stage)}
                className={`press relative inline-flex h-9 items-center gap-1.5 px-2.5 text-[14px] ${on ? "font-semibold text-ink" : "text-muted hover:text-ink"}`}
              >
                {/* 고른 단계 아래 2px 밑줄 하나가 옮겨 간다 */}
                {on && (
                  <motion.span
                    layoutId="rev-step"
                    transition={indicator}
                    aria-hidden
                    className="absolute inset-x-2.5 bottom-0 h-0.5 bg-accent"
                  />
                )}
                <StageMark stage={s.stage} className="text-accent" />
                <span>{stageOf(s.stage).label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 이전 문장과 새 문장이 같은 칸에서 겹쳐 바뀌고, 칸 높이는 더 긴 쪽을 따른다 */}
      <div className="mt-5 grid min-h-[3.6em] text-[19px] leading-[1.8] sm:text-[20px]">
        <AnimatePresence initial={false}>
          <motion.p
            key={`${stage}-${showMarks}`}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={small}
            className="[grid-area:1/1]"
          >
            {step.segs.map((seg, i) => {
              if (seg.k === "del") {
                return showMarks ? (
                  <del
                    key={i}
                    className="text-struck decoration-struck decoration-1"
                  >
                    {seg.s}
                  </del>
                ) : null;
              }
              if (seg.k === "ins") {
                return showMarks ? (
                  <ins
                    key={i}
                    className="rounded-[2px] bg-accent-soft text-accent no-underline"
                  >
                    {seg.s}
                  </ins>
                ) : (
                  <span key={i}>{seg.s}</span>
                );
              }
              return <span key={i}>{seg.s}</span>;
            })}
          </motion.p>
        </AnimatePresence>
      </div>

      <div className="mt-5 flex items-center text-[14px] text-muted">
        <label
          className={`inline-flex items-center gap-2 ${hasMarks ? "cursor-pointer" : "opacity-50"}`}
        >
          <button
            type="button"
            role="switch"
            aria-checked={showMarks}
            disabled={!hasMarks}
            onClick={() => setMarks((v) => !v)}
            className="press relative h-6 w-10 shrink-0 rounded-full border border-line bg-surface disabled:cursor-not-allowed"
          >
            <motion.span
              aria-hidden
              className={`absolute top-[3px] left-[3px] h-4 w-4 rounded-full ${showMarks ? "bg-accent" : "bg-faint"}`}
              animate={{ x: showMarks ? 16 : 0 }}
              transition={small}
            />
          </button>
          고친 자국 보기
        </label>
      </div>
    </figure>
  );
}
