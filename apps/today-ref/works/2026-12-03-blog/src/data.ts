// 가상의 개인 블로그 "고침표". 글쓴이, 출판사, 글은 모두 지어낸 것이다.
// 오늘 날짜를 고정해 "며칠 전" 표시가 언제 열어도 같게 한다.
export const today = "2026-12-03";

export const writer = {
  name: "한서윤",
  intro: "은 책을 만들고, 만든 책보다 오래 문장을 고칩니다.",
  role: "작은 출판사 모퉁이를 꾸리는 편집자",
  note: "여기에는 다 고치지 못한 글도 함께 둡니다. 글마다 몇 번 고쳤는지 표시해 두었습니다.",
};

export const topics = [
  { id: "writing", label: "글쓰기" },
  { id: "making", label: "책 만들기" },
  { id: "town", label: "동네" },
] as const;
export type TopicId = (typeof topics)[number]["id"];

// 고친 정도는 출판 교정 단계에서 빌린 이름이다. 숫자가 클수록 더 고친 글이다.
export const stages = [
  { id: 1, label: "초교", hint: "처음 펼친 생각" },
  { id: 2, label: "재교", hint: "한 번 고친 글" },
  { id: 3, label: "교료", hint: "더 고치지 않을 글" },
] as const;
export type Stage = (typeof stages)[number]["id"];

export const kinds = [
  { id: "essay", label: "에세이" },
  { id: "memo", label: "메모" },
  { id: "series", label: "연재" },
] as const;
export type Kind = (typeof kinds)[number]["id"];

export type Block =
  | { t: "p"; text: string }
  | { t: "h2"; id: string; text: string }
  | { t: "h3"; id: string; text: string }
  | { t: "quote"; text: string; by?: string }
  | { t: "revision" };

export type Post = {
  id: string;
  kind: Kind;
  stage: Stage;
  topic: TopicId;
  title: string;
  sub: string;
  written: string;
  revised: string;
  likes: number;
  series?: { name: string; no: number; ongoing: boolean };
  blocks: Block[];
};

// 본문 안 조작 상자: 한 문장이 교정 단계마다 어떻게 바뀌었는지. 각 조각은 직전 단계와 비교한 것이다.
export type Seg = { s: string; k?: "del" | "ins" };
export const revisionSteps: { stage: Stage; segs: Seg[] }[] = [
  {
    stage: 1,
    segs: [
      {
        s: "나는 그날 아침에 원고를 다시 읽으면서 내가 쓴 문장이 사실은 내가 하고 싶었던 말과 조금 다르다는 것을 알게 되었다.",
      },
    ],
  },
  {
    stage: 2,
    segs: [
      { s: "나는 그날 아침에", k: "del" },
      { s: "그날 아침", k: "ins" },
      { s: " 원고를 다시 읽으면서 " },
      {
        s: "내가 쓴 문장이 사실은 내가 하고 싶었던 말과 조금 다르다는 것을 알게 되었다.",
        k: "del",
      },
      { s: "알았다. 내 문장은 내 말과 조금 달랐다.", k: "ins" },
    ],
  },
  {
    stage: 3,
    segs: [
      { s: "그날 아침 원고를 다시 " },
      { s: "읽으면서 알았다.", k: "del" },
      { s: "읽다 알았다.", k: "ins" },
      { s: " 내 문장은 " },
      { s: "내 말과 조금 달랐다.", k: "del" },
      { s: "내 말보다 반 걸음 앞서 있었다.", k: "ins" },
    ],
  },
];

export const posts: Post[] = [
  {
    id: "three-times",
    kind: "essay",
    stage: 3,
    topic: "writing",
    title: "한 문장을 세 번 고치는 이유",
    sub: "처음 쓴 문장은 내 생각이 아니라 내 생각에 가까운 무엇이다",
    written: "2026-06-02",
    revised: "2026-11-20",
    likes: 184,
    blocks: [
      {
        t: "p",
        text: "편집 일을 시작하고 처음 배운 것은 고치는 횟수를 정해 두는 일이었다. 선배는 원고를 받으면 세 번만 고치라고 했다. 네 번째부터는 문장이 좋아지는 게 아니라 내 버릇을 닮아 간다고.",
      },
      {
        t: "p",
        text: "그 말을 십 년째 내 글에도 쓴다. 이 블로그의 글 옆에 붙은 초교, 재교, 교료라는 표시가 그 흔적이다. 아직 한 번도 고치지 않은 글은 초교, 한 번 고친 글은 재교, 더는 손대지 않기로 한 글은 교료다.",
      },
      { t: "h2", id: "first", text: "첫 번째: 말하고 싶은 것을 찾는다" },
      {
        t: "p",
        text: "초교에서는 문장을 다듬지 않는다. 대신 문장마다 이게 정말 하고 싶은 말인지 묻는다. 대부분의 첫 문장은 하고 싶은 말 근처를 맴돈다. 생각이 정리되기 전에 손이 먼저 움직였기 때문이다.",
      },
      {
        t: "p",
        text: "아래 상자는 실제로 고친 문장 하나다. 단계를 바꾸면 그때의 문장이 나오고, 고친 자국을 켜면 무엇을 지우고 무엇을 넣었는지 보인다.",
      },
      { t: "revision" },
      { t: "h2", id: "second", text: "두 번째: 덜어 낸다" },
      {
        t: "p",
        text: "재교는 빼는 단계다. 주어가 반복되면 하나를 지우고, '것을 알게 되었다'처럼 돌아가는 말은 동사 하나로 줄인다. 이 단계에서 문장은 보통 삼분의 일쯤 짧아진다.",
      },
      { t: "h3", id: "second-rule", text: "빼도 뜻이 그대로면 뺀다" },
      {
        t: "p",
        text: "기준은 하나다. 지운 뒤에 다시 읽어서 뜻이 그대로면 그 말은 원래 없어도 되는 말이었다. 뜻이 흐려지면 되살린다. 망설여지면 일단 지우고 하루 뒤에 다시 본다.",
      },
      { t: "h2", id: "third", text: "세 번째: 소리 내어 읽는다" },
      {
        t: "p",
        text: "교료 전에는 꼭 소리 내어 읽는다. 눈으로 읽을 때는 괜찮던 문장이 입으로 읽으면 숨이 찬다. 숨이 차는 자리에서 문장을 끊는다.",
      },
      {
        t: "quote",
        text: "고친다는 건 결국 처음의 나를 덜 믿는 일이다. 그래서 세 번이면 충분하다. 그보다 더 믿지 않으면 아무것도 쓸 수 없다.",
        by: "수첩, 2019년 봄",
      },
      { t: "h2", id: "after", text: "교료 뒤에 남는 것" },
      {
        t: "p",
        text: "교료라고 적은 글도 가끔 다시 열어 본다. 고치지는 않는다. 그때의 내가 어디서 멈췄는지 보는 것만으로 다음 글을 언제 멈출지 알게 된다.",
      },
    ],
  },
  {
    id: "corner-log-3",
    kind: "series",
    stage: 2,
    topic: "making",
    title: "인쇄 감리 날, 종이가 먼저 말했다",
    sub: "모니터에서 고른 색은 종이 위에서 한 단계 어두워진다",
    written: "2026-11-24",
    revised: "2026-12-01",
    likes: 96,
    series: { name: "작은 출판사 일지", no: 3, ongoing: true },
    blocks: [
      {
        t: "p",
        text: "세 번째 책의 인쇄 감리를 다녀왔다. 감리는 인쇄기가 돌기 시작할 때 첫 장을 받아 색을 확인하는 일이다. 출판사를 연 뒤로 가장 긴장되는 하루다.",
      },
      { t: "h2", id: "morning", text: "아침 일곱 시의 인쇄소" },
      {
        t: "p",
        text: "인쇄소는 생각보다 조용했다. 기계가 예열되는 동안 기장님이 종이 묶음을 넘기며 결을 확인했다. 같은 종이라도 들어온 날에 따라 습기를 머금은 정도가 다르다고 했다.",
      },
      {
        t: "p",
        text: "첫 장이 나왔을 때 표지의 초록이 모니터에서 본 것보다 확실히 어두웠다. 코팅하지 않은 종이는 잉크를 더 먹는다. 알고 있었지만 눈으로 보니 달랐다.",
      },
      { t: "h2", id: "choice", text: "고칠 것인가, 둘 것인가" },
      {
        t: "p",
        text: "잉크 양을 줄이면 초록은 밝아지지만 제목 글자가 함께 흐려진다. 둘 중 하나를 골라야 했다. 나는 글자를 골랐다. 책은 결국 읽는 물건이니까.",
      },
      {
        t: "quote",
        text: "색은 다음 쇄에서 고칠 수 있지만 흐린 제목은 그 쇄 내내 흐립니다.",
        by: "기장님",
      },
      { t: "h2", id: "next", text: "다음 화에서" },
      {
        t: "p",
        text: "제본소에 간 이야기를 쓸 예정이다. 실로 엮는 사철 제본과 풀로 붙이는 무선 제본 사이에서 아직 고민하고 있다.",
      },
    ],
  },
  {
    id: "corner-log-2",
    kind: "series",
    stage: 3,
    topic: "making",
    title: "첫 해 장부를 덮으며",
    sub: "책 두 권, 반품 열한 부, 그리고 생각보다 많은 우편 요금",
    written: "2026-10-12",
    revised: "2026-10-30",
    likes: 141,
    series: { name: "작은 출판사 일지", no: 2, ongoing: true },
    blocks: [
      {
        t: "p",
        text: "출판사를 연 지 일 년이 지났다. 장부를 정리하다 보니 가장 큰 지출은 인쇄비가 아니라 우편 요금이었다. 책방 한 곳에 다섯 권씩 보내다 보니 그렇게 됐다.",
      },
      { t: "h2", id: "numbers", text: "숫자로 본 첫 해" },
      {
        t: "p",
        text: "책 두 권을 냈고 합쳐서 천이백 부를 찍었다. 그중 구백 부가 나갔고 열한 부가 돌아왔다. 돌아온 책은 모서리가 눌려 있었다. 그 책들은 사무실 책장에 꽂아 두고 손님에게 선물한다.",
      },
      { t: "h2", id: "lesson", text: "배운 것 하나" },
      {
        t: "p",
        text: "책방마다 손님이 다르다. 같은 책도 어떤 곳에서는 일주일 만에 다 나가고 어떤 곳에서는 석 달 동안 한 권도 안 나간다. 이제는 책을 보내기 전에 그 책방의 매대를 먼저 보러 간다.",
      },
    ],
  },
  {
    id: "corner-log-1",
    kind: "series",
    stage: 3,
    topic: "making",
    title: "모퉁이라는 이름",
    sub: "골목 모퉁이에서 시작한 출판사라서",
    written: "2026-09-03",
    revised: "2026-09-20",
    likes: 122,
    series: { name: "작은 출판사 일지", no: 1, ongoing: true },
    blocks: [
      {
        t: "p",
        text: "출판사 이름을 정하는 데 석 달이 걸렸다. 후보는 스무 개쯤 있었지만 다 누군가 쓰고 있었다. 결국 사무실 창밖에 보이는 골목 모퉁이를 이름으로 삼았다.",
      },
      { t: "h2", id: "why", text: "왜 모퉁이인가" },
      {
        t: "p",
        text: "모퉁이는 돌기 전까지 무엇이 있는지 모르는 자리다. 내가 내고 싶은 책도 그랬으면 했다. 펼치기 전에는 짐작하기 어렵고, 펼친 뒤에는 오래 머물게 되는 책.",
      },
    ],
  },
  {
    id: "spacing-twice",
    kind: "memo",
    stage: 1,
    topic: "writing",
    title: "띄어쓰기를 두 번 확인하는 버릇",
    sub: "'할 수 있다'와 '할수 있다' 사이에서",
    written: "2026-11-28",
    revised: "2026-11-28",
    likes: 23,
    blocks: [
      {
        t: "p",
        text: "교정을 보다가 같은 띄어쓰기를 세 번 틀린 원고를 만났다. 틀린 게 아니라 일부러 붙인 것일 수도 있다는 생각이 들어 작가에게 물어보기로 했다.",
      },
      { t: "p", text: "아직 답을 받지 못했다. 받으면 이 메모를 고칠 것이다." },
    ],
  },
  {
    id: "wednesday-shop",
    kind: "memo",
    stage: 1,
    topic: "town",
    title: "동네 책방의 수요일",
    sub: "손님이 가장 적은 날에 책방 주인은 책을 읽는다",
    written: "2026-11-19",
    revised: "2026-11-19",
    likes: 41,
    blocks: [
      {
        t: "p",
        text: "수요일 오후에는 책방에 손님이 거의 없다. 주인은 그 시간에 매대의 책을 한 권씩 다시 읽는다고 했다. 손님에게 권할 말을 미리 고르는 시간이라고.",
      },
      { t: "p", text: "편집자에게도 그런 요일이 있으면 좋겠다." },
    ],
  },
  {
    id: "cover-discard",
    kind: "memo",
    stage: 2,
    topic: "making",
    title: "표지 시안을 고르는 대신 버리는 법",
    sub: "다섯 개 중 하나를 고르지 말고 네 개를 버린다",
    written: "2026-10-28",
    revised: "2026-11-06",
    likes: 67,
    blocks: [
      {
        t: "p",
        text: "표지 시안 다섯 장을 책상에 펼쳐 놓으면 고르기가 어렵다. 대신 확실히 아닌 것부터 한 장씩 치운다. 마지막 두 장이 남으면 그날은 결정하지 않는다.",
      },
      { t: "h2", id: "two-left", text: "두 장이 남았을 때" },
      {
        t: "p",
        text: "두 장을 사무실 벽에 붙여 두고 사흘을 지낸다. 그사이 자꾸 눈이 가는 쪽이 있다. 대개는 처음에 덜 좋아 보였던 쪽이다.",
      },
    ],
  },
  {
    id: "alley-walk",
    kind: "essay",
    stage: 3,
    topic: "town",
    title: "골목에서 문장을 줍는 산책",
    sub: "간판과 전단지에는 아무도 고치지 않은 문장이 있다",
    written: "2026-07-14",
    revised: "2026-08-02",
    likes: 158,
    blocks: [
      {
        t: "p",
        text: "점심을 먹고 나면 사무실 근처 골목을 한 바퀴 돈다. 간판과 전단지, 가게 유리문에 붙은 쪽지를 읽는다. 그 문장들은 누구도 교정하지 않았다. 그래서 오히려 살아 있다.",
      },
      { t: "h2", id: "signs", text: "간판의 문장" },
      {
        t: "p",
        text: "세탁소 유리문에 '오늘은 일찍 닫습니다. 내일은 일찍 엽니다.'라고 적혀 있었다. 두 문장이 서로를 고쳐 주고 있었다. 이보다 짧게 쓸 수 있을까 생각하다 그냥 웃었다.",
      },
      { t: "h2", id: "notes", text: "주머니 속 수첩" },
      {
        t: "p",
        text: "주운 문장은 수첩에 적어 둔다. 고치지 않고 그대로 적는다. 언젠가 원고를 고치다 막히면 이 수첩을 편다. 고치지 않은 문장이 고친 문장보다 나을 때가 있다는 걸 잊지 않으려고.",
      },
    ],
  },
  {
    id: "proof-margin",
    kind: "memo",
    stage: 1,
    topic: "writing",
    title: "교정지의 여백",
    sub: "여백이 넓으면 고칠 말도 넓어진다",
    written: "2026-10-05",
    revised: "2026-10-05",
    likes: 19,
    blocks: [
      {
        t: "p",
        text: "교정지를 뽑을 때 여백을 일부러 넓게 둔다. 좁으면 고칠 말을 줄여 쓰게 되고, 줄여 쓴 말은 나중에 내가 못 알아본다.",
      },
    ],
  },
  {
    id: "paper-talk",
    kind: "essay",
    stage: 2,
    topic: "making",
    title: "인쇄소에서 들은 종이 이야기",
    sub: "같은 이름의 종이도 들어온 날마다 다르다",
    written: "2026-08-21",
    revised: "2026-09-11",
    likes: 88,
    blocks: [
      {
        t: "p",
        text: "종이 이름을 외우는 데 이 년이 걸렸다. 이름을 외우고 나서야 같은 이름의 종이도 다 같지 않다는 걸 알았다.",
      },
      { t: "h2", id: "grain", text: "결" },
      {
        t: "p",
        text: "종이에는 결이 있다. 결을 따라 접으면 깨끗하게 접히고 결을 거슬러 접으면 갈라진다. 책을 펼쳤을 때 저절로 덮이는 책은 대개 결을 거슬러 재단한 책이다.",
      },
      { t: "h2", id: "moisture", text: "습기" },
      {
        t: "p",
        text: "장마철에 들어온 종이는 조금 두툼하다. 기장님은 손바닥으로 종이 묶음을 쓸어 보고 그날 잉크 양을 정한다. 숫자로 적어 둔 기준은 없다.",
      },
    ],
  },
  {
    id: "november-reading",
    kind: "memo",
    stage: 2,
    topic: "town",
    title: "11월에 읽은 것",
    sub: "책방 주인들이 권한 세 권",
    written: "2026-11-30",
    revised: "2026-12-02",
    likes: 34,
    blocks: [
      {
        t: "p",
        text: "이번 달에는 내가 고르지 않고 책방 주인들에게 한 권씩 권해 달라고 했다. 세 곳에서 세 권을 받았다. 두 권은 다 읽었고 한 권은 반쯤 읽었다.",
      },
      {
        t: "p",
        text: "다 읽으면 왜 그 책을 권했는지 물으러 다시 갈 생각이다.",
      },
    ],
  },
  {
    id: "first-reader",
    kind: "essay",
    stage: 1,
    topic: "writing",
    title: "첫 독자는 누구여야 하나",
    sub: "가까운 사람에게 보여 주면 칭찬만 돌아온다",
    written: "2026-11-10",
    revised: "2026-11-10",
    likes: 52,
    blocks: [
      {
        t: "p",
        text: "원고를 처음 누구에게 보여 줄지 아직 정하지 못했다. 가까운 사람은 칭찬만 하고, 먼 사람은 끝까지 읽지 않는다. 그 사이 어딘가에 첫 독자가 있을 것이다.",
      },
      { t: "h2", id: "guess", text: "지금의 짐작" },
      {
        t: "p",
        text: "아마 그 책이 놓일 책방의 주인이 아닐까. 이 생각은 아직 초교라서 다음에 고칠 때 바뀔 수도 있다.",
      },
    ],
  },
];

export const newsletters = [
  {
    id: "letters",
    name: "고침표 소식",
    covers: "새로 교료한 글",
    cadence: "한 달에 한 번",
  },
  {
    id: "corner",
    name: "모퉁이 일지",
    covers: "책 만드는 과정",
    cadence: "두 주에 한 번",
  },
] as const;
export type NewsletterId = (typeof newsletters)[number]["id"];

export const subscriberCount = 1240;

export function topicLabel(id: TopicId) {
  return topics.find((t) => t.id === id)!.label;
}

export function stageOf(id: Stage) {
  return stages.find((s) => s.id === id)!;
}

export function kindLabel(id: Kind) {
  return kinds.find((k) => k.id === id)!.label;
}

export function findPost(id: string) {
  return posts.find((p) => p.id === id);
}

// 새로 고친 글이 위로 온다
export function byRevised(a: Post, b: Post) {
  return b.revised.localeCompare(a.revised);
}
