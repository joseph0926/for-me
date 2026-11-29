// 학습 상태. 단어의 복습 단계, 지문에서 고른 단어, 오늘 한 일을 한곳에서 바꾼다.
import { passage, pastWeek, studiedBeforeThisMonth, studiedDays, today, words as seedWords, type Sentence, type Word } from "./data";
import { addDays, daysUntilNext, nextStage, type Grade } from "./schedule";

export interface TodayLog {
  reviewed: number;
  passages: number;
  seconds: number;
  readingScore: number | null;
}

export interface StudyState {
  words: Word[];
  // 지문에서 단어장에 넣은 단어. 새 단어 익히기를 마치면 words로 옮긴다.
  picked: string[];
  reviewDone: boolean;
  learnDone: boolean;
  log: TodayLog;
}

export const initialState: StudyState = {
  words: seedWords,
  picked: [],
  reviewDone: false,
  learnDone: false,
  log: { reviewed: 0, passages: 0, seconds: 0, readingScore: null },
};

export type StudyAction =
  | { type: "graded"; wordId: string; grade: Grade }
  | { type: "reviewFinished"; seconds: number; count: number }
  | { type: "togglePick"; token: string }
  | { type: "readingFinished"; seconds: number; score: number }
  | { type: "learnFinished"; seconds: number; learned: Word[] };

export function studyReducer(state: StudyState, action: StudyAction): StudyState {
  switch (action.type) {
    case "graded":
      return {
        ...state,
        words: state.words.map((word) => {
          if (word.id !== action.wordId) return word;
          const stage = nextStage(word.stage, action.grade);
          const days = daysUntilNext(stage);
          return { ...word, stage, due: days === null ? word.due : addDays(today, days) };
        }),
      };
    case "reviewFinished":
      return {
        ...state,
        reviewDone: true,
        log: { ...state.log, reviewed: state.log.reviewed + action.count, seconds: state.log.seconds + action.seconds },
      };
    case "togglePick": {
      const picked = state.picked.includes(action.token)
        ? state.picked.filter((token) => token !== action.token)
        : [...state.picked, action.token];
      return { ...state, picked };
    }
    case "readingFinished":
      return {
        ...state,
        log: {
          ...state.log,
          passages: state.log.passages + 1,
          seconds: state.log.seconds + action.seconds,
          readingScore: action.score,
        },
      };
    case "learnFinished": {
      const learnedTokens = action.learned.map((word) => word.word);
      const picked = state.picked.filter((token) => !learnedTokens.includes(token));
      return {
        ...state,
        learnDone: picked.length === 0,
        picked,
        words: [...state.words, ...action.learned],
        log: { ...state.log, seconds: state.log.seconds + action.seconds },
      };
    }
  }
}

export function dueWords(state: StudyState): Word[] {
  return state.words.filter((word) => word.stage > 0 && word.stage < 6 && word.due <= today);
}

export function studiedToday(state: StudyState): boolean {
  return state.reviewDone || state.log.passages > 0 || state.learnDone;
}

export function streakDays(state: StudyState): number {
  const days = new Set(studiedDays);
  if (studiedToday(state)) days.add(today);
  let count = 0;
  let cursor = days.has(today) ? today : addDays(today, -1);
  while (days.has(cursor)) {
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}

export function totalStudiedDays(state: StudyState): number {
  return studiedBeforeThisMonth + studiedDays.length + (studiedToday(state) ? 1 : 0);
}

export function weekActivity(state: StudyState) {
  const minutes = Math.ceil(state.log.seconds / 60);
  return [...pastWeek, { date: today, reviewed: state.log.reviewed, passages: state.log.passages, minutes }];
}

// 지문의 낱말을 단어장 단어로 바꾼다. 실제 앱에서는 개발 중에 AI가 예문과 오답을 미리 만들어 둔다.
// 이 완성작은 지문 속 문장과 다른 낱말의 뜻으로 대신한다.
const extraSentences: Record<string, Sentence[]> = {
  attach: [
    { en: "Remember to [[attach]] the file to the email.", ko: "메일에 파일을 첨부하는 걸 잊지 마세요." },
    { en: "You can [[attach]] a label to each box.", ko: "상자마다 이름표를 붙일 수 있습니다." },
  ],
  narrows: [
    { en: "Adding a date [[narrows]] the search results.", ko: "날짜를 더하면 검색 결과가 좁혀집니다." },
    { en: "The road [[narrows]] near the bridge.", ko: "다리 근처에서 길이 좁아집니다." },
  ],
  exposed: [
    { en: "The key was [[exposed]] in a public log.", ko: "그 키가 공개 로그에 드러났습니다." },
    { en: "Plants [[exposed]] to too much sun dry out.", ko: "햇빛에 너무 노출된 식물은 마릅니다." },
  ],
  exact: [
    { en: "I need the [[exact]] time of the error.", ko: "오류가 난 정확한 시각이 필요해요." },
    { en: "That is the [[exact]] spot where we met.", ko: "거기가 우리가 만난 바로 그 자리예요." },
  ],
  further: [
    { en: "Let's discuss this [[further]] tomorrow.", ko: "이건 내일 더 이야기해요." },
    { en: "The filter reduces the list [[further]].", ko: "필터가 목록을 한층 더 줄입니다." },
  ],
  compares: [
    { en: "The tool [[compares]] two files line by line.", ko: "그 도구는 두 파일을 줄마다 비교합니다." },
    { en: "She [[compares]] prices before buying.", ko: "그녀는 사기 전에 가격을 비교합니다." },
  ],
};

export function passageTokens(text: string): string[] {
  return text.split(/(\s+)/);
}

export function normalizeToken(token: string): string {
  return token.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, "");
}

function passageSentenceWith(token: string): Sentence {
  const sentences = passage.text.split(/(?<=\.)\s+/);
  const found = sentences.find((sentence) => passageTokens(sentence).some((part) => normalizeToken(part) === token)) ?? sentences[0];
  const marked = passageTokens(found)
    .map((part) => (normalizeToken(part) === token ? part.replace(/([A-Za-z']+)/, "[[$1]]") : part))
    .join("");
  return { en: marked, ko: "지문의 문장" };
}

export function wordFromPassage(token: string): Word {
  const entry = passage.glossary[token];
  const others = Object.entries(passage.glossary)
    .filter(([key, value]) => key !== token && value.meaning.length > 2 && !value.meaning.startsWith(entry.meaning.slice(0, 2)))
    .map(([, value]) => value.meaning);
  // 같은 단어에는 늘 같은 오답이 오도록 글자 코드로 고른다
  const seed = [...token].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const distractors = [0, 1, 2].map((offset) => others[(seed + offset * 7) % others.length]) as [string, string, string];
  return {
    id: `picked-${token}`,
    word: token,
    pron: entry.pron,
    meaning: entry.meaning,
    sentences: [passageSentenceWith(token), ...(extraSentences[token] ?? [])],
    distractors,
    stage: 0,
    due: today,
  };
}
