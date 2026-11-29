import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";

import { passage } from "../data";
import { highlight, slide } from "../motion";
import { normalizeToken, passageTokens } from "../study";
import {
  BottomSheet,
  Button,
  ChoiceButton,
  CloseConfirm,
  Icon,
  iconButtonClass,
  MarkedSentence,
  ResultBand,
  SessionTop,
  SpeakButton,
  type ChoiceState,
} from "../ui";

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
  const [confirmingClose, setConfirmingClose] = useState(false);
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
        <dl className="mt-6 divide-y divide-[var(--line)] border-y border-[var(--line)]">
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
          <button type="button" onClick={onClose} aria-label="닫기" className={`-ml-1.5 text-[var(--muted)] ${iconButtonClass}`}>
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
          {/* 본문의 모든 낱말에 뜻이 있어 낱말마다 표시하지 않고, 누를 수 있다는 사실만 한 줄로 알린다 */}
          <p className="mt-2 text-[14px] text-[var(--muted)]">모르는 낱말을 누르면 뜻을 볼 수 있어요</p>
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
                    className={`relative isolate inline rounded-[3px] text-left transition-shadow duration-[120ms] active:bg-[var(--backdrop)] ${
                      // r4처럼 뜻을 보고 있는 낱말을 본문에서 노란 테로 가리킨다
                      openToken === token ? "shadow-[0_0_0_2px_var(--accent)]" : ""
                    }`}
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
              {/* r4의 단어 시트: 단어와 소리 단추를 한 줄에 두고, 뜻은 테두리 없이 채운 줄에 담는다 */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-[34px] leading-none font-bold tracking-[-0.02em]">{openToken}</h2>
                  <p className="mt-2 text-[15px] text-[var(--muted)]">{entry.pron}</p>
                </div>
                <SpeakButton text={openToken} label={`${openToken} 듣기`} />
              </div>
              <p className="mt-5 rounded-[12px] bg-[var(--backdrop)] px-4 py-3.5 text-[17px] leading-relaxed">{entry.meaning}</p>
              <Button
                tone={picked.includes(openToken) ? "secondary" : "primary"}
                className="mt-4"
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
      <SessionTop done={phase.index} total={total} onClose={() => setConfirmingClose(true)} />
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
            <blockquote className="mt-4 border-l-[3px] border-[var(--line)] pl-4 text-[18px] leading-[1.6]">
              <MarkedSentence text={question.quote} />
            </blockquote>
          )}
          <ul className="mt-5 space-y-2">
            {question.choices.map((choice, index) => {
              const state: ChoiceState =
                answered && index === question.answer ? "answer" : answered && index === phase.picked ? "wrong" : "idle";
              return (
                <li key={choice}>
                  <ChoiceButton index={index} state={state} disabled={answered} onClick={() => choose(index)}>
                    {choice}
                  </ChoiceButton>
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

      {/* 단어장 넣기는 누를 때마다 저장되지만 문제 결과는 마칠 때 한 번에 저장된다 */}
      <CloseConfirm
        open={confirmingClose}
        title="지문을 그만할까요?"
        detail="지금 그만하면 푼 문제는 저장되지 않아요. 단어장에 넣은 단어는 그대로 남아요."
        onStay={() => setConfirmingClose(false)}
        onLeave={onClose}
      />
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between px-1 py-4">
      <dt className="text-[15px] text-[var(--muted)]">{label}</dt>
      <dd className="text-[17px] font-bold tabular-nums">{value}</dd>
    </div>
  );
}
