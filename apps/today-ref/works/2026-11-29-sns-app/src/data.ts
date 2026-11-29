// 견본 데이터. 사람, 글, 모음은 모두 가상이고 사진은 public/photos의 Unsplash 라이선스 사진이다(README 출처). 틈 웹과 같은 견본이고 팔로잉 피드의 담기 활동만 더했다.

export interface User {
  handle: string;
  name: string;
  bio: string;
  // 아바타는 사진 없이 이 색 원으로 그린다
  color: string;
  followers: number;
  following: number;
}

export interface Photo {
  src: string;
  // 가로/세로. 격자 칸의 높이를 사진을 받기 전에 정하려고 둔다
  ratio: number;
}

export interface Reply {
  id: string;
  author: string;
  text: string;
  at: number;
}

export interface Post {
  id: string;
  author: string;
  photos: Photo[];
  caption: string;
  topic: TopicId;
  at: number;
  likes: number;
  // 다른 사람이 이 글을 담은 수. 내가 담으면 화면에서 1을 더한다
  saves: number;
  replies: Reply[];
}

export interface Collection {
  id: string;
  owner: string;
  name: string;
  postIds: string[];
}

export type TopicId = "landscape" | "city" | "sea" | "still" | "light" | "road";

export const topics: { id: TopicId; label: string }[] = [
  { id: "landscape", label: "풍경" },
  { id: "city", label: "도시" },
  { id: "sea", label: "바다" },
  { id: "still", label: "사물" },
  { id: "light", label: "빛" },
  { id: "road", label: "길" },
];

export const me = "haneul";

export const users: User[] = [
  { handle: "haneul", name: "한하늘", bio: "출근길에 본 것들을 모읍니다", color: "#2f2f33", followers: 214, following: 3 },
  { handle: "doyun.k", name: "김도윤", bio: "필름 두 롤, 산 하나", color: "#3f6b4f", followers: 12840, following: 211 },
  { handle: "seoa.lee", name: "이서아", bio: "물가에 오래 앉아 있는 사람", color: "#2d5c7f", followers: 4390, following: 88 },
  { handle: "minjae", name: "박민재", bio: "도시의 직선과 그림자", color: "#7a4a2a", followers: 27100, following: 402 },
  { handle: "yuna.bakes", name: "정유나", bio: "굽고, 내리고, 찍습니다", color: "#9a5b6c", followers: 1930, following: 140 },
  { handle: "jiwoo.walks", name: "서지우", bio: "걷다가 멈춘 자리", color: "#5b5f8a", followers: 860, following: 61 },
  { handle: "hyun.light", name: "오현", bio: "빛이 닿는 쪽으로", color: "#8a7a2a", followers: 6420, following: 97 },
];

const hour = 60 * 60 * 1000;
// 견본 시각의 기준. 새로 고칠 때마다 '방금'이 되도록 지금에서 뺀다
const now = Date.now();
const ago = (hours: number) => now - hours * hour;

const p = (name: string, w: number, h: number): Photo => ({ src: `/photos/${name}.jpg`, ratio: w / h });

export const initialPosts: Post[] = [
  {
    id: "p-fjord",
    author: "doyun.k",
    photos: [p("fjord", 1200, 800), p("valley", 1200, 800)],
    caption: "해가 넘어가기 전 이십 분. 바람이 멎고 물이 거울이 됐다.",
    topic: "landscape",
    at: ago(1),
    likes: 1284,
    saves: 312,
    replies: [
      { id: "r1", author: "seoa.lee", text: "두 번째 장 계곡 색이 정말 좋아요. 어느 필름이에요?", at: ago(0.8) },
      { id: "r2", author: "doyun.k", text: "포트라 400이요. 노출 한 스톱 올렸어요.", at: ago(0.6) },
      { id: "r3", author: "minjae", text: "이 구도 저도 따라가 봐야겠네요.", at: ago(0.3) },
    ],
  },
  { id: "p-213", author: "seoa.lee", photos: [p("p213", 800, 800)], caption: "새벽 다섯 시 반, 수평선이 먼저 깨어났다.", topic: "sea", at: ago(2), likes: 842, saves: 96, replies: [] },
  { id: "p-223", author: "hyun.light", photos: [p("p223", 800, 1100)], caption: "초점을 버리니 불빛이 동그래졌다.", topic: "light", at: ago(3), likes: 2210, saves: 540, replies: [{ id: "r1", author: "jiwoo.walks", text: "보케가 꼭 사탕 같아요", at: ago(2) }] },
  { id: "p-283", author: "minjae", photos: [p("p283", 800, 800)], caption: "안개 아래로 도시가 가라앉는 시간.", topic: "city", at: ago(4), likes: 3120, saves: 802, replies: [] },
  { id: "p-pourover", author: "yuna.bakes", photos: [p("pourover", 1200, 900), p("latte", 1200, 1200)], caption: "드립은 천천히, 라떼는 빠르게. 오늘의 두 잔.", topic: "still", at: ago(5), likes: 512, saves: 77, replies: [{ id: "r1", author: "haneul", text: "드립 서버 어디 거예요?", at: ago(4) }, { id: "r2", author: "yuna.bakes", text: "오래된 하리오요. 손잡이가 조금 깨졌어요", at: ago(3.5) }] },
  { id: "p-208", author: "jiwoo.walks", photos: [p("p208", 800, 1000)], caption: "창문 하나로 숲을 다 가졌다.", topic: "light", at: ago(6), likes: 690, saves: 210, replies: [] },
  { id: "p-235", author: "doyun.k", photos: [p("p235", 800, 1000)], caption: "정상은 늘 구름 뒤에 있다.", topic: "landscape", at: ago(7), likes: 940, saves: 188, replies: [] },
  { id: "p-218", author: "seoa.lee", photos: [p("p218", 800, 600)], caption: "절벽 사이로 바다가 숨을 쉰다.", topic: "sea", at: ago(8), likes: 1570, saves: 402, replies: [] },
  { id: "p-252", author: "minjae", photos: [p("p252", 800, 1100)], caption: "작업대 위 도구들을 크기순으로 늘어놓았다.", topic: "still", at: ago(9), likes: 2400, saves: 911, replies: [{ id: "r1", author: "hyun.light", text: "정리 강박이 이렇게 아름다울 수가", at: ago(8) }] },
  { id: "p-canal", author: "jiwoo.walks", photos: [p("canal", 1200, 900)], caption: "운하 옆 골목을 세 번 돌았다.", topic: "city", at: ago(10), likes: 433, saves: 51, replies: [] },
  { id: "p-230", author: "seoa.lee", photos: [p("p230", 800, 533)], caption: "부두 아래 그늘에서 오래 앉아 있었다.", topic: "sea", at: ago(11), likes: 760, saves: 133, replies: [] },
  { id: "p-247", author: "doyun.k", photos: [p("p247", 800, 600)], caption: "붉은 언덕, 마른 풀, 파란 하늘. 색이 세 개뿐인 날.", topic: "landscape", at: ago(12), likes: 1105, saves: 264, replies: [] },
  { id: "p-strawberries", author: "yuna.bakes", photos: [p("strawberries", 1200, 900)], caption: "딸기 철이 끝나기 전에 잼 한 병.", topic: "still", at: ago(13), likes: 388, saves: 40, replies: [] },
  { id: "p-371", author: "minjae", photos: [p("p371", 800, 600), p("p376", 800, 1100)], caption: "노란 택시가 지나가는 박자를 셌다.", topic: "city", at: ago(14), likes: 1880, saves: 377, replies: [] },
  { id: "p-268", author: "jiwoo.walks", photos: [p("p268", 800, 1000)], caption: "누가 두고 간 의자, 바다를 보는 자리.", topic: "sea", at: ago(15), likes: 1290, saves: 455, replies: [{ id: "r1", author: "seoa.lee", text: "이 의자 앉아 보고 싶다", at: ago(14) }] },
  { id: "p-402", author: "hyun.light", photos: [p("p402", 800, 800)], caption: "골목 끝에 해가 정확히 걸렸다.", topic: "light", at: ago(16), likes: 4020, saves: 1210, replies: [] },
  { id: "p-317", author: "seoa.lee", photos: [p("p317", 800, 800)], caption: "난간을 따라 끝까지 걸었다.", topic: "road", at: ago(18), likes: 620, saves: 98, replies: [] },
  { id: "p-322", author: "jiwoo.walks", photos: [p("p322", 800, 600)], caption: "벽돌색과 돌길, 오후 세 시.", topic: "road", at: ago(20), likes: 545, saves: 71, replies: [] },
  { id: "p-327", author: "doyun.k", photos: [p("p327", 800, 1100)], caption: "눈 덮인 능선, 숨이 하얗게 나오던 날.", topic: "landscape", at: ago(22), likes: 2010, saves: 620, replies: [] },
  { id: "p-blossom", author: "yuna.bakes", photos: [p("blossom", 900, 1200)], caption: "올봄 첫 꽃. 빵 굽다 말고 뛰어나갔다.", topic: "light", at: ago(24), likes: 730, saves: 150, replies: [] },
  { id: "p-290", author: "minjae", photos: [p("p290", 800, 600)], caption: "돔 지붕을 올려다보면 목이 아프다.", topic: "city", at: ago(26), likes: 1340, saves: 233, replies: [] },
  { id: "p-295", author: "seoa.lee", photos: [p("p295", 800, 1100)], caption: "파도가 바위를 지우는 소리.", topic: "sea", at: ago(28), likes: 980, saves: 190, replies: [] },
  { id: "p-312", author: "yuna.bakes", photos: [p("p312", 800, 1000)], caption: "꿀 한 숟갈, 겨울 준비 끝.", topic: "still", at: ago(30), likes: 615, saves: 88, replies: [] },
  { id: "p-301", author: "jiwoo.walks", photos: [p("p301", 800, 533)], caption: "낙엽 길은 천천히 걷게 만든다.", topic: "road", at: ago(32), likes: 470, saves: 66, replies: [] },
  { id: "p-334", author: "hyun.light", photos: [p("p334", 800, 533)], caption: "하얀 해변, 기타 하나.", topic: "light", at: ago(34), likes: 870, saves: 145, replies: [] },
  { id: "p-355", author: "minjae", photos: [p("p355", 800, 800)], caption: "오래된 카메라들, 아직 다 셔터가 산다.", topic: "still", at: ago(36), likes: 2650, saves: 731, replies: [] },
  { id: "p-350", author: "seoa.lee", photos: [p("p350", 800, 1000)], caption: "흐린 날의 해안선이 제일 좋다.", topic: "sea", at: ago(40), likes: 1110, saves: 276, replies: [] },
  { id: "p-412", author: "doyun.k", photos: [p("p412", 800, 1100)], caption: "호수에 숲이 한 번 더 있다.", topic: "landscape", at: ago(44), likes: 1660, saves: 498, replies: [] },
  { id: "p-407", author: "hyun.light", photos: [p("p407", 800, 600)], caption: "불꽃은 셔터보다 빠르다.", topic: "light", at: ago(48), likes: 1990, saves: 340, replies: [] },
  { id: "p-field", author: "jiwoo.walks", photos: [p("field", 1200, 900)], caption: "논둑을 따라 끝까지.", topic: "road", at: ago(52), likes: 380, saves: 44, replies: [] },
  { id: "p-397", author: "minjae", photos: [p("p397", 800, 1000)], caption: "벼랑 위 마을은 색으로 이야기한다.", topic: "city", at: ago(56), likes: 3330, saves: 990, replies: [] },
  { id: "p-263", author: "jiwoo.walks", photos: [p("p263", 800, 533)], caption: "눈 온 다음 날 골목.", topic: "city", at: ago(60), likes: 410, saves: 58, replies: [] },
  { id: "p-386", author: "doyun.k", photos: [p("p386", 800, 533)], caption: "구름 위로 올라온 바위.", topic: "landscape", at: ago(64), likes: 1240, saves: 300, replies: [] },
  { id: "p-tea-book", author: "yuna.bakes", photos: [p("tea-book", 1200, 900), p("book", 1200, 800)], caption: "차 한 잔에 책 반 권.", topic: "still", at: ago(70), likes: 520, saves: 102, replies: [] },
  { id: "p-240", author: "hyun.light", photos: [p("p240", 800, 800)], caption: "계단에 앉은 그림자 하나.", topic: "light", at: ago(76), likes: 1450, saves: 380, replies: [] },
  { id: "p-213b", author: "haneul", photos: [p("salad", 1200, 900)], caption: "점심은 초록으로.", topic: "still", at: ago(80), likes: 41, saves: 3, replies: [{ id: "r1", author: "yuna.bakes", text: "소스 레시피 알려 주세요!", at: ago(78) }] },
  { id: "p-haneul-concert", author: "haneul", photos: [p("concert", 1200, 800)], caption: "앙코르 두 곡째, 다들 휴대폰을 내렸다.", topic: "light", at: ago(120), likes: 63, saves: 5, replies: [] },
  { id: "p-pug", author: "haneul", photos: [p("pug", 900, 1200)], caption: "출근 거부 중.", topic: "still", at: ago(160), likes: 128, saves: 12, replies: [] },
];

export const initialCollections: Collection[] = [
  { id: "c-blue", owner: "haneul", name: "파랑이 많은 사진", postIds: ["p-213", "p-218", "p-295"] },
  { id: "c-desk", owner: "haneul", name: "책상 위", postIds: ["p-pourover", "p-252"] },
  { id: "c-walk", owner: "haneul", name: "언젠가 걸을 길", postIds: ["p-317"] },
  { id: "c-golden", owner: "hyun.light", name: "골든아워", postIds: ["p-402", "p-fjord", "p-223", "p-334", "p-blossom"] },
  { id: "c-quiet", owner: "seoa.lee", name: "조용한 물가", postIds: ["p-230", "p-268", "p-412", "p-350", "p-fjord"] },
  { id: "c-lines", owner: "minjae", name: "직선 수집", postIds: ["p-283", "p-290", "p-252", "p-371", "p-397"] },
  { id: "c-film", owner: "doyun.k", name: "필름 두 롤", postIds: ["p-fjord", "p-247", "p-327", "p-386", "p-235"] },
  { id: "c-table", owner: "yuna.bakes", name: "식탁의 빛", postIds: ["p-pourover", "p-strawberries", "p-312", "p-tea-book"] },
];

export const initialFollowing = ["doyun.k", "seoa.lee", "minjae"];

export type NoticeKind = "save" | "like" | "reply" | "follow";

export interface Notice {
  id: string;
  kind: NoticeKind;
  actor: string;
  postId?: string;
  collectionName?: string;
  text?: string;
  at: number;
}

export const initialNotices: Notice[] = [
  { id: "n1", kind: "save", actor: "yuna.bakes", postId: "p-pug", collectionName: "출근 거부 모음", at: ago(2) },
  { id: "n2", kind: "reply", actor: "yuna.bakes", postId: "p-213b", text: "소스 레시피 알려 주세요!", at: ago(78) },
  { id: "n3", kind: "follow", actor: "jiwoo.walks", at: ago(90) },
  { id: "n4", kind: "like", actor: "minjae", postId: "p-haneul-concert", at: ago(120) },
];

// 열어 둔 동안 차례로 들어오는 알림. 실제 서버 대신 흉내 낸다
export const incomingNotices: Omit<Notice, "id" | "at">[] = [
  { kind: "save", actor: "hyun.light", postId: "p-haneul-concert", collectionName: "골든아워" },
  { kind: "follow", actor: "doyun.k" },
  { kind: "like", actor: "seoa.lee", postId: "p-pug" },
];

// 팔로잉 피드의 '누가 무엇을 어느 모음에 담았는지' 견본(r1). 팔로우한 사람의 것만 피드에 나온다
export interface SaveActivity {
  id: string;
  actor: string;
  collectionId: string;
  postIds: string[];
  at: number;
}

export const saveActivities: SaveActivity[] = [
  { id: "a1", actor: "seoa.lee", collectionId: "c-quiet", postIds: ["p-268", "p-412", "p-350"], at: ago(0.5) },
  { id: "a2", actor: "minjae", collectionId: "c-lines", postIds: ["p-290", "p-397"], at: ago(2.5) },
  { id: "a3", actor: "hyun.light", collectionId: "c-golden", postIds: ["p-402", "p-334", "p-blossom"], at: ago(3.5) },
  { id: "a4", actor: "doyun.k", collectionId: "c-film", postIds: ["p-327", "p-386"], at: ago(6.5) },
  { id: "a5", actor: "yuna.bakes", collectionId: "c-table", postIds: ["p-strawberries", "p-tea-book"], at: ago(9.5) },
];
