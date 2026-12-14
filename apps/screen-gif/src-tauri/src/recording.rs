//! 캡처 스레드가 복사한 화면을 별도 스레드에서 GIF 또는 MP4로 저장한다.
#[cfg(target_os = "macos")]
mod macos;
mod movie;
#[cfg(windows)]
mod win32;

#[cfg(target_os = "macos")]
use macos::{Capture, local_timestamp};
#[cfg(windows)]
use win32::{Capture, local_timestamp};

use std::{
    fs::{self, File, OpenOptions},
    io::{BufWriter, Write},
    path::{Path, PathBuf},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread::JoinHandle,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use screen_gif_encoder::{GifEncoder, Quality};
use serde::Deserialize;

use crate::{
    frame_queue::FrameQueue,
    targets::{ScreenRect, WindowId},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum Format {
    Gif,
    Mp4,
}

impl Format {
    fn fps(self) -> u32 {
        match self {
            Self::Gif => 10,
            Self::Mp4 => 30,
        }
    }

    fn extension(self) -> &'static str {
        match self {
            Self::Gif => "gif",
            Self::Mp4 => "mp4",
        }
    }
}

enum Output {
    Gif(File),
    Mp4(PathBuf),
}

// MP4는 운영체제가 파일을 직접 만들므로 전용 임시 폴더만 먼저 만든다.
struct Temporary {
    format: Format,
    path: PathBuf,
}

impl Temporary {
    fn create(dir: &Path, format: Format) -> Result<(Self, Output), String> {
        let stem = format!(".screen-gif-{}-{}", std::process::id(), unix_millis());
        let (path, output) = match format {
            Format::Gif => {
                let path = dir.join(format!("{stem}.gif.part"));
                let file = OpenOptions::new()
                    .write(true)
                    .create_new(true)
                    .open(&path)
                    .map_err(|e| format!("임시 파일을 만들 수 없습니다: {e}"))?;
                (path, Output::Gif(file))
            }
            Format::Mp4 => {
                let folder = dir.join(format!("{stem}.part"));
                fs::create_dir(&folder)
                    .map_err(|e| format!("임시 폴더를 만들 수 없습니다: {e}"))?;
                let path = folder.join("recording.mp4");
                (path.clone(), Output::Mp4(path))
            }
        };
        Ok((Self { format, path }, output))
    }

    fn clean(&self) {
        if let Err(error) = fs::remove_file(&self.path)
            && error.kind() != std::io::ErrorKind::NotFound
        {
            eprintln!("임시 파일을 지울 수 없습니다: {error}");
        }
        if self.format == Format::Mp4
            && let Some(dir) = self.path.parent()
            && let Err(error) = fs::remove_dir(dir)
        {
            eprintln!("임시 폴더를 지울 수 없습니다: {error}");
        }
    }

    fn publish(self, dir: &Path, stamp: &str) -> Result<PathBuf, String> {
        match move_to_free_name(&self.path, dir, stamp, self.format.extension()) {
            Err(error) if self.format == Format::Mp4 => {
                Err(format!("{error}. 완성된 MP4 위치: {}", self.path.display()))
            }
            result => {
                self.clean();
                result
            }
        }
    }
}

const QUEUE_CAPACITY: usize = 8;
const MOVIE_QUEUE_BYTES: usize = 96 * 1024 * 1024;

type GifFile = GifEncoder<BufWriter<File>>;

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Target {
    /// 화면 좌표로 그린 영역
    Region {
        rect: ScreenRect,
    },
    Window {
        id: WindowId,
    },
}

pub struct Recording {
    capture: Capture,
    queue: Arc<FrameQueue<CapturedFrame>>,
    converter: JoinHandle<Result<(), String>>,
    started: Instant,
    temporary: Temporary,
    save_dir: PathBuf,
}

/// 사용자가 멈추기 전에 녹화가 끝났음을 알린다. 캡처와 변환이 함께 실패해도 처음 한 번만 알린다.
///
/// 캡처 스레드와 변환 스레드에서 불리므로, 알림을 받는 쪽은 그 스레드의 종료를 기다리는 정지를
/// 다른 스레드에서 해야 한다.
#[derive(Clone)]
pub struct Interruption(Arc<InterruptionState>);

struct InterruptionState {
    reported: AtomicBool,
    notify: Box<dyn Fn(String) + Send + Sync>,
}

impl Interruption {
    pub fn new(notify: impl Fn(String) + Send + Sync + 'static) -> Self {
        Self(Arc::new(InterruptionState {
            reported: AtomicBool::new(false),
            notify: Box::new(notify),
        }))
    }

    pub fn report(&self, reason: String) {
        if !self.0.reported.swap(true, Ordering::AcqRel) {
            (self.0.notify)(reason);
        }
    }
}

/// 캡처한 화면 한 장. 불투명한 RGBA 픽셀이고, 크기는 첫 프레임 크기로 맞춰져 있다.
struct CapturedFrame {
    pixels: Vec<u8>,
    width: u32,
    height: u32,
    presented_at: Duration,
}

impl Recording {
    /// 녹화를 시작한다. 캡처나 변환이 도중에 멈추면 `interruption`으로 이유를 알린다.
    pub fn start(
        target: Target,
        format: Format,
        save_dir: &Path,
        interruption: Interruption,
    ) -> Result<Self, String> {
        fs::create_dir_all(save_dir).map_err(|e| format!("저장 폴더를 만들 수 없습니다: {e}"))?;
        let (temporary, output) = Temporary::create(save_dir, format)?;
        let queue = Arc::new(match format {
            Format::Gif => FrameQueue::new(QUEUE_CAPACITY),
            Format::Mp4 => FrameQueue::with_budget(
                QUEUE_CAPACITY,
                MOVIE_QUEUE_BYTES,
                |frame: &CapturedFrame| frame.pixels.capacity(),
            ),
        });
        let converter = spawn_converter(Arc::clone(&queue), output, interruption.clone());
        let started = Instant::now();
        match Capture::start(target, format, started, Arc::clone(&queue), interruption) {
            Ok(capture) => Ok(Self {
                capture,
                queue,
                converter,
                started,
                temporary,
                save_dir: save_dir.to_path_buf(),
            }),
            Err(error) => {
                queue.abort();
                let _ = converter.join();
                temporary.clean();
                Err(format!("녹화를 시작할 수 없습니다: {error}"))
            }
        }
    }

    /// 녹화를 시작한 뒤 지난 시간
    pub fn elapsed(&self) -> Duration {
        self.started.elapsed()
    }

    pub fn format(&self) -> Format {
        self.temporary.format
    }

    pub fn stop(self) -> Result<PathBuf, String> {
        // 정지 요청 뒤에 도착하는 화면이 영상의 끝을 늘리지 않도록 먼저 닫는다.
        self.queue.close(self.started.elapsed());
        if let Err(error) = self.capture.stop() {
            eprintln!("화면 캡처를 멈추는 중 오류가 났습니다: {error}");
        }
        let converted = self
            .converter
            .join()
            .unwrap_or_else(|_| Err("변환 스레드가 비정상 종료했습니다".into()));
        let dropped = self.queue.dropped();
        if dropped > 0 {
            eprintln!("변환이 밀려 버린 프레임: {dropped}");
        }
        if let Err(error) = converted {
            self.temporary.clean();
            return Err(error);
        }
        self.temporary.publish(&self.save_dir, &local_timestamp())
    }

    pub fn cancel(self) {
        self.queue.abort();
        let _ = self.capture.stop();
        let _ = self.converter.join();
        self.temporary.clean();
    }
}

fn spawn_converter(
    queue: Arc<FrameQueue<CapturedFrame>>,
    output: Output,
    interruption: Interruption,
) -> JoinHandle<Result<(), String>> {
    std::thread::spawn(move || {
        let converted = match output {
            Output::Gif(file) => convert_gif(&queue, file),
            Output::Mp4(path) => movie::convert(&queue, &path),
        };
        if converted.is_err() && queue.is_open() {
            queue.abort();
            interruption.report("변환에 실패해 녹화를 멈췄습니다".to_string());
        }
        converted
    })
}

fn convert_gif(queue: &FrameQueue<CapturedFrame>, file: File) -> Result<(), String> {
    let mut file = Some(file);
    let mut encoder: Option<GifFile> = None;
    while let Some(frame) = queue.pop() {
        let encoder = match &mut encoder {
            Some(encoder) => encoder,
            None => {
                let file = file.take().ok_or("GIF 파일이 없습니다")?;
                let created = GifEncoder::new(
                    BufWriter::new(file),
                    frame.width as u16,
                    frame.height as u16,
                    Quality::Standard,
                )
                .map_err(|e| e.to_string())?;
                encoder.insert(created)
            }
        };
        encoder
            .add_frame(frame.pixels, frame.presented_at)
            .map_err(|e| e.to_string())?;
    }
    let Some(ended_at) = queue.ended_at() else {
        return Ok(());
    };
    let encoder = encoder.ok_or("녹화된 화면이 없습니다")?;
    let mut writer = encoder.finish(ended_at).map_err(|e| e.to_string())?;
    writer
        .flush()
        .map_err(|e| format!("GIF를 쓸 수 없습니다: {e}"))
}

/// 완성한 `.part`를 날짜와 시각 이름으로 옮긴다. 같은 이름의 파일은 덮어쓰지 않고 뒤에 번호를 붙인다.
///
/// 빈 파일로 이름을 먼저 차지한 뒤 그 위로 덮어 옮기면, 직후에 연 Windows 탐색기가 새 파일을 고르지
/// 못한다(QA-017). 하드 링크는 이름이 이미 있으면 실패하므로, 덮어쓰지 않으면서 완성된 파일이 한 번에
/// 새 이름으로 나타난다.
fn move_to_free_name(
    part_path: &Path,
    save_dir: &Path,
    stamp: &str,
    extension: &str,
) -> Result<PathBuf, String> {
    for attempt in 1..1000 {
        let name = if attempt == 1 {
            format!("screen-gif-{stamp}.{extension}")
        } else {
            format!("screen-gif-{stamp}-{attempt}.{extension}")
        };
        let path = save_dir.join(name);
        match fs::hard_link(part_path, &path) {
            Ok(()) => return Ok(path),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(format!("파일을 저장할 수 없습니다: {error}")),
        }
    }
    Err("저장할 파일 이름을 정할 수 없습니다".to_string())
}

fn unix_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

/// 녹화 중 대상 크기가 바뀐 프레임을 첫 프레임 크기에 맞춘다. 넘치는 부분은 자르고 빈 곳은 검게 둔다.
fn fit_into(pixels: &[u8], from: (u32, u32), to: (u32, u32), out: &mut Vec<u8>) {
    let (from_w, from_h) = (from.0 as usize, from.1 as usize);
    let (to_w, to_h) = (to.0 as usize, to.1 as usize);
    out.clear();
    out.resize(to_w * to_h * 4, 0);
    for pixel in out.as_chunks_mut::<4>().0 {
        pixel[3] = 255;
    }
    let copy_w = from_w.min(to_w);
    for y in 0..from_h.min(to_h) {
        let src = y * from_w * 4;
        let dst = y * to_w * 4;
        out[dst..dst + copy_w * 4].copy_from_slice(&pixels[src..src + copy_w * 4]);
    }
}

#[cfg(test)]
mod tests {
    use std::{
        fs::{self, File},
        sync::{Arc, Mutex},
        time::Duration,
    };

    use super::{
        CapturedFrame, Format, Interruption, Output, Temporary, fit_into, spawn_converter,
    };
    use crate::frame_queue::FrameQueue;

    fn image(width: usize, height: usize, value: u8) -> Vec<u8> {
        vec![value; width * height * 4]
    }

    fn recorded_reasons() -> (Interruption, Arc<Mutex<Vec<String>>>) {
        let reasons = Arc::new(Mutex::new(Vec::new()));
        let interruption = {
            let reasons = Arc::clone(&reasons);
            Interruption::new(move |reason| reasons.lock().unwrap().push(reason))
        };
        (interruption, reasons)
    }

    #[test]
    fn a_conversion_failure_stops_the_queue_and_reports_once_while_recording() {
        let part_path = std::env::temp_dir().join(format!(
            "screen-gif-test-{}-{}.gif.part",
            std::process::id(),
            super::unix_millis()
        ));
        let file = File::create(&part_path).unwrap();
        let queue = Arc::new(FrameQueue::new(4));
        let (interruption, reasons) = recorded_reasons();
        let converter = spawn_converter(Arc::clone(&queue), Output::Gif(file), interruption);

        // 1x1 프레임이라면서 픽셀은 3바이트뿐이라 인코더가 거절한다.
        queue.push(CapturedFrame {
            pixels: vec![0; 3],
            width: 1,
            height: 1,
            presented_at: Duration::ZERO,
        });
        // 큐를 닫지 않아도 변환 스레드가 스스로 끝나야 녹화 중에 알릴 수 있다.
        let converted = converter.join().unwrap();
        let _ = fs::remove_file(&part_path);

        assert!(converted.is_err());
        assert_eq!(reasons.lock().unwrap().len(), 1);
        // 중단된 큐는 캡처가 넣는 프레임을 더 받지 않는다.
        queue.push(CapturedFrame {
            pixels: image(1, 1, 0),
            width: 1,
            height: 1,
            presented_at: Duration::ZERO,
        });
        assert!(queue.pop().is_none());
    }

    #[test]
    fn saving_keeps_an_existing_file_with_the_same_name_and_removes_the_part_file() {
        let dir = std::env::temp_dir().join(format!(
            "screen-gif-test-{}-{}",
            std::process::id(),
            super::unix_millis()
        ));
        fs::create_dir_all(&dir).unwrap();
        let existing = dir.join("screen-gif-20261120-120000.gif");
        fs::write(&existing, b"earlier").unwrap();
        let part = dir.join(".screen-gif-1.gif.part");
        fs::write(&part, b"recorded").unwrap();

        let saved = Temporary {
            format: Format::Gif,
            path: part.clone(),
        }
        .publish(&dir, "20261120-120000");
        let existing_after = fs::read(&existing).unwrap();
        let part_left = part.exists();
        let saved_content = saved.as_ref().ok().map(|path| fs::read(path).unwrap());
        let _ = fs::remove_dir_all(&dir);

        assert_eq!(saved, Ok(dir.join("screen-gif-20261120-120000-2.gif")));
        assert_eq!(saved_content, Some(b"recorded".to_vec()));
        assert_eq!(existing_after, b"earlier");
        assert!(!part_left);
    }

    #[test]
    fn capture_and_conversion_failing_together_report_only_the_first_reason() {
        let (interruption, reasons) = recorded_reasons();
        interruption.clone().report("캡처".to_string());
        interruption.report("변환".to_string());

        assert_eq!(*reasons.lock().unwrap(), vec!["캡처".to_string()]);
    }

    #[test]
    fn larger_frame_is_cropped_to_the_first_frame_size() {
        let mut out = Vec::new();
        fit_into(&image(4, 3, 9), (4, 3), (2, 2), &mut out);
        assert_eq!(out, image(2, 2, 9));
    }

    #[test]
    fn smaller_frame_is_padded_with_opaque_black() {
        let mut out = Vec::new();
        fit_into(&image(1, 1, 9), (1, 1), (2, 1), &mut out);
        assert_eq!(out, vec![9, 9, 9, 9, 0, 0, 0, 255]);
    }
    #[test]
    fn mp4_publish_failure_preserves_the_completed_movie() {
        let dir = std::env::temp_dir().join(format!(
            "mp4-publish-{}-{}",
            std::process::id(),
            super::unix_millis()
        ));
        fs::create_dir(&dir).unwrap();
        let (temp, _) = Temporary::create(&dir, Format::Mp4).unwrap();
        assert!(!temp.path.exists());
        fs::write(&temp.path, b"finished").unwrap();
        let recovery = temp.path.clone();
        let error = temp.publish(&dir.join("missing"), "stamp").unwrap_err();
        assert!(error.contains(&recovery.display().to_string()));
        assert_eq!(fs::read(&recovery).unwrap(), b"finished");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn cancelling_before_first_screen_leaves_no_movie_or_error() {
        let dir = std::env::temp_dir().join(format!(
            "mp4-cancel-{}-{}",
            std::process::id(),
            super::unix_millis()
        ));
        fs::create_dir(&dir).unwrap();
        let (temp, output) = Temporary::create(&dir, Format::Mp4).unwrap();
        let queue = Arc::new(FrameQueue::new(2));
        let (interruption, reasons) = recorded_reasons();
        let converter = spawn_converter(queue.clone(), output, interruption);
        queue.abort();
        converter.join().unwrap().unwrap();
        temp.clean();
        assert!(reasons.lock().unwrap().is_empty());
        fs::remove_dir(dir).unwrap();
    }

    #[test]
    #[ignore = "운영체제의 영상 변환 기능과 ffprobe가 필요함"]
    fn mp4_preserves_size_timing_and_silence() {
        use std::process::Command;
        let dir = std::env::temp_dir().join(format!(
            "mp4 시간 검사-{}-{}",
            std::process::id(),
            super::unix_millis()
        ));
        fs::create_dir(&dir).unwrap();
        let (temp, output) = Temporary::create(&dir, Format::Mp4).unwrap();
        let queue = Arc::new(FrameQueue::new(2));
        let (interruption, _) = recorded_reasons();
        let converter = spawn_converter(queue.clone(), output, interruption);
        for (time, color) in [(140, [255u8, 0, 0, 255]), (1000, [0, 0, 255, 255])] {
            queue.push(CapturedFrame {
                pixels: color.repeat(639 * 359),
                width: 639,
                height: 359,
                presented_at: Duration::from_millis(time),
            });
        }
        queue.close(Duration::from_secs(5));
        converter.join().unwrap().unwrap();
        let existing = dir.join("screen-gif-stamp.mp4");
        fs::write(&existing, b"existing").unwrap();
        let saved = temp.publish(&dir, "stamp").unwrap();
        assert_eq!(saved, dir.join("screen-gif-stamp-2.mp4"));
        assert_eq!(fs::read(existing).unwrap(), b"existing");
        let probe = Command::new("ffprobe")
            .args([
                "-v",
                "error",
                "-show_entries",
                "stream=codec_name,width,height,duration:frame=best_effort_timestamp_time",
                "-of",
                "json",
            ])
            .arg(saved)
            .output()
            .unwrap();
        assert!(probe.status.success());
        let report: serde_json::Value = serde_json::from_slice(&probe.stdout).unwrap();
        let streams = report["streams"].as_array().unwrap();
        assert_eq!(streams.len(), 1);
        assert_eq!(streams[0]["codec_name"], "h264");
        assert_eq!(streams[0]["width"], 640);
        assert_eq!(streams[0]["height"], 360);
        assert_eq!(streams[0]["duration"], "5.000000");
        assert_eq!(
            report["frames"][0]["best_effort_timestamp_time"],
            "0.000000"
        );
        assert_eq!(
            report["frames"][1]["best_effort_timestamp_time"],
            "1.000000"
        );
        fs::remove_dir_all(dir).unwrap();
    }
}
