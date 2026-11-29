// 가짜 학습 자료. 지문과 예문은 이 완성작을 위해 새로 쓴 글이다.

export const today = "2026-11-29";

export interface Sentence {
  // 목표 단어는 [[ ]]로 감싼다. 화면은 그 부분만 표시한다.
  en: string;
  ko: string;
}

export interface Word {
  id: string;
  word: string;
  // 한글로 적은 발음
  pron: string;
  meaning: string;
  sentences: Sentence[];
  // 뜻 선택지에 섞을 오답 세 개
  distractors: [string, string, string];
  // 자주 헷갈리는 쓰임. 틀렸을 때 노란 칸으로 보여 준다.
  note?: string;
  stage: number;
  due: string;
}

export const words: Word[] = [
  {
    id: "ensure",
    word: "ensure",
    pron: "인슈어",
    meaning: "반드시 ~하게 하다, 보장하다",
    sentences: [
      { en: "Run the tests to [[ensure]] nothing else broke.", ko: "다른 것이 깨지지 않았는지 확실히 하려고 테스트를 돌리세요." },
      { en: "A lock can [[ensure]] that only one job writes the file.", ko: "잠금은 한 작업만 파일을 쓰게 할 수 있습니다." },
      { en: "Please [[ensure]] the door is closed before you leave.", ko: "나가기 전에 문이 닫혔는지 꼭 확인해 주세요." },
    ],
    distractors: ["짐작으로 정하다, 추측하다", "뒤로 미루다, 연기하다", "드러나지 않게 감추다"],
    stage: 2,
    due: today,
  },
  {
    id: "retrieve",
    word: "retrieve",
    pron: "리트리브",
    meaning: "되찾아 오다, 가져오다",
    sentences: [
      { en: "The app [[retrieves]] your saved notes when it starts.", ko: "앱은 시작할 때 저장한 메모를 가져옵니다." },
      { en: "He went back to [[retrieve]] the umbrella he forgot.", ko: "그는 두고 온 우산을 찾으러 돌아갔습니다." },
      { en: "This query [[retrieves]] only the last ten orders.", ko: "이 조회는 마지막 주문 열 건만 가져옵니다." },
    ],
    distractors: ["없애 버리다, 지우다", "잘못을 바로잡다, 고치다", "여럿으로 나누다"],
    stage: 1,
    due: today,
  },
  {
    id: "explicitly",
    word: "explicitly",
    pron: "익스플리시틀리",
    meaning: "분명하게, 명시적으로",
    sentences: [
      { en: "The function must be [[explicitly]] exported to be used elsewhere.", ko: "그 함수는 다른 곳에서 쓰려면 명시적으로 내보내야 합니다." },
      { en: "She [[explicitly]] said the meeting was cancelled.", ko: "그녀는 회의가 취소됐다고 분명하게 말했습니다." },
      { en: "Unless you [[explicitly]] allow it, the camera stays off.", ko: "분명하게 허용하지 않으면 카메라는 꺼진 채로 있습니다." },
    ],
    distractors: ["남몰래, 슬그머니", "대략, 어림잡아", "나중에, 뒤늦게"],
    note: "explicitly는 말이나 코드로 직접 밝힌다는 뜻이에요. 반대말 implicitly는 직접 말하지 않아도 그렇게 되는 경우예요.",
    stage: 3,
    due: today,
  },
  {
    id: "overhead",
    word: "overhead",
    pron: "오버헤드",
    meaning: "추가로 드는 비용이나 부담",
    sentences: [
      { en: "Logging every request adds a small [[overhead]].", ko: "모든 요청을 기록하면 작은 부담이 더해집니다." },
      { en: "Working from home cut the office [[overhead]] in half.", ko: "재택근무로 사무실 유지비가 절반이 됐습니다." },
      { en: "The extra check has almost no [[overhead]].", ko: "추가 검사는 부담이 거의 없습니다." },
    ],
    distractors: ["일이 끝난 최종 결과", "미리 잡아 둔 예상 시간", "가장 중요한 핵심 부분"],
    note: "overhead는 '머리 위'라는 뜻도 있지만, 개발 글에서는 본래 일 말고 따로 드는 비용을 말할 때가 많아요.",
    stage: 2,
    due: today,
  },
  {
    id: "persist",
    word: "persist",
    pron: "퍼시스트",
    meaning: "계속 남아 있다, 유지되다",
    sentences: [
      { en: "Your settings [[persist]] after you close the app.", ko: "앱을 닫아도 설정이 그대로 남아 있습니다." },
      { en: "If the pain [[persists]], see a doctor.", ko: "통증이 계속되면 의사에게 가 보세요." },
      { en: "The data does not [[persist]] once the tab is closed.", ko: "탭을 닫으면 데이터가 남지 않습니다." },
    ],
    distractors: ["말로 설득하다", "흔적 없이 사라지다", "그대로 복사하다"],
    stage: 1,
    due: today,
  },
  {
    id: "trigger",
    word: "trigger",
    pron: "트리거",
    meaning: "일으키다, 작동시키다",
    sentences: [
      { en: "Saving the file [[triggers]] a new build.", ko: "파일을 저장하면 새 빌드가 시작됩니다." },
      { en: "Loud noises can [[trigger]] the alarm.", ko: "큰 소리가 경보를 울리게 할 수 있습니다." },
      { en: "What [[triggered]] the error this time?", ko: "이번에는 무엇이 오류를 일으켰나요?" },
    ],
    distractors: ["미리 막다, 방지하다", "가만히 기다리다", "크기를 줄이다"],
    stage: 4,
    due: today,
  },
  {
    id: "whereas",
    word: "whereas",
    pron: "웨어애즈",
    meaning: "~인 반면에",
    sentences: [
      { en: "The old phone took a day to charge, [[whereas]] the new one takes an hour.", ko: "예전 휴대폰은 충전에 하루가 걸렸지만 새것은 한 시간이면 됩니다." },
      { en: "Tea is cheap here, [[whereas]] coffee is expensive.", ko: "이곳에서 차는 싼 반면 커피는 비쌉니다." },
      { en: "Arrays keep order, [[whereas]] sets do not.", ko: "배열은 순서를 지키지만 집합은 그렇지 않습니다." },
    ],
    distractors: ["~하는 동안 내내", "~이기 때문에", "~하자마자 곧"],
    note: "whereas는 두 가지를 맞대어 다른 점을 말해요. while도 같은 뜻으로 쓰이지만 while은 '~하는 동안'일 때도 있어요.",
    stage: 2,
    due: today,
  },
  {
    id: "deprecated",
    word: "deprecated",
    pron: "데프리케이티드",
    meaning: "더 이상 쓰지 않기를 권하는",
    sentences: [
      { en: "This option is [[deprecated]] and will be removed next year.", ko: "이 옵션은 더 이상 권장하지 않으며 내년에 없어집니다." },
      { en: "Avoid [[deprecated]] methods in new code.", ko: "새 코드에서는 사용 중단 예정인 메서드를 피하세요." },
      { en: "The old login page is [[deprecated]], so please use the new one.", ko: "예전 로그인 화면은 더 이상 권장하지 않으니 새 화면을 쓰세요." },
    ],
    distractors: ["새로 추가된, 최신의", "가장 빠르게 동작하는", "비밀로 감춰 둔"],
    stage: 1,
    due: today,
  },
  {
    id: "assume",
    word: "assume",
    pron: "어숨",
    meaning: "사실이라고 여기다, 가정하다",
    sentences: [
      { en: "Don't [[assume]] the input is always valid.", ko: "입력이 항상 올바르다고 여기지 마세요." },
      { en: "I [[assumed]] you had already left.", ko: "당신이 이미 떠난 줄 알았어요." },
    ],
    distractors: ["확인하다", "거절하다", "모으다"],
    stage: 3,
    due: "2026-12-02",
  },
  {
    id: "redundant",
    word: "redundant",
    pron: "리던던트",
    meaning: "불필요하게 겹치는",
    sentences: [
      { en: "Remove the [[redundant]] check at the end.", ko: "끝에 겹치는 검사를 빼세요." },
      { en: "Two copies of the same backup feel [[redundant]].", ko: "같은 백업을 두 벌 두는 건 불필요해 보입니다." },
    ],
    distractors: ["꼭 필요한", "오래된", "숨겨진"],
    stage: 5,
    due: "2026-12-20",
  },
  {
    id: "concise",
    word: "concise",
    pron: "컨사이스",
    meaning: "간결한",
    sentences: [{ en: "Keep the commit message [[concise]].", ko: "커밋 메시지를 간결하게 쓰세요." }],
    distractors: ["정확한", "지루한", "공손한"],
    stage: 6,
    due: "2026-10-30",
  },
];

export interface GlossaryEntry {
  meaning: string;
  pron: string;
}

export interface Question {
  id: string;
  kind: "요지" | "세부" | "추론" | "문장 구조";
  prompt: string;
  // 문장 구조 문제처럼 지문 한 문장을 보여 줄 때
  quote?: string;
  choices: string[];
  answer: number;
  // 정답의 근거가 되는 지문 문장
  evidence: string;
  explain: string;
}

export interface Passage {
  id: string;
  topic: string;
  title: string;
  text: string;
  glossary: Record<string, GlossaryEntry>;
  questions: Question[];
}

export const passage: Passage = {
  id: "cookie-rules",
  topic: "웹과 쿠키",
  title: "Which cookies go with a request",
  text: "When a page sends a request, the browser has to decide which cookies to attach. It first compares the request's domain with each cookie's Domain attribute. A cookie set without that attribute is sent only to the exact host that created it, whereas a cookie with the attribute is also shared with subdomains. The Path attribute narrows the choice further. Finally, a cookie marked Secure is never attached to a plain HTTP request, which keeps it from being exposed on networks that anyone can read.",
  glossary: {
    when: { meaning: "~할 때", pron: "웬" },
    a: { meaning: "하나의 (가리키는 대상이 정해지지 않은)", pron: "어" },
    page: { meaning: "웹 페이지", pron: "페이지" },
    sends: { meaning: "보내다 (send의 3인칭 단수형)", pron: "센즈" },
    request: { meaning: "요청", pron: "리퀘스트" },
    "request's": { meaning: "요청의", pron: "리퀘스츠" },
    the: { meaning: "그 (가리키는 대상이 정해진)", pron: "더" },
    browser: { meaning: "브라우저", pron: "브라우저" },
    has: { meaning: "has to: ~해야 한다", pron: "해즈" },
    to: { meaning: "~하기 위해, ~로", pron: "투" },
    decide: { meaning: "정하다, 결정하다", pron: "디사이드" },
    which: { meaning: "어느, 어떤 / 앞 내용을 받아 '그것은'", pron: "위치" },
    cookies: { meaning: "쿠키들 (브라우저가 사이트별로 저장하는 작은 데이터)", pron: "쿠키즈" },
    cookie: { meaning: "쿠키", pron: "쿠키" },
    "cookie's": { meaning: "쿠키의", pron: "쿠키즈" },
    attach: { meaning: "붙이다, 첨부하다", pron: "어태치" },
    attached: { meaning: "붙은, 첨부된 (attach의 과거분사)", pron: "어태치트" },
    it: { meaning: "그것 (여기서는 브라우저 또는 쿠키)", pron: "잇" },
    first: { meaning: "먼저, 처음에", pron: "퍼스트" },
    compares: { meaning: "비교하다 (compare의 3인칭 단수형)", pron: "컴페어즈" },
    domain: { meaning: "도메인 (사이트 주소의 이름 부분)", pron: "도메인" },
    with: { meaning: "~와, ~을 가진", pron: "위드" },
    each: { meaning: "각각의", pron: "이치" },
    attribute: { meaning: "속성", pron: "애트리뷰트" },
    set: { meaning: "설정된, 만들어진", pron: "셋" },
    without: { meaning: "~ 없이", pron: "위드아웃" },
    that: { meaning: "그 / ~하는 (앞 명사를 꾸미는 말)", pron: "댓" },
    is: { meaning: "~이다, ~되다", pron: "이즈" },
    sent: { meaning: "보내진 (send의 과거분사)", pron: "센트" },
    only: { meaning: "오직, ~만", pron: "온리" },
    exact: { meaning: "정확한, 바로 그", pron: "이그잭트" },
    host: { meaning: "호스트 (요청을 받는 서버 주소)", pron: "호스트" },
    created: { meaning: "만들었다 (create의 과거형)", pron: "크리에이티드" },
    whereas: { meaning: "~인 반면에", pron: "웨어애즈" },
    also: { meaning: "~도, 또한", pron: "올소" },
    shared: { meaning: "공유되는 (share의 과거분사)", pron: "셰어드" },
    subdomains: { meaning: "하위 도메인들", pron: "서브도메인즈" },
    path: { meaning: "경로", pron: "패스" },
    narrows: { meaning: "좁히다 (narrow의 3인칭 단수형)", pron: "내로즈" },
    choice: { meaning: "선택, 고를 범위", pron: "초이스" },
    further: { meaning: "더, 한층 더", pron: "퍼더" },
    finally: { meaning: "마지막으로", pron: "파이널리" },
    marked: { meaning: "표시된 (mark의 과거분사)", pron: "마크트" },
    secure: { meaning: "Secure: 보안 연결에서만 보내라는 쿠키 표시", pron: "시큐어" },
    never: { meaning: "절대 ~않다", pron: "네버" },
    plain: { meaning: "평범한, 암호화하지 않은", pron: "플레인" },
    http: { meaning: "HTTP (암호화하지 않은 웹 연결)", pron: "에이치티티피" },
    keeps: { meaning: "keep A from B: A가 B하지 않게 막다", pron: "킵스" },
    from: { meaning: "~로부터", pron: "프롬" },
    being: { meaning: "~되는 것 (수동의 -ing)", pron: "비잉" },
    exposed: { meaning: "드러난, 노출된", pron: "익스포즈드" },
    on: { meaning: "~ 위에서, ~에서", pron: "온" },
    networks: { meaning: "네트워크들", pron: "네트워크스" },
    anyone: { meaning: "누구나", pron: "애니원" },
    can: { meaning: "~할 수 있다", pron: "캔" },
    read: { meaning: "읽다", pron: "리드" },
  },
  questions: [
    {
      id: "gist",
      kind: "요지",
      prompt: "이 글이 주로 설명하는 것은?",
      choices: ["브라우저가 요청에 붙일 쿠키를 고르는 기준", "서버에서 쿠키를 만드는 코드 작성법", "HTTP와 HTTPS의 속도 차이"],
      answer: 0,
      evidence: "the browser has to decide which cookies to attach.",
      explain: "첫 문장이 주제를 밝히고, 이어지는 문장들이 Domain, Path, Secure 순서로 고르는 기준을 설명해요.",
    },
    {
      id: "detail",
      kind: "세부",
      prompt: "Domain 속성 없이 만든 쿠키는 어디로 보내지나요?",
      choices: ["모든 하위 도메인", "쿠키를 만든 바로 그 호스트", "어떤 요청에도 보내지 않음"],
      answer: 1,
      evidence: "A cookie set without that attribute is sent only to the exact host that created it",
      explain: "only to the exact host는 '바로 그 호스트에만'이에요. 하위 도메인과 공유되는 건 속성이 있는 쿠키예요.",
    },
    {
      id: "inference",
      kind: "추론",
      prompt: "Secure 쿠키를 가진 사이트에 http:// 주소로 요청하면 그 쿠키는?",
      choices: ["암호화되어 함께 보내진다", "브라우저가 지운다", "요청에 붙지 않는다"],
      answer: 2,
      evidence: "a cookie marked Secure is never attached to a plain HTTP request",
      explain: "never attached는 '절대 붙지 않는다'예요. 쿠키를 지운다는 말은 지문에 없어요.",
    },
    {
      id: "structure",
      kind: "문장 구조",
      prompt: "쉼표 뒤의 which가 받는 것은?",
      quote: "a cookie marked Secure is never attached to a plain HTTP request, [[which]] keeps it from being exposed",
      choices: ["a plain HTTP request", "Secure 쿠키를 일반 HTTP 요청에 붙이지 않는 것", "networks"],
      answer: 1,
      evidence: "which keeps it from being exposed on networks that anyone can read.",
      explain: "쉼표 뒤의 which는 바로 앞 명사가 아니라 앞 절 전체를 받을 수 있어요. 노출을 막는 것은 요청이 아니라 '붙이지 않는 일'이에요.",
    },
  ],
};

// 지난 6일의 활동. 오늘 칸은 학습을 마치면 채운다.
export interface DayActivity {
  date: string;
  reviewed: number;
  passages: number;
  minutes: number;
}

export const pastWeek: DayActivity[] = [
  { date: "2026-11-23", reviewed: 9, passages: 1, minutes: 24 },
  { date: "2026-11-24", reviewed: 12, passages: 1, minutes: 28 },
  { date: "2026-11-25", reviewed: 6, passages: 0, minutes: 11 },
  { date: "2026-11-26", reviewed: 10, passages: 1, minutes: 26 },
  { date: "2026-11-27", reviewed: 8, passages: 1, minutes: 22 },
  { date: "2026-11-28", reviewed: 11, passages: 1, minutes: 27 },
];

// 이번 달에 공부한 날. 11월 16일을 쉬어서 연속은 17일부터 센다.
export const studiedDays: string[] = [
  "2026-11-02", "2026-11-03", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-09", "2026-11-10",
  "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15", "2026-11-17", "2026-11-18",
  "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25",
  "2026-11-26", "2026-11-27", "2026-11-28",
];

// 이번 달 이전까지 공부한 날 수
export const studiedBeforeThisMonth = 31;
