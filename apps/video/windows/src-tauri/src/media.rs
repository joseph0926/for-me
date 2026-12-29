// 재생 창과 따로 잠깐 여는 mpv로 영상 정보와 장면 하나를 읽는다. Windows가 모르는 형식도 재생할 수 있으면 읽힌다.
use std::path::Path;
use std::time::{Duration, Instant};

use image::RgbImage;
use serde::{Deserialize, Serialize};

use crate::mpv::{Event, Mpv};

const TIMEOUT: Duration = Duration::from_secs(6);

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Details {
    duration_ms: Option<i64>,
    width: Option<u32>,
    height: Option<u32>,
    fps: Option<f64>,
    video_codec: Option<String>,
    audio_codec: Option<String>,
    channels: Option<u32>,
    sample_rate: Option<u32>,
    subtitle_count: usize,
}

#[derive(Deserialize)]
#[serde(rename_all = "kebab-case")]
struct RawTrack {
    #[serde(rename = "type")]
    kind: String,
    #[serde(default)]
    image: bool,
    codec: Option<String>,
    demux_w: Option<u32>,
    demux_h: Option<u32>,
    demux_fps: Option<f64>,
    demux_channel_count: Option<u32>,
    demux_samplerate: Option<u32>,
}

fn open(dll: &Path, path: &Path, start: &str, until: Event) -> Option<Mpv> {
    let option = |name, value: &str| (name, value.to_string());
    let mpv = Mpv::new(dll, &[
        option("config", "no"),
        option("terminal", "no"),
        option("autoload-files", "no"),
        option("access-references", "no"),
        option("vo", "null"),
        option("ao", "null"),
        option("aid", "no"),
        option("sid", "no"),
        option("hwdec", "no"),
        option("hr-seek", "no"),
        option("pause", "yes"),
        option("start", start),
    ]).ok()?;
    if !mpv.run(&["loadfile", &path.to_string_lossy()]) {
        return None;
    }
    let deadline = Instant::now() + TIMEOUT;
    while Instant::now() < deadline {
        match mpv.wait(0.2) {
            Some(event) if event == until => return Some(mpv),
            Some(Event::Failed | Event::Shutdown) => return None,
            _ => {}
        }
    }
    None
}

pub fn details(dll: &Path, path: &Path) -> Option<Details> {
    let mpv = open(dll, path, "0", Event::FileLoaded)?;
    let tracks: Vec<RawTrack> = serde_json::from_str(&mpv.get("track-list")?).ok()?;
    let video = tracks.iter().find(|track| track.kind == "video" && !track.image);
    let audio = tracks.iter().find(|track| track.kind == "audio");
    Some(Details {
        duration_ms: mpv.number("duration").map(|value| (value * 1000.0).round() as i64),
        width: video.and_then(|track| track.demux_w),
        height: video.and_then(|track| track.demux_h),
        fps: video.and_then(|track| track.demux_fps),
        video_codec: video.and_then(|track| track.codec.clone()),
        audio_codec: audio.and_then(|track| track.codec.clone()),
        channels: audio.and_then(|track| track.demux_channel_count),
        sample_rate: audio.and_then(|track| track.demux_samplerate),
        subtitle_count: tracks.iter().filter(|track| track.kind == "sub").count(),
    })
}

// 처음은 검은 장면이 많아 10% 지점의 장면을 쓴다. temp는 다 읽고 지운다.
pub fn frame(dll: &Path, path: &Path, temp: &Path) -> Option<RgbImage> {
    let mpv = open(dll, path, "10%", Event::Restarted)?;
    let taken = mpv.run(&["screenshot-to-file", &temp.to_string_lossy(), "video"]);
    drop(mpv);
    let image = if taken { image::open(temp).ok().map(|image| image.to_rgb8()) } else { None };
    let _ = std::fs::remove_file(temp);
    image
}
