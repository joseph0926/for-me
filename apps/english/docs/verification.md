# 영어 학습 앱 검증 기록

## 2026-11-29 0.4.0~0.6.0 사용 피드백 반영 확인

[사용 피드백 반영](scope.md#사용-피드백-반영)의 세 버전을 한 번에 만들고 0.6.0 빌드로 확인했습니다. 0.4.0과 0.5.0은 따로 기기에 설치하지 않았습니다(0.4.0은 자동 검사와 빌드까지).

| 검사 | 결과 |
|---|---|
| Android 자동 검사(빌드 생성물을 지운 뒤 실행) | Lint, 디버그와 릴리스 매니페스트 검사, 디버그와 서명하지 않은 릴리스 APK 빌드 통과. JVM 테스트 70개(묶음 규칙 16, 실제 묶음 4, 출제 순서 9, 문제 형식 8, 짧은 글 판 5, 오늘 할 일 10, 단어 회차 12, 기록과 지문 6) |
| 새 테스트의 실패 확인 | 출제 순서를 예전 배치로 되돌리자 순서 테스트 9개 중 5개, 단계별 형식을 모두 고르기로 하고 쓰기 채점을 정확히 같은 글자로만 바꾸자 형식 테스트 4개, 짧은 글 판의 마침 조건과 다음 글 고르기를 바꾸자 3개, 짧은 글 검사를 끄자 묶음 규칙 테스트 3개, 자리 기준 순서 점수를 예전 점수로 되돌리자 1개가 실패. 모두 되돌림 |
| 짧은 글 56편 | AI 하위 작업 7개가 4일치씩 썼습니다. 임시 검사(scratchpad의 Node 스크립트)와 `PackContentTest` 통과. 평균 71단어, 정답 위치 0번 36, 1번 35, 2번 41 |
| 덮어 설치와 기록 구조 변환 | 0.3.0(기록: 답 17, 학습 회차 4, 복습 단계 5, 단어장 1, 구조 버전 1) 위에 0.6.0을 `adb install -r`. 구조 버전 2, 무결성 검사 통과, 답에 `format` 칸이 생기고 17개 모두 `choice`, 네 표의 기존 행이 0.3.0과 같음 |
| 짧은 글(11월 29일) | 홈에 "다음에 할 일 / 짧은 글 / 2편"이 오늘의 지문 앞에 나옴. 첫 글 short01-tech 67단어가 한 화면에 들어옴. 요지 맞힘, 세부 틀림, "짧은 글을 마쳤어요 1 / 2". 판이 "1편"으로 줄고 둘째 글은 short01-daily. 문제 도중 닫기에 "짧은 글을 그만할까요?" 시트. 두 편 뒤 판이 "마쳤어요", 진행 2/3 |
| 복습 쓰기(12월 3일로 시각 옮김) | 단계 1 단어는 고르기, 단계 2 단어 넷은 쓰기. 입력 전 "확인" 꺼짐, 힌트 "r _ _ _ _ _ _ _ _ (9글자)", 자판은 소문자로 시작하는 영어 자판과 완료 키. 완료 키로 제출. 맞음(초록 입력줄과 형광펜 문장), 틀림("이 문장에서는 ambiguous", 끝에 다른 문장의 쓰기로 다시 물음), 원형 `deprecate`로 써도 맞고 "이 문장에서는 deprecated", 대문자로 시작한 `Inevitable`도 맞음. DB 답 형식이 `choice` 1, `spell` 5(다시 묻기 1은 일정에 세지 않음) |
| 새 단어 순서(12월 3일, 0.6.0 첫 빌드) | 설명 implicit, elaborate, explicit, considerable, round. 첫 문제(고르기) elaborate, considerable, explicit, implicit, round. 둘째 문제(쓰기) explicit, elaborate, considerable, implicit, round. 설명과 문제가 섞여 나옴. 조작 스크립트가 결과 화면의 확인을 누르지 않아 이 회차는 저장되지 않음 |
| 복습 배열(12월 10일) | 단계 3 단어 둘이 배열. 섞인 카드, 놓은 카드는 밑줄 위, 모두 놓기 전 "확인" 꺼짐. 일부러 틀린 inevitable은 끝에 다른 문장의 배열로 다시 나와 맞힘. 맞은 화면에 형광펜 정답 문장과 "2주 뒤 복습" 배지. 결과 deprecate "2주 뒤 복습", inevitable "내일 복습". DB에 `arrange` 답 3개(다시 묻기 1은 일정에 세지 않음) |
| 새 단어 순서(12월 10일) | 설명 explicit, implicit, round, considerable, elaborate. 첫 문제 explicit, implicit, round, elaborate, considerable. 확인까지 눌러 다섯 단어가 단계 1, 첫 복습 12월 11일로 저장 |
| 새 단어 순서(12월 11일, 최종 빌드) | 설명 compensate, preceding, postpone, subsequent, reimburse. 첫 문제 subsequent, postpone, preceding, reimburse, compensate(같은 자리 0개). 둘째 문제 subsequent, reimburse, postpone, compensate, preceding(첫 문제와 같은 자리 1개) |

찾아 고친 것:

- 쓰기 문제의 빈칸 밑줄 수가 정답 글자 수와 같아 힌트 없이 길이가 드러났습니다. 밑줄을 고정 길이로 바꾸고 테스트를 더했습니다.
- 쓰기와 배열 문제에 고르기 문제의 "다음 복습 시점" 배지가 없었습니다. 두 형식에 넣고 배열 화면에서 "2주 뒤 복습"을 확인했습니다. 쓰기 화면은 같은 요소라 코드로만 확인했습니다.
- 12월 10일 첫 문제 순서의 앞 세 단어가 설명 순서와 같아 순서대로처럼 보였습니다. 전체 순서가 다르기만 하면 통과하던 점수를 같은 자리에 오는 단어 수로 바꾸고, 단어 다섯 개면 두 쌍 모두 같은 자리 단어가 하나 이하라는 테스트를 더했습니다. 12월 11일 회차에서 다시 확인했습니다.

기기 시각은 `cmd time_detector set_time_state_for_tests`로 옮겼고 확인 뒤 실제 시각으로 되돌렸습니다. 가상 기기: Android 17(API 37) `sdk_gphone64_x86_64`. 최종 디버그 APK와 기기 설치본의 SHA-256은 모두 `27de0aa8d16154ee622d7cb78423c507d14dd23eb7d771b10a314039420ad886`입니다. 화면 캡처는 `android/build/qa/feedback-0.6.0/`에 있습니다. 첫 확인 빌드의 캡처이고, 배열 캡처는 두 번째 빌드입니다. 문제 화면 조작은 scratchpad의 임시 Python 스크립트(화면 글자를 읽어 묶음에서 정답을 찾아 누름)로 했습니다.

코드로만 확인: 어두운 화면의 쓰기와 배열 화면, 쓰기 화면의 복습 배지, 화면 회전 중 입력 유지(`rememberSaveable`), 배열 문제를 일부러 틀린 화면(같은 이름 캡처가 다시 묻기 화면으로 덮어써짐).

미검증: 실제 휴대폰(갤럭시 S25, A16), 한글 자판을 쓰던 상태에서 쓰기 칸을 눌렀을 때 영어 자판으로 바뀌는지(이 가상 기기에는 영어 자판만 있음), 삼성 키보드의 자동 수정 끄기, Android 14 가상 기기, 짧은 글과 쓰기, 배열을 더한 뒤 하루 공부 시간이 30분 안쪽인지(실사용 기록 필요).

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
