"""빈 출력 폴더를 새로 만들어 재생 위치 이동 시험용 MP4를 생성한다."""

import argparse
import subprocess
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="새로 만들 출력 폴더")
    output = parser.parse_args().directory
    output.mkdir()

    # 왼쪽부터 1, 2, 4, ... 값의 칸을 켜서 각 장면의 번호를 화면에 남긴다.
    filters = ["drawbox=x=80:y=180:w=620:h=80:color=black:t=fill"]
    for bit in range(11):
        x = 100 + 50 * bit
        filters.append(
            f"drawbox=x={x}:y=196:w=30:h=42:color=white:t=fill:"
            f"enable='bitand(n,{2**bit})'"
        )

    segment = output / "segment.mp4"
    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-n",
        "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30",
        "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
        "-t", "32", "-vf", ",".join(filters),
        "-c:v", "libx264", "-preset", "veryfast",
        "-b:v", "2150k", "-minrate", "2150k", "-maxrate", "2150k", "-bufsize", "4300k",
        "-x264-params", "nal-hrd=cbr:scenecut=0", "-g", "120", "-keyint_min", "120",
        "-threads", "4", "-c:a", "aac", "-b:a", "96k", str(segment),
    ], check=True)

    sample = output / "seek-probe-2h.mp4"
    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-n",
        "-stream_loop", "-1", "-i", str(segment), "-t", "7200",
        "-c", "copy", "-movflags", "+faststart", str(sample),
    ], check=True)
    print(sample)


if __name__ == "__main__":
    main()
