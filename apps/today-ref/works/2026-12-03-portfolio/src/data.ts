// 인물, 회사, 작업, 이메일은 모두 가상이다.

export const person = {
  name: "한서진",
  roles: ["인터랙션 디자이너", "프런트엔드 개발"],
  intro: "작은 회사와 공공 서비스가 쓰기 쉬운 화면을 그리고, 그 화면이 손에 닿는 대로 움직이도록 직접 코드로 옮깁니다.",
  introDetail:
    "디자인 파일에서 멈추지 않고 출시까지 같이 갑니다. 지도, 주문, 구독처럼 매일 여는 화면을 주로 만들었고, 움직임은 설명이 필요한 곳에만 씁니다.",
  email: "seojin@example.com",
  replyTime: "평일 하루 안에",
  place: "서울, 한국 표준시",
  available: "2027년 2월부터",
};

// 작업 화면 그림의 종류. ScreenArt가 종류마다 다른 화면을 코드로 그린다.
export type ArtKind = "map" | "market" | "books" | "chair" | "festival" | "radio";

export type Project = {
  slug: string;
  name: string;
  role: string;
  summary: string;
  description: string;
  facts: { client: string; field: string; year: string; role: string; deliverables: string };
  art: { kind: ArtKind; ground: string; ink: string; accent: string };
};

export const projects: Project[] = [
  {
    slug: "forest-trail",
    name: "숲길",
    role: "인터랙션과 개발",
    summary: "길을 벗어나면 지도가 먼저 알려 주는 국립공원 탐방로 안내.",
    description:
      "통신이 끊기는 산길에서도 지금 있는 곳과 남은 거리를 보여 주는 웹 앱입니다. 갈림길마다 사진 대신 등고선 위의 방향을 먼저 보여 주고, 길을 벗어나면 화면 가장자리가 물들어 알려 줍니다.",
    facts: {
      client: "숲길 재단",
      field: "공공 서비스",
      year: "2026",
      role: "인터랙션 디자인, 프런트엔드 개발",
      deliverables: "웹 앱, 오프라인 지도",
    },
    art: { kind: "map", ground: "#e7eee2", ink: "#1f3a2b", accent: "#e2733b" },
  },
  {
    slug: "today-market",
    name: "오늘장",
    role: "제품 디자인",
    summary: "동네 시장 상인의 오늘 물건을 저녁 전에 주문하는 웹.",
    description:
      "상인이 아침에 사진 한 장과 가격만 올리면 저녁 전까지 이웃이 주문하는 서비스입니다. 물건이 다 팔리면 칸이 접히고, 상인용 화면은 큰 글씨와 버튼 두 개로만 줄였습니다.",
    facts: {
      client: "오늘장 협동조합",
      field: "커머스",
      year: "2026",
      role: "제품 디자인, 디자인 시스템",
      deliverables: "주문 웹, 상인용 관리 화면",
    },
    art: { kind: "market", ground: "#fff3d6", ink: "#3a2a10", accent: "#2d6a4f" },
  },
  {
    slug: "blue-bookshop",
    name: "파랑서점",
    role: "아트 디렉션과 개발",
    summary: "한 달에 한 권, 서점 주인이 고른 책을 편지와 함께.",
    description:
      "독립서점의 책 구독을 온라인으로 옮겼습니다. 책장을 넘기듯 지난달의 책을 거슬러 보고, 서점 주인이 편지를 직접 고쳐 쓰는 편집 도구를 함께 만들었습니다.",
    facts: {
      client: "파랑서점",
      field: "출판",
      year: "2025",
      role: "아트 디렉션, 웹 개발",
      deliverables: "구독 웹, 편지 편집 도구",
    },
    art: { kind: "books", ground: "#e5ebf6", ink: "#142447", accent: "#f0b429" },
  },
  {
    slug: "module-chair",
    name: "모듈 의자 연구소",
    role: "인터랙션",
    summary: "조립 순서를 직접 돌려 보는 가구 브랜드 사이트.",
    description:
      "설명서 대신 의자를 한 단계씩 조립해 보는 화면을 만들었습니다. 부품을 누르면 그 부품이 들어가는 단계로 넘어가고, 다 맞추면 실제 크기와 무게가 나옵니다.",
    facts: {
      client: "모듈 의자 연구소",
      field: "가구",
      year: "2025",
      role: "인터랙션 디자인, 3D 보기 개발",
      deliverables: "브랜드 사이트, 조립 안내",
    },
    art: { kind: "chair", ground: "#efe8df", ink: "#2b2520", accent: "#c2462e" },
  },
  {
    slug: "sound-box",
    name: "소리상자 2025",
    role: "모션과 개발",
    summary: "사흘 동안의 음악 축제, 시간표가 곧 포스터.",
    description:
      "공연 시간표를 그대로 포스터로 쓰는 축제 사이트입니다. 무대마다 띠의 굵기가 공연 길이를 나타내고, 지금 하는 공연의 띠만 소리처럼 떨립니다.",
    facts: {
      client: "소리상자 기획단",
      field: "문화 행사",
      year: "2025",
      role: "모션 디자인, 웹 개발",
      deliverables: "행사 사이트, 시간표",
    },
    art: { kind: "festival", ground: "#151515", ink: "#f4f1ea", accent: "#7cf0c9" },
  },
  {
    slug: "midnight-radio",
    name: "한밤 라디오",
    role: "제품 디자인",
    summary: "새벽에 듣는 사람들을 위한 조용한 팟캐스트 앱.",
    description:
      "화면을 보지 않고 듣는 사람이 많아 큰 재생 버튼과 15초 되감기를 화면 아래 반에 모았습니다. 밤에는 바탕이 더 어두워지고 알림 소리를 줄입니다.",
    facts: {
      client: "한밤 라디오",
      field: "오디오",
      year: "2024",
      role: "제품 디자인",
      deliverables: "iOS, Android 앱 화면",
    },
    art: { kind: "radio", ground: "#1c1a33", ink: "#e9e6ff", accent: "#ffb86b" },
  },
];

export function findProject(slug: string) {
  return projects.find((project) => project.slug === slug);
}
