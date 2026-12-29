// 영상 목록의 작은 그림. Windows 탐색기와 같은 그림을 먼저 쓰고, 없으면 재생 엔진으로 장면 하나를 뽑는다.
// 저장소 밖 사용자 캐시 폴더에 두고, 기록을 지우면 그 영상의 그림도 지운다.
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex};
use std::thread;

use image::codecs::jpeg::JpegEncoder;
use image::{DynamicImage, RgbImage};
use tauri::http::Response;
use tauri::UriSchemeResponder;

use crate::library::{millis, path_key};

const SIZE: u32 = 640;
const WORKERS: usize = 3;

struct Job {
    name: String,
    path: PathBuf,
}

#[derive(Default)]
struct Queue {
    // 최근 요청(지금 보이는 줄)부터 만든다.
    jobs: Vec<Job>,
    waiters: HashMap<String, Vec<UriSchemeResponder>>,
}

pub struct Thumbs {
    dir: PathBuf,
    dll: PathBuf,
    queue: Mutex<Queue>,
    wake: Condvar,
}

fn hash(text: &str) -> String {
    sha1_smol::Sha1::from(text).digest().to_string()
}

fn prefix_of(path: &Path) -> String {
    hash(&path_key(&path.to_string_lossy()))
}

// 파일 내용이 바뀌면(크기나 수정 시각) 그림을 새로 만든다.
fn name_of(path: &Path) -> Option<String> {
    let meta = fs::metadata(path).ok().filter(|meta| meta.is_file())?;
    Some(format!("{}-{}-{}.jpg", prefix_of(path), meta.len(), millis(meta.modified())))
}

impl Thumbs {
    pub fn start(dir: PathBuf, dll: PathBuf) -> Arc<Thumbs> {
        let _ = fs::create_dir_all(&dir);
        let thumbs = Arc::new(Thumbs { dir, dll, queue: Mutex::new(Queue::default()), wake: Condvar::new() });
        for _ in 0..WORKERS {
            let worker = thumbs.clone();
            thread::spawn(move || worker.work());
        }
        thumbs
    }

    pub fn request(&self, path: PathBuf, responder: UriSchemeResponder) {
        let Some(name) = name_of(&path) else { return responder.respond(status(404)) };
        let mut queue = self.queue.lock().unwrap();
        let waiters = queue.waiters.entry(name.clone()).or_default();
        waiters.push(responder);
        // 같은 그림을 이미 만들고 있으면 함께 기다린다.
        if waiters.len() == 1 {
            queue.jobs.push(Job { name, path });
        }
        drop(queue);
        self.wake.notify_one();
    }

    pub fn forget(&self, paths: &[String]) {
        let prefixes: Vec<String> = paths.iter().map(|path| prefix_of(Path::new(path))).collect();
        for entry in fs::read_dir(&self.dir).into_iter().flatten().flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if prefixes.iter().any(|prefix| name.starts_with(prefix.as_str())) {
                let _ = fs::remove_file(entry.path());
            }
        }
    }

    fn work(&self) {
        loop {
            let job = {
                let mut queue = self.queue.lock().unwrap();
                loop {
                    if let Some(job) = queue.jobs.pop() {
                        break job;
                    }
                    queue = self.wake.wait(queue).unwrap();
                }
            };
            let bytes = fs::read(self.dir.join(&job.name)).ok().or_else(|| self.generate(&job));
            let waiters = self.queue.lock().unwrap().waiters.remove(&job.name).unwrap_or_default();
            for responder in waiters {
                match &bytes {
                    Some(bytes) => responder.respond(
                        Response::builder()
                            .header("Content-Type", "image/jpeg")
                            // 주소에 파일 크기와 수정 시각이 들어 있어 같은 주소의 내용은 바뀌지 않는다.
                            .header("Cache-Control", "max-age=31536000, immutable")
                            .body(bytes.clone())
                            .unwrap(),
                    ),
                    None => responder.respond(status(404)),
                }
            }
        }
    }

    fn generate(&self, job: &Job) -> Option<Vec<u8>> {
        let image: RgbImage = crate::shell::thumbnail(&job.path, SIZE as i32)
            .map(|image| DynamicImage::ImageRgba8(image).to_rgb8())
            .or_else(|| crate::media::frame(&self.dll, &job.path, &self.dir.join(format!("{}.frame.jpg", job.name))))?;
        let small = if image.width() > SIZE || image.height() > SIZE { DynamicImage::ImageRgb8(image).thumbnail(SIZE, SIZE).to_rgb8() } else { image };
        let mut bytes = Vec::new();
        JpegEncoder::new_with_quality(&mut bytes, 82).encode_image(&small).ok()?;
        // 쓰다가 꺼져도 반쪽 그림이 남지 않게 다 쓴 파일만 제자리에 둔다. 저장에 실패해도 그림은 보여 준다.
        let temp = self.dir.join(format!("{}.tmp", job.name));
        if fs::write(&temp, &bytes).is_ok() {
            let _ = fs::rename(&temp, self.dir.join(&job.name));
        }
        Some(bytes)
    }
}

pub fn status(code: u16) -> Response<Vec<u8>> {
    Response::builder().status(code).body(Vec::new()).unwrap()
}
