# 영어 학습 앱 검증 기록

## 2026-11-29 0.3.0 이름과 아이콘 확인

ImageGen 내장 도구로 [밑줄 심볼](lineglow-mark-source.png)을 만들고 Lineglow라는 이름과 함께 적용했습니다.

| 검사 | 결과 |
|---|---|
| Android 자동 검사 | Lint, JVM 테스트 43개, 디버그와 릴리스 매니페스트 검사, 디버그와 서명하지 않은 릴리스 APK 빌드 통과 |
| Android 17(API 37) 가상 기기 `sdk_gphone64_x86_64` | 0.2.0 위에 0.3.0 덮어 설치. Android 앱 목록의 이름과 아이콘, 오늘 화면의 밝은 배경과 어두운 배경에서 로고와 이름을 확인 |
| 학습 기록 보존 | 덮어 설치 전후 DB 무결성 검사 통과. DB 내용을 SQL로 내보낸 결과의 SHA-256 일치. 답 17개, 학습 회차 4개, 단어 복습 단계 5개, 단어장 항목 1개 유지 |
| 단색 아이콘 | APK의 적응형 아이콘에 단색 리소스가 들어간 것을 확인. 런처에서 기기 색상에 맞춰 표시되는 모습은 미검증 |

기기 설치본과 디버그 APK의 SHA-256은 모두 `e92ec3807211e1dc062f1965ceb1434d50b30167b0105ad0c42dcf9541569087`입니다. 화면 캡처는 `android/build/qa/lineglow-0.3.0/`에 있습니다. 실제 휴대폰과 Android 14 가상 기기는 미검증입니다.

### ImageGen 프롬프트

```text
Use case: logo-brand
Asset type: shared brand symbol for the Lineglow Android English-learning app and its adaptive launcher icon.
Primary request: Create a single, distinctive flat mark inspired by learning English by marking a line of text. Draw two very bold horizontal lines of ink on top, the lower ink line shorter and left aligned, over one thick yellow highlighter underline at the bottom. Use blunt slightly rounded ends and optical spacing, with a subtly slanted right tip on the yellow highlighter stroke. The three strokes form one compact, cohesive silhouette.
Palette: near-black ink #1c1b18 and saturated sunflower yellow #f2c230, flat solid forms.
Composition: square canvas; the symbol is centered, optically balanced, and approximately 68% of the canvas width, with ample transparent margins. It must read clearly at 24 pixels. Crisp clean edges.
Background: true transparent alpha, including all spaces between strokes. No paper shape or enclosing tile. No lettering, no additional elements, no gradients, no shadow, no texture, no mockup, no watermark.
```

## 2026-11-29 0.0.1 빌드 구성 확인

사용자 요청 "빌드 구성 시작"으로 `apps/english`에 Gradle 빌드를 만들었습니다. 도구는 2026-11-29 최신 안정판(AGP 9.5.1, Gradle 9.6.1, Kotlin 2.4.21, KSP 2.3.14, Compose BOM 2026.11.01)입니다. `buildEnvironment`에서 Kotlin Gradle 플러그인이 AGP 기본값 2.2.10에서 2.4.21로, KSP가 AGP 제약 2.2.10-2.0.2에서 2.3.14로 맞춰진 것을 확인했습니다.

처음 빌드는 `checkDebugAarMetadata`에서 멈췄습니다. Compose 1.13.0의 `ui-android`, `foundation-android`, `foundation-layout-android`, `animation-android`가 컴파일 SDK 37.1 이상을 요구했고 이 PC에는 37.0까지만 있었습니다. AAR 메타데이터로 확인한 최소 컴파일 SDK는 Compose 1.12.1이 37, Core 1.19.1이 37, Activity 1.13.0이 36입니다. 사용자가 "SDK Platform 37.1 설치 (권장)"를 골라 `sdkmanager`로 `platforms/android-37.1`을 설치했고(새 명령 형식은 `platforms;android-37.1`이 아니라 `platforms/android-37.1`), 라이선스 확인 창은 뜨지 않았습니다. 컴파일 SDK를 37.1로 정한 뒤 통과했습니다.

| 검사 | 결과 |
|---|---|
| `./gradlew --no-daemon :android:lintDebug :android:testDebugUnitTest :android:check :android:assembleDebug :android:assembleRelease` | 통과. Lint 오류 0, 경고 0(대상 SDK 알림은 정보). 테스트할 코드는 아직 없음 |
| 같은 명령을 빌드 생성물 없는 임시 사본에서 실행 | 통과(101개 작업 모두 실행) |
| 병합 매니페스트 | 권한은 `dev.forme.english.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` 하나, `TTS_SERVICE` 조회 선언 있음, `allowBackup="true"`, `dataExtractionRules` 연결 |
| 매니페스트 검사의 실패 경로 | 원본에 `INTERNET` 권한을 잠시 넣으면 `verifyDebugManifest`가 실패. `<queries>`를 빼거나 조회 이름을 `TTS_SERVICE_X`로 바꿔도 실패. 확인 뒤 원본으로 되돌림. 처음 검사는 글자 포함만 봐서 `TTS_SERVICE_X`를 통과시켰고, `<action>` 이름이 정확히 같은지 보도록 고친 뒤 다시 확인함 |
| 산출물 | `english-debug.apk`(versionName 0.0.1, versionCode 1), `english-release-unsigned.apk` |

가상 기기: Android 17(API 37) `sdk_gphone64_x86_64`(AVD `Medium_Phone_API_37.0`). 디버그 APK를 설치하고 실행했습니다. 화면에 "영어"와 "0.0.1"이 보였고 충돌 기록은 없었습니다. 첫 실행 시간(`am start -W`)은 4565ms였습니다. 빌드한 APK와 기기에서 받은 설치본의 SHA-256은 모두 `4dfb541c818e93cddd3123dad6becf3da4e3f18b862dd3bddc811c354e1a5521`입니다. 화면 캡처는 `android/build/qa/build-0.0.1/`에 있습니다.

미검증:

- Android 14(최소 버전) 가상 기기. 이 PC에는 API 34 시스템 이미지만 있고 그 이미지로 만든 가상 기기가 없습니다.
- 실제 휴대폰.
- 백업과 복원. 학습 기록 DB가 아직 없어 0.1.0 이후 `bmgr`로 확인합니다.
- 음성 읽기. [착수 전 최소 실험](research.md#착수-전-최소-실험)에서 확인합니다.

## 2026-11-29 0.2.0 학습 화면과 기록 확인

사용자 요청 "단어 복습부터"와 이어진 "이제 이후 작업은 별도 확인 없이 권장안으로 최종본까지 완성시켜주세요"로 단어 복습과 새 단어 익히기, 오늘의 지문, 기록 화면과 아래 탭, 학습 기록 저장(Room 구조 버전 1), 음성 읽기, 앱 이름 "밑줄"을 넣었습니다. 화면은 완성작 "밑줄"의 WordSession, ReadingSession, Record 화면을 옮겼습니다.

| 검사 | 결과 |
|---|---|
| 자동 검사 전체(빌드 생성물을 지운 뒤 실행) | 통과. Lint 오류 0, 경고 0. 테스트 43개 |
| 새 테스트의 실패 확인 | 다시 묻기 횟수 제한과 다른 문장 고르기를 잠시 없애자 `WordSessionTest` 2개가 실패. 되돌림 |
| 덮어 설치 | 0.1.0 위에 0.2.0을 `adb install -r`로 설치. 앱 이름이 "밑줄"로 바뀜 |
| 새 단어 익히기(첫날) | 기본 목록이 기술과 일반을 번갈아 deprecate, reluctant, arbitrary, inevitable, ambiguous 순으로 나옴. 설명 다섯 장 뒤 문제 10개. 첫 문제를 힌트 뒤 틀리게 고르자 오답 줄 빨강과 X, 정답 줄 초록과 체크, 노란 설명 칸, 끝의 "다시 1/1"이 나옴. 결과 화면에 deprecate 1/2, 나머지 2/2, "첫 복습은 내일(11월 30일)" |
| 기록(첫날 뒤 DB) | 단어 다섯 개가 단계 1, 다음 복습 2026-11-30. 답 11개가 모두 일정에 세지 않은 답으로 남음. 학습 한 번이 마친 상태로 241초 |
| 홈(첫날 뒤) | 1/2, "1일 연속", "오늘도 이어졌어요", 새 단어 판 "마쳤어요" |
| 다음 날 | 가상 기기 시각을 하루 뒤로 옮김(`cmd time_detector set_time_state_for_tests`). 홈에 단어 복습 5개(노랑), 오늘의 지문(먹색), 새 단어 익히기 5개(흰 판), 0/3 |
| 단어 복습 | 맞힌 단어에 "3일 뒤 복습", 틀린 단어에 "내일 복습" 배지와 "끝에 다른 문장으로 한 번 더 나와요". 중간에 닫기를 누르자 "답한 단어 2개는 저장됐어요…" 시트가 뒤 화면을 줄이고 어둡게 하며 올라왔고, 아래로 끌자 닫힘. 끝까지 마치자 "처음 답에서 5개 중 4개를 맞혔어요" |
| 기록(복습 뒤 DB) | 틀린 arbitrary는 단계 1에 2026-12-01, 나머지는 단계 2에 2026-12-03. 다시 묻기 답은 일정에 세지 않음 |
| 오늘의 지문 | day01 "How long a browser keeps a copy" 179단어. 낱말 round를 누르자 뜻 시트(round trip: 왕복)와 "단어장에 넣기", 넣은 뒤 본문에 형광 칠. 문제 넷 뒤 "맞힌 문제 2 / 4", "단어장에 넣은 단어 1개 round". 홈의 새 단어 판이 round를 먼저 냄 |
| 소리 | 이 가상 기기의 엔진은 Google 음성 서비스(`com.google.android.tts`). 지문 듣기를 누르자 Google 음성 엔진의 음성 출력(`CONTENT_TYPE_SPEECH`, 24kHz)이 시작되고 단추가 "지문 듣기 멈추기"로 바뀜. 다시 누르자 멈추고 "지문 듣기"로 돌아옴 |
| 기록 화면 | 이번 주 11분, 목표 210분 중 5%, 연속 2일, 복습한 단어 5개, 읽은 지문 1개, 일요일 5분과 오늘 6분 막대(오늘 먹색), 익히는 중 5, 달력 29일과 30일이 한 줄 형광펜으로 이어지고 30일에 오늘 테 |
| 백업과 복원 | 로컬 백업 전송으로 바꾼 뒤 `bmgr backupnow`(약 500KB 성공). 앱을 지우고 다시 설치하자 홈이 2/3, 2일 연속, 복습과 지문 마침 상태로 되살아남. 확인 뒤 백업 설정과 기기 시각을 되돌림 |

찾아 고친 것:

- 지문 낱말이 기본 링크 모양(보라색 밑줄)으로 보였습니다. 본문 색 그대로 두고 누르는 동안만 옅은 면을 깔도록 고쳐 다시 확인했습니다.
- 힌트 예문이 다음 문장이라 새 단어 익히기의 둘째 문제를 미리 보여 줬습니다. 완성작처럼 지금 문장이 아닌 첫 예문으로 고치고 테스트를 더했습니다.
- 처음 백업은 "Backup is not allowed"였습니다. 확인 직전에 앱을 강제 종료해 멈춘 상태였기 때문이고, 한 번 연 뒤에는 성공했습니다.

가상 기기: Android 17(API 37) `sdk_gphone64_x86_64`. 확인 중 화면 캡처는 `android/build/qa/sessions-0.2.0/`에 두었으나, 마지막 깨끗한 빌드(`clean`)가 `build` 폴더와 함께 지웠습니다. 최종 디버그 APK의 SHA-256은 `3c07c67d9297c8304fef90560ddc8406b4adafae38df2f5d921ca3e1509dc4fc`입니다. 이 APK는 확인에 쓴 빌드에 테스트 하나를 더한 뒤 다시 만든 것이고 앱 코드는 같습니다. 가상 기기에는 확인에 쓴 빌드가 설치돼 있습니다.

코드로만 확인: 오늘의 지문 문제 중 닫기 확인 시트(단어 복습과 같은 요소), 어두운 화면의 학습 화면과 기록 화면, 화면 회전 중 학습 유지, 앱 프로세스가 끝났을 때 열린 학습이 닫히고 낸 답이 남는 것.

미검증: 실제 휴대폰(갤럭시 S25, A16)과 그 기본 음성 엔진, Android 14 가상 기기, 비행기 모드에서의 소리, Google Drive 백업과 삼성 Smart Switch 이전, 학습 기록 구조 변환(아직 버전 1뿐).

## 2026-11-29 0.1.0 홈 확인

사용자 요청 "홈 화면 옮기기"로 오늘의레퍼런스 활용 절차(상황 C, 부분 새로 만들기, 이식)에 따라 완성작 "밑줄"의 홈을 Compose로 옮겼습니다. 완성작은 같은 PC에서 개발 서버로 띄워 375 × 812 크기의 밝은 화면과 어두운 화면을 캡처해 비교했습니다.

| 검사 | 결과 |
|---|---|
| 자동 검사 전체(빌드 생성물을 지운 뒤 실행) | 통과. Lint 오류 0, 경고 0. 테스트 25개(묶음 규칙 12, 실제 묶음 3, 오늘 할 일 10) |
| `TodayPlanTest`의 실패 확인 | 새 단어 순서를 기본 목록 먼저로, 연속 일수를 늘 오늘부터 세도록 잠시 바꾸자 해당 테스트 2개가 실패. 확인 뒤 되돌림 |
| 덮어 설치 | 0.0.1 위에 0.1.0을 `adb install -r`로 설치. 빌드한 APK와 기기 설치본의 SHA-256 모두 `b1fabc0013bf6e46aaee0d30969b4e0dfdd7d015083581cb6678b398853789ed` |
| 홈 표시(밝은 화면) | "오늘", 진행 원 0/2, "0일 연속", "하나만 마쳐도 오늘이 이어져요", 노란 "다음에 할 일 / 오늘의 지문 / 4문제" 판 아래 먹색 "새 단어 익히기 / 5개" 판. 완성작과 같은 배치(완성작은 기록이 있는 상태라 단어 복습 8개 판이 더 있음) |
| 홈 표시(어두운 화면) | 바탕 #161615, 둘째 판이 밝은 먹색으로 뒤집힘. 완성작의 어두운 화면과 같음 |
| 판 누름 | "학습 화면은 다음 버전에서 열려요" 안내가 뜸. 충돌 기록 없음 |
| 시작부터 홈 내용이 보이기까지 | 세 번 재어 1006, 1034, 1166ms(앱 프로세스 시작 포함, 화면 캡처 간격 약 300ms라 대략값). 그 사이 바탕색만 보임 |

가상 기기: Android 17(API 37) `sdk_gphone64_x86_64`. 화면 캡처는 `android/build/qa/home-0.1.0/`에 있습니다.

코드로만 확인: 판 누름의 0.95배 축소와 노랑 판의 누름 색, 진행 원이 0에서 그려지는 움직임. 기록이 없어 진행이 늘 0이므로 원이 그려지는 것은 보지 못했습니다. 이식한 화면의 AI 슬롭 검사(`taste.py refine`)는 웹 개발 서버를 대상으로 하는 도구라 Compose 화면에는 돌리지 않았습니다.

미검증: Android 14 가상 기기, 실제 휴대폰, 학습 기록이 있는 상태(복습 판, 마친 판, 연속 일수)의 화면. 기록이 있는 상태의 계산은 `TodayPlanTest`로만 확인했습니다.

## 2026-11-29 첫 학습 묶음 검사

사용자 요청 "첫 묶음 쓰기"로 [학습 묶음](pack.md)을 만들었습니다. 지문 28편은 AI 하위 작업 7개가 넷씩, 단어 1075개는 하위 작업 10개가 108개 안팎씩 나눠 썼습니다. 필요한 단어는 기본 목록 200개와 지문 낱말 뜻의 `word` id를 합쳐 정했습니다.

| 검사 | 결과 |
|---|---|
| `PackCheckTest`(검사 규칙 12개) | 통과. 검사 코드에서 근거 구절 검사와 오답 뜻 검사를 잠시 끄자 해당 테스트 2개가 실패하는 것을 확인하고 되돌림 |
| `PackContentTest`(실제 묶음) | 통과. 형식 규칙 위반 0건, 지문 28편(기술 14, 일상 14), 기본 목록 100개씩 |
| 자동 검사 전체(Lint, 테스트, 매니페스트, 디버그와 릴리스 빌드) | 통과. Lint 오류 0, 경고 0. 디버그 APK는 34.5MB, 묶음은 1.4MB |
| 정답 번호 분포(문제 112개) | 0번 35, 1번 42, 2번 35 |

작성 중 고친 것: 단어 작성 도중 일부 예문이 `meaning`에 없는 뜻으로 단어를 쓰는 것을 발견했습니다(예: 뜻은 "커밋"인데 예문은 "commit to a plan"). 복습은 예문을 보여 주고 `meaning`을 고르게 하므로 정답이 틀어집니다. 규칙을 [학습 묶음](pack.md#단어)에 더하고 10개 몫 모두 다시 맞췄습니다. 이 규칙은 기계로 검사하지 못합니다.

사람이 읽어 확인한 범위: 지문 3편(day01, day14, day27)의 본문과 문제, day14의 한국어 문제와 낱말 뜻 7개, 단어 8개의 뜻, 오답, 예문과 해석. 나머지 내용의 자연스러움, 기술 사실, 예문 뜻의 일치는 작성한 하위 작업의 보고와 형식 검사에 기대며 사람이 모두 읽지는 않았습니다. 화면이 아직 묶음을 읽지 않아 기기에서의 표시는 미검증입니다.
