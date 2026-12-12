# 동영상 앱 QA

공통 절차는 [QA 절차](../../../docs/qa.md)를 따릅니다. 이 문서는 동영상 앱의 조작 도구와 확인 항목을 다룹니다.

## 실행 전

- 대상 기기의 식별자, 모델, Android 버전과 가상 기기 여부를 확인합니다. 연결된 기기가 여러 개면 ADB 명령마다 대상을 지정합니다.
- 검사할 APK의 SHA-256을 기록합니다.
- 샘플의 식별값, 파일 형식, 영상과 음성 압축 방식, 자막, 길이와 해상도를 기록합니다. 도구가 있으면 `ffprobe`로 확인합니다.
- 증거 폴더는 `apps/video/android/build/reports/qa/<시각>/`에 만듭니다. 예: `apps/video/android/build/reports/qa/20261114-173000/`.
- 영상과 자막 원본을 변경하지 않습니다. 기존 재생 기록과 파일 접근 권한을 보존해야 하는 검사는 앱 삭제나 데이터 초기화 없이 진행합니다.

## A16에서 재생 위치를 바꿀 때 멈추는 구간 조사

**2026-12-12 사용자 확인으로 조사를 마쳤다.** 아래는 같은 증상이 다시 나타날 때 참고할 절차다. 영상 위를 짧게 끌 때와 재생바를 눌렀을 때의 결과를 구분한다. [제품 확인 결과](verification.md#2026-12-12-a16-재생바-이동과-이어보기-0120)와 비교할 때는 만든 시험 영상만 열고 재생 중과 일시정지 중에 같은 시각을 누른다. 12초마다 기준 장면이 있는 아래 456초 영상에서 약 52초부터 88.889초를 누르면 재생 중에는 84초, 일시정지 중에는 약 88.9초가 보여야 한다. 재생바를 끌 때는 정확한 시각을 유지한다. S25에서는 재생 중 눌러도 정확한 시각을 요청한다.

**기존 증상 조사 절차** [사용자가 확인한 증상과 결정](scope.md#다음-작업)을 기준으로 삼는다. 기기를 연결하지 못한 경우 [가상 기기 결과](verification.md#2026-12-12-빠른-이동과-mx-플레이어의-화면-변화-비교)와 실기 결과를 구분해 둔다.

1. `adb devices -l`에서 A16을 골라 식별자를 `QA_SERIAL`에, 위에서 만든 증거 폴더 경로를 `QA_DIR`에 넣는다. 이후 모든 명령에 `-s "$QA_SERIAL"`을 붙인다. 설정에서 모델과 Android 버전을 확인하고 `adb -s "$QA_SERIAL" shell dumpsys package dev.forme.video`에서 `versionName`과 `versionCode`만 뽑는다. 가능하면 `pm path`가 가리키는 설치 파일의 SHA-256도 기록한다. 재설치로 시작하지 않는다. 업데이트가 필요하면 서명이 같은 빌드를 덮어 설치하고 거절되면 서명 불일치인지 확인한다. 서명이 다르면 기존 설치본을 만든 머신에서 다시 빌드한다. 앱과 데이터는 지우지 않는다.
2. 사용자가 보던 영상이 있으면 1배속으로 평소 재생, 화면 한 번 눌러 재생바만 표시, 영상 위에서 짧게 가로로 끌기, 재생바의 특정 위치 누르기를 구분한다. 정확한 시각을 기억하지 못해도 된다. 앞뒤 여러 지점에서 정상 구간과 멈추는 구간을 하나씩 찾고 각각 같은 출발 위치와 방향으로 세 번씩 반복한다. 원본 파일과 접근 권한을 보존하고 시험 전 위치를 적어 둔다.
3. 설치본에서 멈춘 구간을 **끌기 측정 앱**(`dragclock`)으로 다시 연다. 다른 앱의 연결 프로그램으로 열어야 손을 뗀 입력도 기록된다. `adb -s "$QA_SERIAL" logcat -v raw -s DragClock:I '*:S'`를 입력 전에 시작하고 측정 앱의 현재 실행 기록만 대조한다. `touch 1`은 손을 뗀 입력, `armed`는 끌기 인식, `timer`는 미리보기 시작, `finish`는 종료 처리다. `request`에는 요청과 반환 시각, 빠른 이동 여부, 목표 시각, 반환값이 차례로 찍힌다. 마지막 요청의 `true`는 빠른 이동, `false`는 정확한 이동이다. 반환값이 음수이거나 기록이 없으면 성공으로 세지 않는다. [시각 해석 예시](verification.md#2026-12-12-가로-끌기-입력과-이동-방식-확인)
4. 손을 뗀 때, 실제 요청, 도착 장면이 처음 보인 때, 다음 장면으로 진행한 때와 소리 복귀를 나눠 기록한다. 끌기 측정 앱만으로 화면 시각은 알 수 없다. 시험 영상의 녹화에서 장면 번호를 대조하고 원본은 필요한 범위에서 현장에서만 확인한다. 녹화 없이도 반복해 부하 영향을 구분한다. MX가 설치돼 있으면 같은 영상, 같은 목표 시각과 방향으로 비교하고 MX 버전, HW/HW+/SW 표시와 빠른 탐색 설정을 남긴다. 두 앱의 같은 끌기 거리가 같은 위치를 뜻하지 않는다.
5. 빠른 이동 요청이 확인된 회차에서 멈추면, 기기가 지원하는 경우 `adb -s "$QA_SERIAL" shell atrace --list_categories`로 `video`와 `gfx` 지원을 확인한다. `adb -s "$QA_SERIAL" shell atrace --async_start -b 32768 video gfx`로 시작하고 재현 직후 `adb -s "$QA_SERIAL" exec-out atrace --async_stop > "$QA_DIR/seek.trace"`로 끝낸다. 재생기 요청부터 첫 기준 장면이 영상 처리기로 들어가기까지, 처리 완료까지, 영상이 화면으로 전달되기까지를 구분한다. 12월 12일 가상 기기에서는 각각 `CCodecBufferChannel::queue`, `onWorkDone`, 해당 SurfaceView의 `onFrameAvailable`을 대조했다. A16에서 보이지 않는 단계는 미확인으로 둔다. 파일 읽기 위치 변화만으로 읽기 완료를 단정하지 않는다.
6. 정확한 이동이면 앞선 기준 장면에서 목표까지의 간격과 지연이 함께 늘어나는지 대조한다. 가상 기기에서는 1분 35.5초로 이동할 때 빠른 방식이 1분 24초부터 시작했다. 속도와 실제 도착 위치를 같이 적는다. [검증 기록](verification.md)과 [QA-041](qa-issues.md#qa-041-갤럭시-a16에서-끌기-비교-때-장면만-끊김)에 기기, 앱, 파일 형식, 시작과 목표 및 실제 도착 시각, 반복 결과, 확인된 단계와 남은 가설을 남긴다. 재현되지 않으면 시도한 조건만 기록한다.

같은 기기를 쓸 때 이전 출력 확인에서 빠진 뒤로 가기 전환(QA-042), 홈이나 다른 앱에 다녀온 뒤 검은 화면의 지속 시간, 끝까지 재생하고 복귀했을 때 마지막 장면이 남는지도 따로 기록한다. 끊김 문제와 구분한다.

### 측정 앱 다시 만들기

12월 12일의 앱과 영상은 `apps/video/android/build/reports/qa/20261212-*` 아래에 있다. 빌드 폴더를 정리하면 사라질 수 있다. 아래 변경 파일은 각각 **수정 전 0.11.1 사본 하나에만** 적용한다. 제품 소스나 같은 사본에 차례로 적용하지 않는다.

| 용도 | 변경 파일과 앱 식별자 | 실행 조건 |
| --- | --- | --- |
| A16에서 실제 입력과 요청 대조 | [drag-timing.patch](evidence/seek-2026-12-12/drag-timing.patch), `dev.forme.video.dragclock` | 사용자 조작으로만 이동한다. |
| 재생바를 한 번 누를 때 빠른 이동 실험 | [tap-timing.patch](evidence/seek-2026-12-12/tap-timing.patch), `dev.forme.video.tapclock` | 재생 중 손가락으로 한 번 누를 때만 빠르게 이동한다. [A16 비교](verification.md#2026-12-12-a16-재생바-빠른-이동-실험) |
| 재생바 이동 거리에 따라 방식 선택 | [tap-distance.patch](evidence/seek-2026-12-12/tap-distance.patch), `dev.forme.video.tapclock` | 앞뒤 12초 이내는 정확하게 이동한다. 첫 실험과 같은 앱에 덮어 설치한다. [A16 비교](verification.md#2026-12-12-a16-재생바-거리별-이동-실험) |
| 이동 방향에 맞는 기준 장면 선택 | [tap-direction.patch](evidence/seek-2026-12-12/tap-direction.patch), `dev.forme.video.tapclock` | 재생바를 누르면 목표 앞뒤의 기준 장면을 조회한다. 앞선 실험 앱에 덮어 설치한다. [A16 비교](verification.md#2026-12-12-a16-재생바-이동-방향과-기준-장면-선택-실험) |
| 이동 거리보다 큰 도착 오차 제한 | [tap-error.patch](evidence/seek-2026-12-12/tap-error.patch), `dev.forme.video.tapclock` | 기준 장면과 목표 사이의 차이가 이동 거리보다 크면 눌렀던 시각을 요청한다. 앞선 실험 앱에 덮어 설치한다. [A16 비교](verification.md#2026-12-12-a16-재생바-도착-오차-제한-실험) |
| 정확한 이동과 영상 처리 설정 비교 | [tap-decode.patch](evidence/seek-2026-12-12/tap-decode.patch), `dev.forme.video.tapclock` | [비교 조건](verification.md#2026-12-12-a16-영상-처리-설정과-재생바-끊김-비교)에 따라 화면을 완전히 닫은 뒤 같은 파일을 다시 연다. |
| 끊김을 줄이는 실험 5 | [tap-smooth.patch](evidence/seek-2026-12-12/tap-smooth.patch), `dev.forme.video.tapclock` | 비교용 앱 위에 설치한다. 하드웨어 가속을 끄고 재생 중 누를 때 방향에 맞는 기준 장면을 고른다. |
| 빠른 이동의 화면과 소리 측정 | [fast-stage.patch](evidence/seek-2026-12-12/fast-stage.patch), `dev.forme.video.faststage` | 아래 96초 시험 영상 전용이다. 95.9~96.2초 파일이면 자동으로 이동한다. |
| 30개 위치에서 두 방식 비교 | [measurement.patch](evidence/seek-2026-12-12/measurement.patch), `dev.forme.video.seek1212` | 아래 456초 시험 영상 전용이다. 450초를 넘는 파일이면 자동으로 이동한다. |

저장소 루트에서 다음과 같이 원본 소스를 새 임시 폴더에 풀고 측정 앱을 만든다. Mac에서 JDK 17과 Android SDK 36, Build-Tools 36.0.0이 설치돼 있는지 확인한다. `JAVA_HOME`과 `ANDROID_HOME`은 각각 해당 JDK와 SDK 경로로 설정한다. `patch`가 실패하면 설치하지 않는다.

```sh
evidence="$PWD/apps/video/docs/evidence/seek-2026-12-12"
work=$(mktemp -d) &&
git archive 1952a783:apps/video android gradle gradlew gradle.properties build.gradle.kts settings.gradle.kts | tar -x -C "$work" &&
patch -d "$work" -p1 < "$evidence/drag-timing.patch" &&
(cd "$work" && ./gradlew --offline :android:assembleRelease) &&
apk="$work/android/build/outputs/apk/release/android-release.apk" &&
shasum -a 256 "$apk"
```

로컬에 의존성이 없으면 오프라인 빌드는 실패한다. 설치 전 `aapt dump badging`으로 위 식별자와 버전 0.11.1(1101)을 대조한다. 기기와 설치 대상을 확인한 뒤 `adb -s "$QA_SERIAL" install -r "$apk"`로 해당 측정 앱만 설치한다. 자동 측정은 파일마다 측정 앱을 새로 실행해 처음부터 연다. `faststage`는 `DragClock`, `seek1212`는 `Seek1212` 기록에서 요청 방식과 `done`을 확인한다. 소리 크기는 시험용 기기에서 해당 앱의 녹음 권한이 허용된 경우만 측정한다. 권한이 없거나 표본이 -1이면 무음 판정을 하지 않는다. [원본 측정과 한계](verification.md#빠른-이동을-요청한-뒤의-화면과-소리)

### 96초와 456초 시험 영상 복구

Python 3과 FFmpeg 9.0.2에서 사용한 조건이다. 빈 폴더에서 아래 Python 코드를 실행한다. 기존 파일이 있으면 덮어쓰지 않는다. [96초 파일 6개의 해시와 기준 장면 수](evidence/seek-2026-12-12/fast-files.txt), [456초 파일의 해시](verification.md#두-제품-앱에서-같은-구간-끌기)를 비교한다. 생성 환경이 달라 파일이 다르면 두 앱에 같은 파일을 쓰고 새 해시를 남긴다.

```python
import subprocess

def make_video(name, seconds, height, interval):
    filters = ["drawbox=x=80:y=180:w=1250:h=100:color=black:t=fill"]
    for bit in range(15):
        filters.append(
            f"drawbox=x={100 + 80 * bit}:y=195:w=60:h=70:color=white:t=fill:"
            f"enable='bitand(n,{1 << bit})'"
        )
    short = seconds == 96
    if short:
        filters.append(f"scale={height * 16 // 9}:{height}")
    gap = str(30 * interval)
    subprocess.run([
        "ffmpeg", "-loglevel", "error", "-n",
        "-f", "lavfi", "-i", "testsrc2=size=1920x1080:rate=30",
        "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
        *(["-filter_threads", "2"] if short else []),
        "-t", str(seconds), "-vf", ",".join(filters),
        "-c:v", "libx264", "-preset", "veryfast", "-threads", "4" if short else "5",
        "-b:v", "4M", "-g", gap, "-keyint_min", gap, "-sc_threshold", "0",
        "-c:a", "aac", "-b:a", "96k", name,
    ], check=True)

for height in (720, 1080):
    for interval in (1, 4, 12):
        make_video(f"p{height}g{interval}.mkv", 96, height, interval)
make_video("seek1212.mkv", 456, 1080, 12)
```

초당 30장이다. 1920×1080 기준으로 높이 230, 가로 130부터 80픽셀 간격인 15개 지점의 흰 칸을 왼쪽부터 1, 2, 4 순으로 더하면 장면 번호다. 해상도가 다르면 영상 영역에 맞춰 좌표를 비례 조정한다. 아래 2시간짜리 영상은 번호가 반복되므로 이 자동 측정에 쓰지 않는다.

### MX 플레이어 확보와 검증

실기에서는 기존 설치본의 버전과 설정부터 기록한다. [공식 배포 페이지](https://mx.j2inter.com/download)에서 연결하는 [Google Play](https://play.google.com/store/apps/details?id=com.mxtech.videoplayer.ad)를 우선한다. 12월 12일에는 가상 기기에서 스토어를 열 수 없어 제삼자 배포처인 APKPure에서 무료판을 받았다. 이 Mac의 검사본은 `20261212-fast.*/MX-Player-3.7.1.apk`다. 다시 받은 파일은 설치 전에 다음을 확인한다.

- 당시 사용한 APKPure 다운로드 경로는 `https://d.apkpure.net/b/APK/com.mxtech.videoplayer.ad?version=latest`다. 최신판을 가리키므로 같은 파일을 보장하지 않는다.
- Android SDK의 `apksigner verify --verbose --print-certs`로 서명 검증 성공과 인증서 SHA-256 `0d9b4c778672e753d45aba4f10df31e1d10bf75b1245469131ef01b82f0f91b6`을 확인한다. [이전 버전의 공개 지문](https://www.apkmirror.com/apk/amazon-mobile-llc/mx-player/mx-player-1-97-8-release/mx-player-1-97-8-2-android-apk-download/)과 대조한 값이다. 검증 실패나 지문 불일치 시 설치를 보류한다.
- `aapt dump badging`에서 식별자 `com.mxtech.videoplayer.ad`, 버전과 기기 호환성을 확인한다. `shasum -a 256`으로 [3.7.1 검사본](verification.md#두-제품-앱에서-같은-구간-끌기)과 같은 파일인지 확인한다. 당시 모든 파일 접근은 시험 영상만 둔 오프라인 임시 기기에 한해 허용했다.

## 2시간짜리 탐색 시험 영상 만들기

별도 영상 없이 [생성 스크립트](../scripts/make-seek-sample.py)로 만든다. Python 3과 `ffmpeg`, `ffprobe`가 명령 경로에 있어야 한다. FFmpeg에는 `libx264`와 AAC 인코더가 필요하다. 출력용으로 3GB 이상의 빈 공간을 준비한다. 저장소 루트에서 아직 없는 출력 폴더 이름을 지정한다. 아래 예는 현재 위치의 `seek-qa` 폴더에 쓴다. 저장소 밖 경로도 지정할 수 있다.

```sh
python3 apps/video/scripts/make-seek-sample.py seek-qa
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate -of compact seek-qa/seek-probe-2h.mp4
```

Windows에서 Python 실행기가 `py`이면 첫 명령의 `python3`을 `py -3`으로 바꾼다. 생성기는 Python 표준 라이브러리만 사용한다.

1. `segment.mp4`에 움직이는 시험 무늬 32초와 440Hz 소리를 만든다. 영상은 1280×720 H.264, 초당 30장, 기준 화면 간격 120장(4초)이다. 영상 목표 전송률은 2,150kb/s, 음성은 48kHz AAC 96kb/s이며 자막은 없다.
2. 검은 띠 위 열한 칸은 왼쪽부터 1, 2, 4 순서로 값이 두 배가 된다. 흰 칸의 값을 더하면 현재 장면 번호다. 0부터 959까지 센 뒤 다음 32초 구간에서 다시 시작한다. 이동 전후 장면이 반복 구간을 넘으면 앱의 재생 시각도 함께 읽는다.
3. FFmpeg가 짧은 파일의 압축된 영상과 음성을 반복 복사해 `seek-probe-2h.mp4`를 만든다. 이 파일을 시험 기기에서 연다. 위 확인 명령에서 영상 `h264`, `1280×720`, `30/1`, 음성 `aac`, 길이 약 7,200초, 크기 약 2.07GB가 나와야 한다.

2026-12-07 macOS의 FFmpeg 9.0.1에서 다시 만든 파일은 7,200.083초, 2,066,720,526바이트였고 짧은 파일에서 장면 번호 960개가 순서대로 복원됐다. 처음 측정한 파일은 2,067,126,328바이트였다. 변경 전후 속도를 비교할 때는 한 번 생성한 파일을 양쪽에 복사해 같은 파일로 잰다. [첫 측정 기록](verification.md#2026-12-07-긴-영상에서-화면을-끈-뒤-재생이-이어지기까지-081)

## 조작 방법

Android QA는 ADB를 기본으로 사용합니다. ADB는 개발 머신에서 가상 기기나 Android 기기에 명령을 보내는 도구입니다. Android Studio는 빌드, 기기 실행과 화면 확인에 사용합니다.

화면 요소는 `uiautomator dump`로 가져오고, 실제 표시는 `screencap`으로 확인합니다. 회전이나 파일 선택기 전환 후에는 좌표를 다시 구합니다.

재생 버튼을 누른 직후 정해진 시간만 기다리고 성공으로 처리하지 않습니다. 재생 준비, 시간 진행과 영상 변화를 확인한 뒤 다음 조작으로 넘어갑니다. 이른 일시정지처럼 준비 중 조작을 검사하려는 경우에는 그 조건을 따로 남깁니다.

측정처럼 화면 확인 없이 좌표 입력을 이어 보내는 묶음은, 빌드를 바꾸거나 앱을 다시 연 뒤 보내기 직전에 재생 앱이 앞에 있고 시험 영상의 장면 번호가 실제로 진행하는지 확인합니다. 오류 화면이나 기기 홈에 들어간 입력은 측정에서 뺍니다.

### ADB 명령 예시

다음은 macOS에서 SDK가 기본 경로에 있는 경우의 예시입니다. Windows에서는 Git Bash에서 첫 줄만 `ADB="$LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe"`로 바꿔 실행합니다. PowerShell에서는 `screencap` 출력이 깨지므로 이 예시를 쓰지 않습니다. 기기 식별자는 `devices -l` 결과에서 고르고, 증거 경로는 실행마다 새로 정합니다. 아래 기기와 경로를 그대로 반복 사용하지 않습니다.

```bash
ADB="$HOME/Library/Android/sdk/platform-tools/adb"
"$ADB" devices -l
QA_SERIAL="emulator-5554"
QA_DIR="apps/video/android/build/reports/qa/20261114-173000"
mkdir -p "$QA_DIR"

"$ADB" -s "$QA_SERIAL" shell getprop ro.build.version.release
"$ADB" -s "$QA_SERIAL" shell getprop ro.build.version.sdk
"$ADB" -s "$QA_SERIAL" shell wm size
"$ADB" -s "$QA_SERIAL" shell pm path dev.forme.video

"$ADB" -s "$QA_SERIAL" shell uiautomator dump /sdcard/for-me-qa.xml
"$ADB" -s "$QA_SERIAL" pull /sdcard/for-me-qa.xml "$QA_DIR/01-before.xml"
"$ADB" -s "$QA_SERIAL" exec-out screencap -p > "$QA_DIR/01-before.png"
```

현재 화면 요소에서 확인한 좌표를 `shell input tap X Y`에 전달합니다.

`shell input keyevent 4`는 뒤로 가기, `shell input keyevent 3`은 홈으로 이동합니다. 강제 종료를 검사할 때는 `shell am force-stop dev.forme.video`, 다시 실행할 때는 `shell am start -W -n dev.forme.video/.MainActivity`를 사용합니다. 종료 방법마다 저장 시점이 다를 수 있으므로 일반 닫기와 강제 종료를 구분해 기록합니다.

화면 회전은 먼저 `shell cmd window user-rotation`으로 현재 설정을 기록합니다. `shell cmd window user-rotation lock 1`은 가로, `lock 0`은 세로 방향을 고정합니다. 검사 후에는 기록한 설정을 복원합니다. 기존 설정이 `free`인 경우에만 `shell cmd window user-rotation free`로 되돌립니다.

덮어 설치는 같은 앱 식별자와 서명 키를 가진 APK에 `install -r`을 사용합니다. 테스트 전용 APK로 확인되거나 `INSTALL_FAILED_TEST_ONLY`가 나오면 `install -r -t`를 사용합니다. 서명이나 버전 문제로 설치가 거절되면 원인을 기록하고, 앱 삭제로 우회하지 않습니다.

설치 직후의 첫 재생은 앱을 지우거나 데이터를 초기화하지 않고 흉내 냅니다. 디버그 APK에서는 `run-as`로 앱 데이터 중 libVLC 글꼴 캐시와 예열 기록만 지울 수 있습니다. 둘 다 지우면 설치 직후처럼 앱을 켤 때 예열이 다시 돌고, 캐시만 지우면 예열 없이 재생기가 직접 캐시를 만듭니다. 이어보기 기록과 파일 권한은 그대로 남습니다. 휴대폰에 설치하는 릴리스 APK에는 `run-as`를 쓸 수 없습니다. 코드를 줄인 릴리스에서 첫 재생을 확인하려면 저장소 밖 사본에서 앱 식별자만 바꾼 릴리스를 따로 설치해 처음 실행합니다. 제품 앱의 데이터는 지우지 않습니다.

```bash
"$ADB" -s "$QA_SERIAL" shell am force-stop dev.forme.video
"$ADB" -s "$QA_SERIAL" shell run-as dev.forme.video rm -rf app_vlc/.cache/fontconfig shared_prefs/vlc_warmup.xml
```

캐시를 만드는 시간은 같은 기기에서도 크게 달라집니다. 1초마다 `screencap`으로 화면을 수집하면 그 부하 때문에 더 길어졌으므로, 시간은 로그로 재고 화면은 필요한 시점에만 수집합니다. 재생 요청은 `MediaFocusControl`의 `requestAudioFocus` 로그, 첫 영상 출력은 `libvlc vout display` 로그, 예열 완료는 `run-as`로 읽은 `shared_prefs/vlc_warmup.xml`에 `font_cache_ready`가 `true`로 남았는지로 확인합니다. 가상 기기에서는 `vlc-font-cache` 스레드가 캐시를 쓸 때 남기는 SELinux 거부 로그로 완료 시각도 알 수 있지만, 실제 휴대폰에서는 이 로그가 남지 않을 수 있습니다.

## 확인 항목

- 파일 선택과 취소: 시스템 선택기로 샘플을 열고, 취소 시 기존 화면과 기록이 유지되는지 확인합니다.
- 재생과 조작: 시간과 영상의 변화를 확인하고, 일시정지 동안 위치와 장면이 유지되는지 본 뒤 재개와 위치 이동을 확인합니다. 소리는 실제로 듣거나 출력 증거를 확보한 경우만 통과로 기록합니다.
- 홈과 보관함: 최근 영상, 썸네일과 이어보기 표시, 제목 검색과 검색 결과 없음을 확인합니다. 긴 제목과 여러 기록에서도 재생 동작에 접근할 수 있어야 합니다. 빈 목록 검사는 기존 기록을 지우지 않는 별도 환경에서 수행합니다.
- 터치 재생: 영상 영역을 눌러 재생과 일시정지가 양방향으로 전환되는지 확인합니다. 조작이 숨겨진 상태의 터치도 재생 상태를 바꿉니다. 재생바 드래그와 10초 이동, 재생 버튼 입력이 영상 터치로 중복 처리되지 않아야 합니다.
- 화면 잠금: 자물쇠를 누른 뒤 영상 영역과 기존 버튼 위치를 누르고 재생바 위치를 드래그합니다. 잠그기 전 재생 또는 일시정지 상태가 유지돼야 합니다. 화면 터치와 뒤로 가기는 해제 버튼만 표시하며, 해제 버튼을 눌러야 조작이 돌아와야 합니다. 재생 중과 일시정지 중 각각 확인합니다.
- 화면 전환: 재생 중과 일시정지 상태를 각각 회전하고, 홈으로 이동했다 복귀합니다. 장면, 위치, 길이, 재생 의도와 조작 가능 상태를 확인합니다. 잠금 상태에서도 회전 후 잠금 유지와 해제를 확인합니다.
- 접근성: 큰 글자에서 제목과 버튼이 겹치지 않는지 확인합니다. TalkBack의 터치 탐색 중 잠금 해제 버튼이 계속 표시되고 실행 가능한지 확인합니다.
- 이어보기: 위치를 기록한 뒤 영상을 닫거나 앱을 종료합니다. 다시 실행하고 최근 영상을 열어 저장한 위치에서 재생되는지 확인합니다. 기록이 목록에 남는 것만으로 통과하지 않습니다.
- 설치 직후 첫 재생: 위 방법으로 글꼴 캐시를 지우고 앱을 켜자마자 재생합니다. 기다리는 동안 준비 문구가 재생 버튼과 겹치지 않고 보이는지, 첫 장면이 나오면 사라지는지, 그다음 영상은 바로 시작하는지 확인합니다.
- 업데이트: 설치 전후 APK 식별값을 남기고 덮어 설치한 뒤 파일 접근과 이어보기를 확인합니다. 같은 APK 재설치와 다른 버전 업데이트, 저장 구조 변경 검증을 구분합니다.
- 실패 대응: 권한 거절과 취소, 검사용 파일의 이동과 삭제, 지원하지 않는 파일에서 안내와 재선택을 확인합니다.

전체 파일 지원과 실제 기기 호환성은 샘플 하나나 가상 기기 결과로 확정하지 않습니다. 자막, 소리, 재생 완료, 기기 재시작과 성능 등 세부 항목은 [검증 기록](verification.md#검사-항목)을 따릅니다.

## 증거

- 화면 PNG와 화면 요소 XML은 서로 다른 시점에 수집됩니다. 재생 중 시간이 다르면 수집 순서를 고려하고, 정확한 상태 비교가 필요하면 일시정지한 뒤 수집합니다.
- 원본 보존을 검사할 때는 재생 전후 파일 해시를 비교합니다. 검사 중 바꾼 회전 설정은 원래 값으로 되돌립니다.
