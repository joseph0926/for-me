import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";

import { today, type Sentence, type Word } from "../data";
import { band, rise, slide } from "../motion";
import { addDays, instantMs, nextReviewLabel, nextStage, type Grade } from "../schedule";
import {
  Button,
  ChoiceButton,
  CloseConfirm,
  MarkedSentence,
  NextReviewBadge,
  NoteBox,
  ResultBand,
  SessionTop,
  SpeakButton,
  type ChoiceState,
} from "../ui";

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
  const [initialQueue] = useState(() =>
    props.mode === "review" ? reviewQueue(props.words) : learnQueue(props.words, props.fillers),
  );
  const [queue, setQueue] = useState(initialQueue);
  const [position, setPosition] = useState(0);
  const [phase, setPhase] = useState<Phase>("recall");
  const [hintShown, setHintShown] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, Grade[]>>({});
  const [finished, setFinished] = useState(false);
  const [confirmingClose, setConfirmingClose] = useState(false);
  const startedAt = useRef(Date.now());
  const choicesOpenedAt = useRef(0);

  const item = queue[position];
  // 진행 막대의 전체 수는 처음 문제 수로 고정한다. 틀려서 끝에 붙은 문제는 막대를 채운 뒤 "다시 n/m"으로 따로 센다.
  const baseTotal = initialQueue.length;
  const inRetry = position >= baseTotal;
  const retryLabel = inRetry ? `다시 ${position - baseTotal + 1}/${queue.length - baseTotal}` : undefined;
  const pendingRetries = queue.length - Math.max(position + (phase === "answered" ? 1 : 0), baseTotal);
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

  // 아직 아무것도 답하지 않았으면 잃을 것이 없으니 묻지 않고 닫는다
  function requestClose() {
    const started = position > 0 || phase !== "recall";
    if (started) setConfirmingClose(true);
    else props.onClose();
  }

  function closeDetail(): string {
    if (props.mode === "learn") return "지금 그만하면 이번에 익힌 단어는 저장되지 않아요. 단어장에 넣은 단어는 그대로 남아요.";
    const answered = Object.keys(results).length;
    const retryLine = pendingRetries > 0 ? " 틀려서 다시 물을 단어는 내일 복습으로 넘어가요." : "";
    return `답한 단어 ${answered}개는 저장됐어요. 남은 단어는 홈에 그대로 남아요.${retryLine}`;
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
      <SessionTop done={inRetry ? baseTotal : position} total={baseTotal} label={retryLabel} onClose={requestClose} />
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
        {item.kind === "quiz" && <BandDetail item={item} correct={correct} hinted={hintShown} mode={props.mode} />}
      </ResultBand>

      <CloseConfirm
        open={confirmingClose}
        title={props.mode === "review" ? "복습을 그만할까요?" : "새 단어 익히기를 그만할까요?"}
        detail={confirmingClose ? closeDetail() : ""}
        onStay={() => setConfirmingClose(false)}
        onLeave={props.onClose}
      />
    </div>
  );
}

// 힌트는 답을 알려 주지 않고 같은 단어가 쓰인 다른 영어 예문으로 문맥을 하나 더 준다
function hintSentence(item: Item): Sentence {
  return item.word.sentences.find((sentence) => sentence !== item.sentence) ?? item.sentence;
}

function ExplainCard({ word, sentence }: { word: Word; sentence: Sentence }) {
  return (
    <>
      {/* 상자 없이 글자 크기와 여백으로 단어, 뜻, 예문을 나눈다(r9 사전 카드의 큰 단어 아래 발음) */}
      <p className="text-[14px] font-medium text-[var(--muted)]">새 단어</p>
      <div className="mt-3 flex items-center gap-3">
        <h2 className="text-[40px] leading-none font-bold tracking-[-0.02em]">{word.word}</h2>
        <SpeakButton text={word.word} label={`${word.word} 듣기`} />
      </div>
      <p className="mt-2 text-[15px] text-[var(--muted)]">{word.pron}</p>
      <p className="mt-6 text-[22px] font-bold tracking-[-0.01em]">{word.meaning}</p>
      <div className="mt-8">
        <p className="text-[19px] leading-[1.6]">
          <MarkedSentence text={sentence.en} />
        </p>
        <p className="mt-2 text-[15px] text-[var(--muted)]">{sentence.ko}</p>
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
      <h2 className="text-[15px] font-bold text-[var(--muted)]">표시한 단어의 뜻은?</h2>
      {/* 상자 없이 문장을 크게 바탕 위에 둔다. 목표 단어에는 형광펜이 그어진다 */}
      <p className="mt-3 text-[24px] leading-[1.5] font-medium tracking-[-0.01em]">
        <MarkedSentence text={item.sentence.en} />
      </p>
      <div className="mt-4 flex items-center gap-2">
        <SpeakButton text={item.sentence.en} label="문장 듣기" />
        {/* r2처럼 답을 낸 뒤 문장에 붙는 다음 복습 배지 */}
        <AnimatePresence>
          {nextReview && (
            <motion.span initial={{ x: -8, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={band}>
              <NextReviewBadge label={nextReview} />
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {hintShown && (
          // 다른 예문은 상자 대신 왼쪽 선 하나로 본문과 구분한다
          <motion.div
            className="mt-5 border-l-[3px] border-[var(--line)] pl-4"
            initial={{ y: 8, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={rise}
          >
            <p className="text-[13px] font-bold text-[var(--muted)]">다른 예문</p>
            <p className="mt-1 text-[17px] leading-[1.6]">
              <MarkedSentence text={hintSentence(item).en} />
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {phase !== "recall" && (
        <ul className="mt-6 space-y-2">
          {choices.map((choice, index) => {
            const isAnswer = choice === item.word.meaning;
            const state: ChoiceState =
              phase === "answered" && isAnswer ? "answer" : phase === "answered" && choice === picked ? "wrong" : "idle";
            return (
              <li key={choice}>
                <ChoiceButton index={index} state={state} disabled={phase === "answered"} onClick={() => onAnswer(choice)}>
                  {choice}
                </ChoiceButton>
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

// 힌트를 보고 맞히면 간격을 올리지 않는다(schedule.ts의 hinted). 맞았다는 띠에 그 이유를 함께 적는다.
const hintedNotice = "힌트를 봐서 복습 간격은 그대로예요";

function BandDetail({
  item,
  correct,
  hinted,
  mode,
}: {
  item: Item;
  correct: boolean;
  hinted: boolean;
  mode: "review" | "learn";
}) {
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
      {correct && hinted && <p className="text-[14px] text-[var(--muted)]">{hintedNotice}</p>}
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
      <ul className="mt-6 divide-y divide-[var(--line)] overflow-y-auto border-y border-[var(--line)]">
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
            <li key={word.id} className="flex items-center justify-between px-1 py-3.5">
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
