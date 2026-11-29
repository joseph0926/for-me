import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";

import { passage } from "../data";
import { highlight, slide } from "../motion";
import { normalizeToken, passageTokens } from "../study";
import { BottomSheet, Button, Icon, MarkedSentence, ResultBand, SessionTop, SpeakButton } from "../ui";

type Phase = { name: "read" } | { name: "question"; index: number; picked: number | null } | { name: "summary" };

export function ReadingSession({
  picked,
  onTogglePick,
  onFinish,
  onClose,
}: {
  picked: string[];
  onTogglePick: (token: string) => void;
  onFinish: (seconds: number, score: number) => void;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>({ name: "read" });
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [openToken, setOpenToken] = useState<string | null>(null);
  const startedAt = useRef(Date.now());
  const total = passage.questions.length;
  const score = answers.filter(Boolean).length;

  function finish() {
    onFinish(Math.round((Date.now() - startedAt.current) / 1000), score);
  }

  if (phase.name === "summary") {
    return (
      <div className="flex h-full flex-col px-5 pt-10 pb-5">
        <h1 className="text-[28px] font-bold tracking-[-0.02em]">지문을 마쳤어요</h1>
        <dl className="mt-6 divide-y divide-[var(--line)] rounded-work bg-[var(--card)]">
          <SummaryRow label="맞힌 문제" value={`${score} / ${total}`} />
          <SummaryRow label="단어장에 넣은 단어" value={`${picked.length}개`} />
        </dl>
        {picked.length > 0 && <p className="mt-3 px-1 text-[15px] text-[var(--muted)]">{picked.join(", ")}</p>}
        <div className="mt-auto pt-4">
          <Button onClick={finish}>확인</Button>
        </div>
      </div>
    );
  }

  if (phase.name === "read") {
    const entry = openToken ? passage.glossary[openToken] : null;
    return (
      <div className="relative flex h-full flex-col">
        <div className="flex items-center gap-2 px-4 pt-3 pb-1">
          <button type="button" onClick={onClose} aria-label="닫기" className="-ml-2 grid size-10 place-items-center text-[var(--muted)]">
            <Icon name="close" className="size-6" />
          </button>
          <p className="flex flex-1 gap-2 text-[14px] font-medium text-[var(--muted)]">
            <span>{passage.topic}</span>
            <span className="tabular-nums">{passage.text.split(/\s+/).length}단어</span>
          </p>
          <SpeakButton text={passage.text} label="지문 듣기" />
        </div>
        <article className="min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-6">
          <h1 className="text-[26px] leading-tight font-bold tracking-[-0.01em]">{passage.title}</h1>
          <p className="mt-4 text-[17px] leading-[1.6]">
            {passageTokens(passage.text).map((part, index) => {
              const token = normalizeToken(part);
              if (!token || !passage.glossary[token]) return <span key={index}>{part}</span>;
              // 낱말 앞뒤의 문장 부호는 누르는 영역과 형광 칠 밖에 둔다
              const [, before, body, after] = part.match(/^([^A-Za-z']*)([A-Za-z'.]*[A-Za-z])([^A-Za-z]*)$/) ?? ["", "", part, ""];
              const isPicked = picked.includes(token);
              return (
                <span key={index}>
                  {before}
                  <button
                    type="button"
                    onClick={() => setOpenToken(token)}
                    className="relative isolate inline rounded-[2px] text-left active:bg-[var(--backdrop)]"
                  >
                    {/* 단어장에서 빼면 칠한 길을 되돌아 왼쪽으로 걷힌다 */}
                    <AnimatePresence>
                      {isPicked && (
                        <motion.span
                          aria-hidden="true"
                          className="absolute inset-0 -z-10 origin-left rounded-[2px] bg-[var(--mark)]"
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          exit={{ scaleX: 0 }}
                          transition={highlight}
                        />
                      )}
                    </AnimatePresence>
                    <span className="relative">{body}</span>
                  </button>
                  {after}
                </span>
              );
            })}
          </p>
        </article>
        <div className="px-5 pt-3 pb-5">
          <Button onClick={() => setPhase({ name: "question", index: 0, picked: null })}>다 읽었어요</Button>
        </div>

        <BottomSheet open={entry !== null} onClose={() => setOpenToken(null)} label="단어 뜻">
          {entry && openToken && (
            <>
              <div className="flex items-center gap-3">
                <h2 className="text-[30px] font-bold">{openToken}</h2>
                <SpeakButton text={openToken} label={`${openToken} 듣기`} />
              </div>
              <p className="mt-1 text-[15px] text-[var(--muted)]">{entry.pron}</p>
              <p className="mt-4 text-[17px] leading-relaxed">{entry.meaning}</p>
              <Button
                tone={picked.includes(openToken) ? "secondary" : "primary"}
                className="mt-6"
                onClick={() => {
                  onTogglePick(openToken);
                  setOpenToken(null);
                }}
              >
                {picked.includes(openToken) ? "단어장에서 빼기" : "단어장에 넣기"}
              </Button>
            </>
          )}
        </BottomSheet>
      </div>
    );
  }

  const question = passage.questions[phase.index];
  const answered = phase.picked !== null;
  const right = phase.picked === question.answer;

  function choose(choice: number) {
    if (phase.name !== "question" || phase.picked !== null) return;
    setAnswers((current) => [...current, choice === question.answer]);
    setPhase({ ...phase, picked: choice });
  }

  function next() {
    if (phase.name !== "question") return;
    if (phase.index + 1 >= total) setPhase({ name: "summary" });
    else setPhase({ name: "question", index: phase.index + 1, picked: null });
  }

  return (
    <div className="relative flex h-full flex-col">
      <SessionTop done={phase.index} total={total} onClose={onClose} />
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={question.id}
          className={`min-h-0 flex-1 overflow-y-auto px-5 pt-3 ${answered ? "pb-[280px]" : "pb-6"}`}
          initial={{ x: 24, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: -24, opacity: 0 }}
          transition={slide}
        >
          <p className="text-[14px] font-medium text-[var(--muted)]">{question.kind}</p>
          <h2 className="mt-1 text-[20px] font-bold tracking-[-0.01em]">{question.prompt}</h2>
          {question.quote && (
            <blockquote className="mt-4 rounded-work bg-[var(--card)] p-4 text-[17px] leading-[1.6]">
              <MarkedSentence text={question.quote} />
            </blockquote>
          )}
          <ul className="mt-5 space-y-2">
            {question.choices.map((choice, index) => {
              const state = answered && index === question.answer ? "answer" : answered && index === phase.picked ? "wrong" : "idle";
              return (
                <li key={choice}>
                  <button
                    type="button"
                    onClick={() => choose(index)}
                    disabled={answered}
                    data-state={state}
                    className="w-full rounded-work border border-[var(--line)] bg-[var(--card)] px-4 py-3.5 text-left text-[16px] font-medium transition-colors active:bg-[var(--backdrop)] data-[state=answer]:border-[var(--right)] data-[state=answer]:bg-[var(--right-soft)] data-[state=wrong]:border-[var(--wrong)] data-[state=wrong]:bg-[var(--wrong-soft)]"
                  >
                    {choice}
                  </button>
                </li>
              );
            })}
          </ul>
        </motion.div>
      </AnimatePresence>

      <ResultBand kind={answered ? (right ? "right" : "wrong") : null} title={right ? "맞았어요" : "틀렸어요"} onContinue={next}>
        <p className="text-[15px] text-[var(--muted)]">“{question.evidence}”</p>
        <p>{question.explain}</p>
      </ResultBand>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between px-4 py-3.5">
      <dt className="text-[15px] text-[var(--muted)]">{label}</dt>
      <dd className="text-[17px] font-bold tabular-nums">{value}</dd>
    </div>
  );
}
