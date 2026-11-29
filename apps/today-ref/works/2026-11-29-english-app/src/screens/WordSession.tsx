import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";

import { today, type Sentence, type Word } from "../data";
import { slide } from "../motion";
import { addDays, instantMs, nextReviewLabel, nextStage, type Grade } from "../schedule";
import { Button, MarkedSentence, NextReviewBadge, NoteBox, ResultBand, SessionTop, SpeakButton } from "../ui";

// 문제 하나. counted가 false면 같은 날 다시 묻거나 사이를 채우는 문제라 복습 일정에 넣지 않는다.
// retries는 이 단어를 같은 날 몇 번째로 다시 묻는지다.
interface Item {
  kind: "explain" | "quiz";
  word: Word;
  sentence: Sentence;
  counted: boolean;
  retries: number;
}

// 틀린 단어를 같은 날 다시 묻는 최대 횟수. 넘기면 다음 복습(내일)으로 넘긴다.
const maxRetries = 2;

function retryOf(item: Item): Item {
  const index = item.word.sentences.indexOf(item.sentence);
  return { ...item, sentence: sentenceAt(item.word, index + 1), counted: false, retries: item.retries + 1 };
}

export interface LearnResult {
  word: Word;
  successes: number;
}

type Props =
  | {
      mode: "review";
      words: Word[];
      onGrade: (wordId: string, grade: Grade) => void;
      onFinish: (seconds: number, count: number) => void;
      onClose: () => void;
    }
  | {
      mode: "learn";
      words: Word[];
      fillers: Word[];
      onFinish: (seconds: number, learned: LearnResult[]) => void;
      onClose: () => void;
    };

function sentenceAt(word: Word, index: number): Sentence {
  return word.sentences[index % word.sentences.length];
}

function reviewQueue(words: Word[]): Item[] {
  return words.map((word) => ({ kind: "quiz", word, sentence: sentenceAt(word, word.stage), counted: true, retries: 0 }));
}

// 새 단어는 설명을 먼저 보고, 단어마다 서로 다른 문장에서 두 번 맞힌다. 같은 단어 사이에는 다른 문제를 두 개 이상 둔다.
function learnQueue(words: Word[], fillers: Word[]): Item[] {
  const explain: Item[] = words.map((word) => ({ kind: "explain", word, sentence: sentenceAt(word, 0), counted: false, retries: 0 }));
  const round = (index: number): Item[] => {
    const items: Item[] = words.map((word) => ({ kind: "quiz", word, sentence: sentenceAt(word, index), counted: true, retries: 0 }));
    fillers.slice(0, Math.max(0, 3 - words.length)).forEach((word) => {
      items.push({ kind: "quiz", word, sentence: sentenceAt(word, index), counted: false, retries: maxRetries });
    });
    return items;
  };
  return [...explain, ...round(1), ...round(2)];
}

function choicesFor(item: Item): string[] {
  const options = [item.word.meaning, ...item.word.distractors];
  // 같은 문제에는 늘 같은 순서가 오도록 단어 글자로 섞는다
  const seed = [...(item.word.id + item.sentence.en)].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return options.map((option, index) => ({ option, key: (seed * (index + 3)) % 17 })).sort((a, b) => a.key - b.key).map(({ option }) => option);
}

type Phase = "recall" | "choose" | "answered";

export function WordSession(props: Props) {
  // 세션을 여는 순간의 단어로 문제를 정한다. 채점으로 단어가 바뀌어도 순서를 다시 만들지 않는다.
  const [queue, setQueue] = useState(() =>
    props.mode === "review" ? reviewQueue(props.words) : learnQueue(props.words, props.fillers),
  );
  const [position, setPosition] = useState(0);
  const [phase, setPhase] = useState<Phase>("recall");
  const [hintShown, setHintShown] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, Grade[]>>({});
  const [finished, setFinished] = useState(false);
  const startedAt = useRef(Date.now());
  const choicesOpenedAt = useRef(0);

  const item = queue[position];
  const quizTotal = queue.length;
  const choices = item ? choicesFor(item) : [];
  const correct = picked !== null && item !== undefined && picked === item.word.meaning;
  // 다음 복습 시점 배지는 r2처럼 답을 낸 뒤 문장 카드에 붙인다. 일정에 세는 복습 문제에만 단다.
  const nextReview =
    phase === "answered" && props.mode === "review" && item?.counted
      ? nextReviewLabel(nextStage(item.word.stage, correct ? (hintShown ? "hinted" : "pass") : "fail"))
      : null;

  function openChoices() {
    choicesOpenedAt.current = Date.now();
    setPhase("choose");
  }

  function answer(choice: string) {
    if (!item || phase !== "choose") return;
    setPicked(choice);
    setPhase("answered");
    const right = choice === item.word.meaning;
    if (!right && item.retries < maxRetries) {
      // 틀린 단어는 다른 문장으로 이번 세션 끝에 다시 묻는다. 같은 날 다시 맞힌 결과는 간격에 세지 않는다.
      setQueue((current) => [...current, retryOf(item)]);
    }
    if (!item.counted) return;
    const grade: Grade = !right ? "fail" : hintShown ? "hinted" : Date.now() - choicesOpenedAt.current < instantMs ? "instant" : "pass";
    setResults((current) => ({ ...current, [item.word.id]: [...(current[item.word.id] ?? []), grade] }));
    if (props.mode === "review") props.onGrade(item.word.id, grade);
  }

  function next() {
    if (position + 1 >= queue.length) {
      setFinished(true);
      return;
    }
    setPosition(position + 1);
    setPhase("recall");
    setHintShown(false);
    setPicked(null);
  }

  function finish() {
    const seconds = Math.round((Date.now() - startedAt.current) / 1000);
    if (props.mode === "review") {
      props.onFinish(seconds, props.words.length);
    } else {
      props.onFinish(
        seconds,
        props.words.map((word) => ({
          word,
          successes: (results[word.id] ?? []).filter((grade) => grade !== "fail").length,
        })),
      );
    }
  }

  if (finished) {
    return <SessionSummary mode={props.mode} words={props.words} results={results} onDone={finish} />;
  }
  if (!item) return null;

  return (
    <div className="relative flex h-full flex-col">
      <SessionTop done={position} total={quizTotal} onClose={props.onClose} />
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={position}
          className={`flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pt-3 ${phase === "answered" ? "pb-[240px]" : "pb-6"}`}
          initial={{ x: 24, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: -24, opacity: 0 }}
          transition={slide}
        >
          {item.kind === "explain" ? (
            <ExplainCard word={item.word} sentence={item.sentence} />
          ) : (
            <QuizCard
              item={item}
              phase={phase}
              hintShown={hintShown}
              choices={choices}
              picked={picked}
              nextReview={nextReview}
              onAnswer={answer}
            />
          )}
        </motion.div>
      </AnimatePresence>

      {item.kind === "explain" && (
        <div className="px-5 pt-3 pb-5">
          <Button onClick={next}>익혔어요</Button>
        </div>
      )}
      {item.kind === "quiz" && phase === "recall" && (
        <div className="flex gap-2 px-5 pt-3 pb-5">
          <Button tone="secondary" onClick={() => setHintShown(true)} disabled={hintShown} className="flex-[0_0_96px]">
            힌트
          </Button>
          <Button onClick={openChoices}>뜻 고르기</Button>
        </div>
      )}

      <ResultBand kind={phase === "answered" ? (correct ? "right" : "wrong") : null} title={correct ? "맞았어요" : "틀렸어요"} onContinue={next}>
        {item.kind === "quiz" && <BandDetail item={item} correct={correct} mode={props.mode} />}
      </ResultBand>
    </div>
  );
}

function ExplainCard({ word, sentence }: { word: Word; sentence: Sentence }) {
  return (
    <>
      <p className="text-[14px] font-medium text-[var(--muted)]">새 단어</p>
      <div className="mt-2 rounded-work bg-[var(--card)] p-5">
        <div className="flex items-center gap-3">
          <h2 className="text-[30px] font-bold tracking-[-0.01em]">{word.word}</h2>
          <SpeakButton text={word.word} label={`${word.word} 듣기`} />
        </div>
        <p className="mt-1 text-[15px] text-[var(--muted)]">{word.pron}</p>
        <p className="mt-4 text-[18px] font-bold">{word.meaning}</p>
        <div className="mt-5 border-t border-[var(--line)] pt-4">
          <p className="text-[17px] leading-[1.6]">
            <MarkedSentence text={sentence.en} />
          </p>
          <p className="mt-1 text-[14px] text-[var(--muted)]">{sentence.ko}</p>
        </div>
      </div>
    </>
  );
}

function QuizCard({
  item,
  phase,
  hintShown,
  choices,
  picked,
  nextReview,
  onAnswer,
}: {
  item: Item;
  phase: Phase;
  hintShown: boolean;
  choices: string[];
  picked: string | null;
  nextReview: string | null;
  onAnswer: (choice: string) => void;
}) {
  return (
    <>
      <h2 className="text-[20px] font-bold tracking-[-0.01em]">표시한 단어의 뜻은?</h2>
      <div className="relative mt-4 flex items-start gap-3 rounded-work bg-[var(--card)] p-4">
        <SpeakButton text={item.sentence.en} label="문장 듣기" />
        <p className="pt-1 text-[18px] leading-[1.6]">
          <MarkedSentence text={item.sentence.en} />
        </p>
        {nextReview && (
          <span className="absolute -top-3.5 right-3">
            <NextReviewBadge label={nextReview} />
          </span>
        )}
      </div>
      {hintShown && <p className="mt-3 px-1 text-[15px] text-[var(--muted)]">{item.sentence.ko}</p>}

      {phase !== "recall" && (
        <ul className="mt-5 space-y-2">
          {choices.map((choice) => {
            const isAnswer = choice === item.word.meaning;
            const state =
              phase === "answered" && isAnswer ? "answer" : phase === "answered" && choice === picked ? "wrong" : "idle";
            return (
              <li key={choice}>
                <button
                  type="button"
                  onClick={() => onAnswer(choice)}
                  disabled={phase === "answered"}
                  data-state={state}
                  className="w-full rounded-work border border-[var(--line)] bg-[var(--card)] px-4 py-3.5 text-left text-[16px] font-medium transition-colors active:bg-[var(--backdrop)] data-[state=answer]:border-[var(--right)] data-[state=answer]:bg-[var(--right-soft)] data-[state=wrong]:border-[var(--wrong)] data-[state=wrong]:bg-[var(--wrong-soft)]"
                >
                  {choice}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

// 틀린 단어를 같은 날 다시 묻는다는 안내. 다시 물을 때는 retryOf가 늘 다른 문장을 고른다.
const retryNotice = "끝에 다른 문장으로 한 번 더 나와요";

function BandDetail({ item, correct, mode }: { item: Item; correct: boolean; mode: "review" | "learn" }) {
  const meaning = (
    <p>
      <span className="font-bold">{item.word.word}</span> {item.word.meaning}
    </p>
  );
  if (!item.counted) {
    const again = !correct && item.retries < maxRetries;
    return (
      <>
        {meaning}
        {mode === "review" && (
          <p className="text-[14px] text-[var(--muted)]">{again ? retryNotice : "복습 날짜는 그대로 내일이에요"}</p>
        )}
        {mode === "learn" && again && <p className="text-[14px] text-[var(--muted)]">{retryNotice}</p>}
      </>
    );
  }
  if (mode === "learn") {
    return (
      <>
        {meaning}
        {!correct && item.word.note && <NoteBox>{item.word.note}</NoteBox>}
      </>
    );
  }
  return (
    <>
      {meaning}
      {!correct && item.word.note && <NoteBox>{item.word.note}</NoteBox>}
      {!correct && <p className="text-[14px] text-[var(--muted)]">{retryNotice}</p>}
    </>
  );
}

function SessionSummary({
  mode,
  words,
  results,
  onDone,
}: {
  mode: "review" | "learn";
  words: Word[];
  results: Record<string, Grade[]>;
  onDone: () => void;
}) {
  const firstTry = words.map((word) => results[word.id]?.[0]);
  const right = firstTry.filter((grade) => grade && grade !== "fail").length;
  return (
    <div className="flex h-full flex-col px-5 pt-10 pb-5">
      <h1 className="text-[28px] font-bold tracking-[-0.02em]">{mode === "review" ? "복습을 마쳤어요" : "새 단어를 익혔어요"}</h1>
      <p className="mt-2 text-[16px] text-[var(--muted)]">
        {mode === "review" ? (
          <>
            처음 답에서 <span className="font-bold text-[var(--ink)] tabular-nums">{words.length}개 중 {right}개</span>를 맞혔어요.
          </>
        ) : (
          <>첫 복습은 내일({addDays(today, 1).slice(5).replace("-", "월 ")}일)이에요.</>
        )}
      </p>
      <ul className="mt-6 divide-y divide-[var(--line)] overflow-y-auto rounded-work bg-[var(--card)]">
        {words.map((word) => {
          const grades = results[word.id] ?? [];
          const first = grades[0];
          const label =
            mode === "learn"
              ? `${grades.filter((grade) => grade !== "fail").length}/2`
              : first === "fail"
                ? "내일 복습"
                : nextReviewLabel(nextStage(word.stage, first ?? "pass"));
          return (
            <li key={word.id} className="flex items-center justify-between px-4 py-3">
              <span className="text-[16px] font-bold">{word.word}</span>
              <span
                className={`text-[14px] font-medium tabular-nums ${first === "fail" ? "text-[var(--wrong)]" : "text-[var(--muted)]"}`}
              >
                {label}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mt-auto pt-4">
        <Button onClick={onDone}>확인</Button>
      </div>
    </div>
  );
}
