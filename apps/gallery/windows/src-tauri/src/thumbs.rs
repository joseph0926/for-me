// 격자용 썸네일과 대표 색. 화면이 요청한 것을 먼저 만들고, 남는 시간에 나머지를 만들어 색 거르기가 모든 항목에 맞게 한다.
use std::collections::{HashMap, HashSet, VecDeque};
use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::Duration;

use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use image::{DynamicImage, ImageFormat, RgbaImage};
use serde::Serialize;
use tauri::http::Response;
use tauri::{AppHandle, Emitter, UriSchemeResponder};

use crate::media::Kind;

// 행 높이 최대 320px를 2배 화면에서 볼 때 조금 흐려지는 정도의 크기다. 캐시 용량과 맞바꾼 값이다.
const THUMB_SIZE: i32 = 512;
const WORKERS: usize = 4;

pub struct Job {
    pub id: String,
    pub key: String,
    pub path: PathBuf,
    pub kind: Kind,
}

#[derive(Clone, Serialize)]
pub struct PaletteUpdate {
    id: String,
    palette: Vec<String>,
}

#[derive(Default)]
struct Queue {
    // 화면이 기다리는 요청. 최근 요청(지금 보이는 칸)부터 만든다.
    urgent: Vec<Job>,
    background: VecDeque<Job>,
    queued: HashSet<String>,
    waiters: HashMap<String, Vec<UriSchemeResponder>>,
}

pub struct Thumbs {
    dir: PathBuf,
    // 썸네일 키마다 대표 색. 만들지 못한 항목은 빈 목록으로 두어 다시 시도하지 않는다.
    palettes: Mutex<HashMap<String, Vec<String>>>,
    queue: Mutex<Queue>,
    wake: Condvar,
    updates: Mutex<Vec<PaletteUpdate>>,
}

impl Thumbs {
    pub fn start(app: AppHandle, dir: PathBuf) -> Arc<Thumbs> {
        let _ = fs::create_dir_all(&dir);
        let palettes = fs::read_to_string(dir.join("palettes.json"))
            .ok()
            .and_then(|raw| serde_json::from_str(&raw).ok())
            .unwrap_or_default();
        let thumbs = Arc::new(Thumbs {
            dir,
            palettes: Mutex::new(palettes),
            queue: Mutex::new(Queue::default()),
            wake: Condvar::new(),
            updates: Mutex::new(Vec::new()),
        });
        for _ in 0..WORKERS {
            let worker = thumbs.clone();
            thread::spawn(move || worker.work());
        }
        let flusher = thumbs.clone();
        thread::spawn(move || flusher.flush_loop(app));
        thumbs
    }

    pub fn palette(&self, key: &str) -> Option<Vec<String>> {
        self.palettes.lock().unwrap().get(key).cloned()
    }

    // 대표 색이 없는 항목을 뒤에서 차례로 만든다.
    pub fn fill_background(&self, jobs: Vec<Job>) {
        let palettes = self.palettes.lock().unwrap();
        let mut queue = self.queue.lock().unwrap();
        for job in jobs {
            if palettes.contains_key(&job.key) || queue.queued.contains(&job.key) {
                continue;
            }
            queue.queued.insert(job.key.clone());
            queue.background.push_back(job);
        }
        drop(queue);
        self.wake.notify_all();
    }

    pub fn request(&self, job: Job, responder: UriSchemeResponder) {
        if let Some((file, mime)) = self.cached(&job.key) {
            thread::spawn(move || respond_file(responder, &file, mime));
            return;
        }
        let mut queue = self.queue.lock().unwrap();
        queue.waiters.entry(job.key.clone()).or_default().push(responder);
        queue.urgent.push(job);
        drop(queue);
        self.wake.notify_one();
    }

    fn cached(&self, key: &str) -> Option<(PathBuf, &'static str)> {
        [("jpg", "image/jpeg"), ("png", "image/png")]
            .into_iter()
            .map(|(ext, mime)| (self.dir.join(format!("{key}.{ext}")), mime))
            .find(|(file, _)| file.is_file())
    }

    fn work(&self) {
        crate::shell::ensure_com();
        loop {
            let job = {
                let mut queue = self.queue.lock().unwrap();
                loop {
                    if let Some(job) = queue.urgent.pop() {
                        break job;
                    }
                    if let Some(job) = queue.background.pop_front() {
                        queue.queued.remove(&job.key);
                        break job;
                    }
                    queue = self.wake.wait(queue).unwrap();
                }
            };
            let result = self.cached(&job.key).or_else(|| self.generate(&job));
            let waiters = self.queue.lock().unwrap().waiters.remove(&job.key).unwrap_or_default();
            for responder in waiters {
                match &result {
                    Some((file, mime)) => respond_file(responder, file, mime),
                    None => responder.respond(status(404)),
                }
            }
        }
    }

    fn generate(&self, job: &Job) -> Option<(PathBuf, &'static str)> {
        let image = crate::shell::thumbnail(&job.path, THUMB_SIZE).or_else(|| decode_fallback(&job.path, job.kind));
        let Some(image) = image else {
            self.record_palette(job, Vec::new());
            return None;
        };
        self.record_palette(job, extract_palette(&image));

        let opaque = image.pixels().all(|px| px[3] == 255);
        let (ext, mime) = if opaque { ("jpg", "image/jpeg") } else { ("png", "image/png") };
        let mut bytes = Vec::new();
        let encoded = if opaque {
            let rgb = DynamicImage::ImageRgba8(image).to_rgb8();
            JpegEncoder::new_with_quality(&mut bytes, 82).encode_image(&rgb).is_ok()
        } else {
            image.write_to(&mut Cursor::new(&mut bytes), ImageFormat::Png).is_ok()
        };
        if !encoded {
            return None;
        }
        let file = self.dir.join(format!("{}.{ext}", job.key));
        // 다른 작업자가 같은 키를 동시에 만들어도 다 쓴 파일만 바꿔 끼운다.
        let temp = self.dir.join(format!("{}.{ext}.{:?}.tmp", job.key, thread::current().id()));
        fs::write(&temp, &bytes).ok()?;
        fs::rename(&temp, &file).ok()?;
        Some((file, mime))
    }

    fn record_palette(&self, job: &Job, palette: Vec<String>) {
        self.palettes.lock().unwrap().insert(job.key.clone(), palette.clone());
        self.updates.lock().unwrap().push(PaletteUpdate { id: job.id.clone(), palette });
    }

    // 대표 색은 0.5초마다 모아 화면에 알리고 파일에 남긴다.
    fn flush_loop(&self, app: AppHandle) {
        loop {
            thread::sleep(Duration::from_millis(500));
            let updates = std::mem::take(&mut *self.updates.lock().unwrap());
            if updates.is_empty() {
                continue;
            }
            let _ = app.emit("thumbs:palettes", &updates);
            let json = serde_json::to_string(&*self.palettes.lock().unwrap()).unwrap_or_default();
            let temp = self.dir.join("palettes.json.tmp");
            if fs::write(&temp, json).is_ok() {
                let _ = fs::rename(&temp, self.dir.join("palettes.json"));
            }
        }
    }
}

// 셸이 썸네일을 못 만들면(썸네일 처리기가 없는 형식) 직접 디코딩한다. 동영상은 대신할 방법이 없다.
fn decode_fallback(path: &Path, kind: Kind) -> Option<RgbaImage> {
    if kind == Kind::Video {
        return None;
    }
    let image = image::ImageReader::open(path).ok()?.with_guessed_format().ok()?.decode().ok()?;
    Some(image.thumbnail(THUMB_SIZE as u32, THUMB_SIZE as u32).to_rgba8())
}

fn respond_file(responder: UriSchemeResponder, file: &Path, mime: &str) {
    match fs::read(file) {
        Ok(bytes) => responder.respond(
            Response::builder()
                .status(200)
                .header("Content-Type", mime)
                .header("Access-Control-Allow-Origin", if tauri::is_dev() { "http://localhost:1420" } else { "http://tauri.localhost" })
                // 주소에 파일 버전이 들어 있어 같은 주소의 내용은 바뀌지 않는다.
                .header("Cache-Control", "max-age=31536000, immutable")
                .body(bytes)
                .unwrap(),
        ),
        Err(_) => responder.respond(status(404)),
    }
}

pub fn status(code: u16) -> Response<Vec<u8>> {
    Response::builder().status(code).body(Vec::new()).unwrap()
}

// 48px로 줄인 이미지를 4비트씩 묶어 많이 나온 색부터 서로 충분히 다른 것만 6개까지 고른다.
// 화면의 색 거르기(palette.ts의 isNear)가 이 결과를 쓴다.
fn extract_palette(image: &RgbaImage) -> Vec<String> {
    let small = image::imageops::resize(image, 48, 48, FilterType::Triangle);
    let mut buckets: HashMap<u16, (u32, [u64; 3])> = HashMap::new();
    for px in small.pixels() {
        if px[3] < 128 {
            continue;
        }
        let key = ((px[0] as u16 >> 4) << 8) | ((px[1] as u16 >> 4) << 4) | (px[2] as u16 >> 4);
        let bucket = buckets.entry(key).or_insert((0, [0; 3]));
        bucket.0 += 1;
        for channel in 0..3 {
            bucket.1[channel] += px[channel] as u64;
        }
    }
    let mut ranked: Vec<_> = buckets.into_values().collect();
    ranked.sort_by_key(|bucket| std::cmp::Reverse(bucket.0));

    let mut picked: Vec<[f64; 3]> = Vec::new();
    for (count, sum) in ranked {
        let color = sum.map(|v| v as f64 / count as f64);
        if picked.iter().all(|other| distance(other, &color) > 90.0) {
            picked.push(color);
        }
        if picked.len() == 6 {
            break;
        }
    }
    picked
        .into_iter()
        .map(|[r, g, b]| format!("#{:02x}{:02x}{:02x}", r.round() as u8, g.round() as u8, b.round() as u8))
        .collect()
}

// 사람 눈이 초록 차이에 민감한 정도를 반영한 가벼운 거리. 0~약 765.
fn distance(a: &[f64; 3], b: &[f64; 3]) -> f64 {
    let mean = (a[0] + b[0]) / 2.0;
    let (dr, dg, db) = (a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    ((2.0 + mean / 256.0) * dr * dr + 4.0 * dg * dg + (2.0 + (255.0 - mean) / 256.0) * db * db).sqrt()
}
