# 틈 (사진 중심 SNS 웹 레퍼런스 구현)

- 주제 id: `2026-11-29-sns-web`
- 플랫폼: 웹. 넓은 화면은 메뉴 단 없이 머리 줄과 가운데 넓은 검색칸, 아래 다섯 열 벽돌 격자입니다. 휴대폰 너비는 두 열 격자와 아래 아이콘 탭 막대입니다.
- 주제: 사용자가 정했습니다("sns 웹"). 2026-11-24 SNS 웹 [울림](../2026-11-24-sns/README.md)이 "너무 무난하고 모던하지 않다"는 사용자 판정으로 다시 열었습니다. 울림은 그대로 둡니다.
- 선택: r1, r3, r2, r5 조합. 사용자가 아니라 AI가 골랐습니다.
- 제품 이름 "틈"과 사람, 글, 모음은 모두 가상입니다.

## 고른 이유

울림은 Mastodon과 Bluesky를 따라 흰 바탕의 세 단(왼쪽 메뉴, 가운데 글 목록, 오른쪽 추천)과 글 행을 구분선으로 나누는 구성이었습니다. 요즘 사진 SNS 웹은 메뉴 단을 걷고 사진이 화면을 채우게 하며, 좋아요보다 '내 모음에 담기'가 중심 동작입니다. 이 흐름을 실제 제품으로 가장 분명히 보여 준 것이 Cosmos의 공개 화면이라 둘러보기(r1), 글 상세(r3), 프로필과 모음(r2)을 Cosmos에서 가져왔습니다. Cosmos에는 글 아래 대화가 없어, 상세의 답글 행만 Bluesky(r5)에서 가져왔습니다.

- 뺀 후보: Are.na(r4)는 둘러보기 구조가 Cosmos와 겹치고, 검은 바탕과 경로 제목은 그 제품의 인상이라 가져오지 않았습니다. Dribbble 시안 넷(r6~r9)은 흰 카드 세 단이나 휴대폰 화면이라 울림과 같은 모습으로 돌아갈 위험이 있었습니다. 조합을 넷으로 제한해 글쓰기 창 시안(r9)도 고르지 않았습니다.
- 레퍼런스에서 뺀 출처: Threads와 Pinterest는 로그인 팝업이, Tumblr와 Substack은 가입과 쿠키 띠가 화면을 가렸습니다.

## 레퍼런스별로 가져온 부분

- **r1 Cosmos 둘러보기:** 메뉴 단 없이 로고, 글자 메뉴 둘, 가운데 넓은 검색칸만 둔 머리 줄. 검색 아래 가로 주제 줄(고른 주제만 옅은 면). 사진 세 장을 붙인 모음 카드 줄과 좌우 넘기기. 사진이 원래 비율대로 쌓이고 테두리와 글자가 없는 벽돌 격자, 여러 장인 글만 오른쪽 위 작은 아이콘.
- **r3 Cosmos 엘리먼트 상세:** 왼쪽 넓은 면 가운데 큰 사진과 왼쪽 위 뒤로 가기, 세로선으로 나눈 오른쪽 단의 '몇 명이 담았는지' 한 줄과 이 글이 담긴 모음 행(썸네일, 이름, 수와 만든 사람), 담기 버튼, 아래로 이어지는 비슷한 사진 격자.
- **r2 Cosmos 프로필과 모음:** 큰 아바타 옆 이름과 @아이디, 소개와 팔로우, 오른쪽 겹친 얼굴과 팔로워 수, 사진과 모음 두 칸 전환과 수. 모음 화면의 가운데 큰 이름, 만든 사람과 팔로워, 팔로우와 공유 뒤 바로 격자. 프로필과 모음 화면에서 검색칸 안에 그 범위가 들어가 '이 안에서 검색'이 되는 것.
- **r5 Bluesky 글 행:** 상세 오른쪽 단의 답글 행(아바타, 이름과 @아이디와 시각 한 줄, 본문)과 좋아요 수.

## 가져오지 않은 부분

- 제품 이름, 로고, 브랜드 색과 서체. Cosmos의 둥근 알약 검색칸과 버튼, Bluesky의 파랑.
- r1의 Sequence와 쇼핑, 이미지로 검색, 로그인과 가입. r3의 더보기 메뉴. r2의 프로필 공유. r5의 재게시, 인용, 저장, 공유.
- 실제 서버, 계정, 사진 저장. 올린 글과 사진, 담기와 팔로우는 브라우저 메모리에만 있고 새로 고침하면 처음 상태로 돌아갑니다.
- 레퍼런스에 없던 부분: 글쓰기 창, 알림 화면과 열어 둔 동안 들어오는 알림 흉내, 팔로잉 화면, 담으면 사진이 모음 행으로 날아가는 움직임은 이 앱에서 정했습니다.

## 정체성

- 서체 Wanted Sans 한 벌. 프로필과 모음 이름은 48px 650, 자간 -0.035em으로 화면 제목 역할을 합니다.
- 바탕은 거의 흰 무채색(#fafafa, 어두운 화면 #0b0b0c). 강조는 형광 연두(#c8f03c) 하나를 '내가 모은 것'(담음 버튼, 격자의 담음 표시, 내 모음 점, 새 알림 점, 글쓰기 버튼)에만 면으로 칠하고 그 위 글자는 먹색입니다. 연두 글자와 연두 초점선은 밝은 바탕에서 대비가 모자라 쓰지 않습니다.
- 모서리 4px 하나(아바타와 점만 원).
- 움직임: 격자 사진을 누르면 그 칸에서 상세의 큰 사진으로 이어져 커지고(스프링 0.32초, 튕김 없음) 뒤로 가면 같은 칸으로 돌아갑니다. 격자는 처음 들어올 때 열마다 40ms 늦게 12px 올라옵니다.

## 동작

- 둘러보기: 주제(추천, 풍경, 도시, 바다, 사물, 빛, 길)를 누르면 격자와 모음 줄이 바로 바뀝니다. 내 글은 둘러보기에 섞지 않습니다.
- 격자: 마우스를 올리면 작성자와 '담기'가 나옵니다. 담은 사진은 왼쪽 위에 연두 체크가 붙습니다.
- 글 상세: 사진 여러 장은 좌우 버튼, 방향키로 넘기고 Esc로 뒤로 갑니다. 좋아요 수와 담은 수는 세로로 넘어갑니다. 답글은 아래 칸에서 보내면 바로 붙습니다.
- 모음에 담기: 넓은 화면은 버튼 곁의 메뉴, 휴대폰은 아래 시트. 모음을 누르면 위의 작은 사진이 그 모음 행으로 날아가 앉고, 다시 누르면 뺍니다. '새 모음'으로 이름을 정해 만들면서 담습니다. 알림의 '보기'로 그 모음에 갑니다.
- 프로필: 팔로우하면 글자가 아래에서 올라오며 '팔로잉'이 되고 팔로워 수가 넘어갑니다. 사진과 모음 칸은 밑줄이 미끄러집니다.
- 검색: 입력을 멈추면 250ms 뒤 결과로 갑니다. 프로필과 모음 화면에서는 검색칸에 그 범위가 들어가고, x나 빈 칸에서 Backspace로 범위를 지웁니다.
- 글쓰기: 머리의 '올리기', 휴대폰은 탭 막대 가운데 연두 버튼, 키보드 n. 사진 4장까지 고르기, 끌어 놓기, 붙여넣기로 붙이고 사진이 아니거나 10MB가 넘으면 이유를 알립니다. 사진이 있어야 올릴 수 있고 300자를 넘으면 막습니다. Ctrl(또는 Cmd)+Enter로 올리고 Esc로 닫습니다. 닫아도 쓰던 글은 남습니다. 올리면 내 프로필로 갑니다.
- 알림: 열어 두면 15초마다 다른 사람의 반응이 들어오고(3번) 머리의 종에 연두 점이 붙습니다. 알림 화면을 열면 점이 사라지고, 열기 전에 온 알림은 화면을 떠날 때까지 앞에 연두 점이 남습니다.
- 주소: 화면과 주제, 검색어와 범위가 모두 주소(# 뒤)에 남아 새로 고침과 뒤로 가기가 됩니다. 뒤로 가기로 돌아온 목록은 떠날 때의 스크롤 위치로 돌아갑니다.
- 색: 시스템 설정을 따라 밝은 화면과 어두운 화면을 바꿉니다.

## AI 피드백 한 번에서 고친 것

- 휴대폰 글 상세가 388px로 가로로 넘쳤습니다. 상세 격자의 열을 지정하지 않아 내용 폭으로 커진 것이라 `minmax(0,1fr)` 열을 줬습니다.
- 뒤로, 넘기기, 공유 버튼의 아이콘이 9px로 찌그러졌습니다. 보조 버튼의 좌우 여백이 정사각 크기를 이겨서, 선 두른 정사각 아이콘 버튼을 따로 뒀습니다.
- 모음 화면의 정보 줄이 '5 개'처럼 벌어지고, 한글 설명이 낱말 중간에서 줄을 바꿨습니다.
- 휴대폰 홈의 모음 줄이 화면 왼쪽 끝에 붙었고, 홈의 모음 줄과 격자가 같은 key라 콘솔 오류가 났습니다.
- 홈 격자 제목 '둘러보기'가 머리 메뉴와 겹쳐 '새로 올라온 사진'으로 바꿨고, 휴대폰 상세의 사진 위아래 빈 공간을 줄였습니다.

## tastepin 다듬기에서 고친 것

완성작 폴더에서 받은 취향 값으로 구조, 컴포넌트 값과 모션만 고쳤습니다. 색, 서체, 모서리는 이 완성작의 토큰을 따릅니다.

- 버튼: 좌우 여백 18px, 마우스를 올리면 120ms에 밝기 0.88, 아이콘 버튼 36px. 팔로우 글자는 아래 6px에서 160ms로 올라오고 이전 글자는 100ms에 위로 빠집니다.
- 담기 메뉴: 버튼 쪽 모서리에서 0.96배로 140ms에 열리고, 가리킨 행으로 옅은 면 하나가 따라 움직입니다. 휴대폰 시트에 손잡이 막대, 뒤 덮개 18%.
- 알림: 넓은 화면 오른쪽 아래 24px, 휴대폰 탭 막대 위. 3개까지 겹쳐 쌓고 300ms로 아래에서 들어와 같은 길로 나갑니다.
- 프로필 두 칸 전환을 트랙 면에서 2px 밑줄이 미끄러지는 방식으로 바꿨습니다.
- 검색: 입력을 250ms 멈추면 거르고, 사람 이름은 맞는 글자만 굵게, 결과가 없으면 '검색어 지우기'.
- 사진을 끌고 오면 사진 칸이 옅은 연두가 됩니다. 머리 줄 그림자는 120ms.
- 따르지 않은 값: 키보드 초점은 강조색 번짐 대신 먹색 2px 선입니다(연두는 밝은 바탕에서 3:1에 못 미침). 담기 메뉴의 행은 30px 촘촘한 메뉴 대신 모음 썸네일이 보이는 56px 행입니다(r3 구조). 상세 오른쪽 단의 세로선은 r3 구조라 남겼습니다. 버튼 모서리는 취향 값 6px 대신 이 완성작의 4px입니다.

### AI 슬롭 검사에서 고친 것

- 넓은 화면의 알림이 글자 한 자씩 세로로 쌓였습니다. 알림을 담는 상자에 폭이 없어 알림의 최대 폭이 0이 된 것이라, 넓은 화면에서 상자 폭을 420px(화면이 좁으면 양옆 24px을 뺀 폭)로 줬습니다.
- 모음 화면의 팔로워가 '2310'으로 나와 다른 화면의 '1.3만'과 형식이 달랐습니다. 같은 줄임 형식('2.3천')으로 맞췄습니다.
- 로고 칸이 연두 면이었습니다. 연두 면은 '내가 모은 것'에만 쓰므로 먹색 면으로 바꿨습니다.
- 서로 다른 두 글(`p-fjord`의 세 번째 장과 `p-235`)이 같은 사진 파일을 썼습니다. 새 사진을 만들지 않으려고 `p-fjord`를 두 장으로 줄였습니다.
- 남긴 것: 글 상세 오른쪽 단에서 r3는 담은 사람 수와 모음 행 뒤에 담기 버튼을 두지만 여기서는 버튼이 먼저입니다. 순서를 바꾸면 담을 때 위에 모음 행이 늘어 버튼이 열린 메뉴에서 떨어집니다. 메뉴가 버튼을 따라가게 하는 변경이 함께 필요해 남겼습니다.
- 남긴 것: 다듬기 검사의 바탕색(#101318)과 서체(Pretendard) 제안은 이 완성작의 색과 서체 토큰이 앞서 따르지 않았습니다.
- 남긴 것: 화면 전환은 들어오기만 하고 나갈 때 움직이지 않습니다. 나가는 화면을 남기면 격자 칸과 상세 큰 사진이 같은 공유 요소로 함께 있어, 사진이 이어져 커지는 전환과 스크롤 복원이 부딪칩니다.
- 남긴 것: 검색 결과의 큰 제목('바다')이 검색칸의 검색어를 되풀이하는 것과, 휴대폰 담기 시트를 연 직후 첫 행에 깔린 옅은 면은 의견으로만 적었습니다. 옅은 면은 검사 도구의 마우스가 시트가 열린 자리에 머물러 생긴 hover이고, 담은 모음은 오른쪽 체크로만 표시합니다.

## 확인하지 못한 것

- 움직임의 체감(이어져 커지는 사진, 날아가는 사진, 스프링의 느낌)은 화면 없는 Chrome 스크린숏으로 끝 상태만 봤습니다. 내장 브라우저 창이 숨겨져 있어 움직이는 중간을 사람이 보지 못했습니다.
- 사진 붙이기는 파일 고르기 입력에 파일을 넣는 방식으로 확인했고, 실제 끌어 놓기와 붙여넣기는 확인하지 않았습니다.
- 모음 공유의 주소 복사는 브라우저 클립보드 권한에 따라 달라 결과를 확인하지 않았습니다.
- 실제 휴대폰 터치와 Safari.

## 상태로 가는 방법

새로 고침 직후, 1440px 너비 기준입니다. `states.json`이 같은 상태를 다듬기 검사용으로 담습니다.

- 사진이 상세로 이어져 커지기: 홈 격자의 아무 사진 누르기, Esc나 뒤로 가기로 같은 칸에 돌아오기
- 격자 hover: 홈 격자 사진에 마우스 올리기
- 주제 바꾸기: 홈 위 '바다'(`#/t/sea`)
- 여러 장 넘기기(두 장)와 담긴 모음, 답글: `#/p/p-fjord`, 방향키
- 모음에 담기와 날아가는 사진: `#/p/p-fjord`의 '모음에 담기', '파랑이 많은 사진' 누르기
- 새 모음: 같은 메뉴의 '새 모음', 이름 입력 후 '만들기', 알림의 '보기'
- 프로필과 팔로우: `#/u/jiwoo.walks`의 '팔로우', 모음 칸은 `#/u/doyun.k/collections`
- 모음 화면: `#/c/c-golden`
- 범위 검색: `#/u/seoa.lee`에서 검색칸에 '바다'
- 알림 도착: 홈을 열어 두고 15초 기다리기, 종의 연두 점, `#/notifications`
- 글쓰기: '올리기'나 n, 사진 고르고 설명 입력 후 '올리기'
- 휴대폰 너비: 375px에서 두 열 격자, 아래 탭 막대, 담기 시트, 화면 전체 글쓰기 창

## 실행

`apps/today-ref`에서:

```sh
pnpm --filter work-2026-11-29-sns-web dev
```

## 견본 사진 출처

[Unsplash 라이선스](https://unsplash.com/license) 사진을 [Lorem Picsum](https://picsum.photos)에서 정한 크기로 잘라 받았습니다. `p`로 시작하는 파일은 2026-11-29에 받았고, 나머지 13장은 2026-11-24 울림의 견본 사진을 그대로 옮겼습니다(출처는 [울림 README](../2026-11-24-sns/README.md#견본-사진-출처)). 아바타는 사진 없이 이름 글자와 색으로 그립니다.

| 파일 | 작가 | 원본 |
|---|---|---|
| `public/photos/p208.jpg` | Martin Wessely | https://unsplash.com/photos/NYxxuBSQzp4 |
| `public/photos/p213.jpg` | Kelly Sikkema | https://unsplash.com/photos/X7dy114KWs4 |
| `public/photos/p218.jpg` | Monika Majkowska | https://unsplash.com/photos/Nq8LdWC7HnM |
| `public/photos/p223.jpg` | Maria Carrasco | https://unsplash.com/photos/vwY2D2Wr4ME |
| `public/photos/p230.jpg` | Wes Carr | https://unsplash.com/photos/rFKUFzjPYiQ |
| `public/photos/p235.jpg` | Paul E. Harrer | https://unsplash.com/photos/TI-B-TNYJMU |
| `public/photos/p240.jpg` | Elisabetta Foco | https://unsplash.com/photos/dFkCXUMB4r4 |
| `public/photos/p247.jpg` | Georgia Dixon | https://unsplash.com/photos/wuHPFRWtDLI |
| `public/photos/p252.jpg` | Florian Klauer | https://unsplash.com/photos/-K6JMRMj4x4 |
| `public/photos/p263.jpg` | Kristian Karlsson | https://unsplash.com/photos/NUBjCmEgbHM |
| `public/photos/p268.jpg` | davide ragusa | https://unsplash.com/photos/vc3ZOCf5BN8 |
| `public/photos/p283.jpg` | Wojtek Witkowski | https://unsplash.com/photos/GtxZbYMCiPY |
| `public/photos/p290.jpg` | Aleksandar Vacić | https://unsplash.com/photos/nAZOGbSWK9o |
| `public/photos/p295.jpg` | Olivia Henry | https://unsplash.com/photos/-_rYK0egLWE |
| `public/photos/p301.jpg` | Tirza van Dijk | https://unsplash.com/photos/Tn4Su6l4j_s |
| `public/photos/p312.jpg` | Sonja Langford | https://unsplash.com/photos/RQHzRELE2Ss |
| `public/photos/p317.jpg` | Paula Borowska | https://unsplash.com/photos/cKYgt4K0g5w |
| `public/photos/p322.jpg` | Afroz Nawaf | https://unsplash.com/photos/dSyWD7oRns8 |
| `public/photos/p327.jpg` | Ryan Schroeder | https://unsplash.com/photos/Gg7uKdHFb_c |
| `public/photos/p334.jpg` | Kimberly Richards | https://unsplash.com/photos/ERSauUNQ3ag |
| `public/photos/p350.jpg` | Forrest Cavale | https://unsplash.com/photos/17x5rTAAvXM |
| `public/photos/p355.jpg` | Mario Calvo | https://unsplash.com/photos/YOT6kS8YtEA |
| `public/photos/p371.jpg` | Kim Daniel | https://unsplash.com/photos/5Zn_WCC9aFA |
| `public/photos/p376.jpg` | Andrew Ruiz | https://unsplash.com/photos/bI2j1olMXUA |
| `public/photos/p386.jpg` | Topich | https://unsplash.com/photos/czfUy4ZKuJ0 |
| `public/photos/p397.jpg` | Jonas Lavoie-Levesque | https://unsplash.com/photos/XnuFhviCGio |
| `public/photos/p402.jpg` | Loudge | https://unsplash.com/photos/VfIYjO8P_24 |
| `public/photos/p407.jpg` | Kelley Bozarth | https://unsplash.com/photos/n6vS3xlnsCc |
| `public/photos/p412.jpg` | Samuel Rohl | https://unsplash.com/photos/WvlS1yWAu8c |
