// 보관함 폴더를 훑어 이미지, 동영상, GIF의 크기와 날짜를 읽는다.
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::BufReader;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use walkdir::WalkDir;

#[derive(Clone, Copy, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Image,
    Video,
    Gif,
}

// WebView2가 직접 그리거나 재생할 수 있는 형식만 받는다.
pub fn kind_of(path: &Path) -> Option<Kind> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    match ext.as_str() {
        "jpg" | "jpeg" | "png" | "webp" | "bmp" | "avif" => Some(Kind::Image),
        "gif" => Some(Kind::Gif),
        "mp4" | "m4v" | "webm" | "mov" => Some(Kind::Video),
        _ => None,
    }
}

#[derive(Clone, Debug)]
pub struct FileInfo {
    pub path: PathBuf,
    pub root: String,
    pub kind: Kind,
    pub bytes: u64,
    pub modified_ms: i64,
    pub created_ms: i64,
    // EXIF 방향을 반영한 화면 기준 크기.
    pub width: u32,
    pub height: u32,
    // EXIF의 찍은 시각. 시간대 정보가 없는 지역 시각이라 "YYYY-MM-DDTHH:mm" 문자열로 둔다.
    pub exif_taken: Option<String>,
    pub duration: Option<f64>,
}

fn path_key(path: &Path) -> String {
    path.to_string_lossy().to_lowercase()
}

// Windows 경로는 대소문자를 구분하지 않으므로 소문자로 바꿔 같은 파일이 같은 id를 갖게 한다.
pub fn id_of(path: &Path) -> String {
    let hex = sha1_smol::Sha1::from(path_key(path)).digest().to_string();
    hex[..20].to_string()
}

// 파일 내용이 바뀌면(크기나 수정 시각) 썸네일을 새로 만든다.
pub fn version_of(info: &FileInfo) -> String {
    format!("{}-{}", info.bytes, info.modified_ms)
}

pub fn thumb_key(info: &FileInfo) -> String {
    sha1_smol::Sha1::from(format!("{}|{}", path_key(&info.path), version_of(info))).digest().to_string()
}

fn millis(time: std::io::Result<SystemTime>) -> i64 {
    time.ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub struct ScanResult {
    pub files: Vec<FileInfo>,
    pub warnings: Vec<String>,
}

// 이전 스캔에서 크기와 수정 시각이 같은 파일은 다시 읽지 않는다.
#[derive(Default)]
pub struct Scanner {
    cache: HashMap<PathBuf, FileInfo>,
}

impl Scanner {
    pub fn scan(&mut self, roots: &[String]) -> ScanResult {
        let mut next = HashMap::new();
        let mut files = Vec::new();
        let mut warnings = Vec::new();

        for root in roots {
            let root_path = Path::new(root);
            if !root_path.is_dir() {
                warnings.push(format!("폴더를 찾을 수 없습니다: {root}"));
                continue;
            }
            let mut unreadable = 0usize;
            let walker = WalkDir::new(root_path)
                .follow_links(false)
                .into_iter()
                .filter_entry(|entry| !entry.file_name().to_string_lossy().starts_with('.'));
            for entry in walker {
                let Ok(entry) = entry else {
                    unreadable += 1;
                    continue;
                };
                if !entry.file_type().is_file() {
                    continue;
                }
                let Some(kind) = kind_of(entry.path()) else { continue };
                let Ok(meta) = entry.metadata() else {
                    unreadable += 1;
                    continue;
                };
                let bytes = meta.len();
                let modified_ms = millis(meta.modified());
                let created_ms = millis(meta.created());
                let path = entry.into_path();

                let cached = self
                    .cache
                    .get(&path)
                    .filter(|old| old.bytes == bytes && old.modified_ms == modified_ms && old.created_ms == created_ms && &old.root == root)
                    .cloned();
                let info = match cached {
                    Some(info) => info,
                    None => match read_info(&path, root, kind, &meta) {
                        Some(info) => info,
                        // 쓰는 중이거나 깨진 파일은 건너뛰고, 다 쓰여 바뀌면 폴더 감시가 다시 훑게 한다.
                        None => {
                            unreadable += 1;
                            continue;
                        }
                    },
                };
                next.insert(path, info.clone());
                files.push(info);
            }
            if unreadable > 0 {
                warnings.push(format!("{root}에서 읽지 못한 파일 {unreadable}개를 건너뛰었습니다"));
            }
        }

        self.cache = next;
        ScanResult { files, warnings }
    }

    pub fn forget(&mut self, path: &Path) {
        self.cache.remove(path);
    }
}

pub fn read_info(path: &Path, root: &str, kind: Kind, meta: &fs::Metadata) -> Option<FileInfo> {
    let probed = probe(path, kind)?;
    Some(FileInfo {
        path: path.to_path_buf(),
        root: root.to_string(),
        kind,
        bytes: meta.len(),
        modified_ms: millis(meta.modified()),
        created_ms: millis(meta.created()),
        width: probed.width,
        height: probed.height,
        exif_taken: probed.exif_taken,
        duration: probed.duration,
    })
}

// 보관함 밖에서 연 파일이 든 폴더의 항목(하위 폴더는 빼고). 크게 보기의 앞뒤 이동에 쓰며 이름순이다.
pub fn folder_items(dir: &Path) -> Vec<FileInfo> {
    let root = dir.to_string_lossy().to_string();
    let Ok(entries) = fs::read_dir(dir) else { return Vec::new() };
    let mut items: Vec<FileInfo> = entries
        .filter_map(Result::ok)
        .filter_map(|entry| {
            let path = entry.path();
            let kind = kind_of(&path)?;
            let meta = entry.metadata().ok().filter(|meta| meta.is_file())?;
            read_info(&path, &root, kind, &meta)
        })
        .collect();
    items.sort_by_cached_key(|info| file_name(&info.path).to_lowercase());
    items
}

struct Probed {
    width: u32,
    height: u32,
    exif_taken: Option<String>,
    duration: Option<f64>,
}

fn probe(path: &Path, kind: Kind) -> Option<Probed> {
    match kind {
        Kind::Video => {
            let props = crate::shell::video_props(path);
            // 셸이 크기를 모르는 코덱이면 격자 자리를 16:9로 잡는다.
            let (width, height) = props
                .as_ref()
                .filter(|p| p.width > 0 && p.height > 0)
                .map(|p| (p.width, p.height))
                .unwrap_or((1920, 1080));
            Some(Probed { width, height, exif_taken: None, duration: props.and_then(|p| p.duration) })
        }
        Kind::Image | Kind::Gif => {
            let size = imagesize::size(path).ok()?;
            let (mut width, mut height) = (size.width as u32, size.height as u32);
            if width == 0 || height == 0 {
                return None;
            }
            let exif = read_exif(path);
            // 방향 5~8은 90도 회전이라 화면에서는 가로와 세로가 바뀐다.
            if exif.as_ref().is_some_and(|e| (5..=8).contains(&e.orientation)) {
                std::mem::swap(&mut width, &mut height);
            }
            Some(Probed { width, height, exif_taken: exif.and_then(|e| e.taken), duration: None })
        }
    }
}

struct ExifInfo {
    orientation: u32,
    taken: Option<String>,
}

fn read_exif(path: &Path) -> Option<ExifInfo> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    if !matches!(ext.as_str(), "jpg" | "jpeg" | "webp" | "png") {
        return None;
    }
    let file = File::open(path).ok()?;
    let exif = exif::Reader::new().read_from_container(&mut BufReader::new(file)).ok()?;
    let orientation = exif
        .get_field(exif::Tag::Orientation, exif::In::PRIMARY)
        .and_then(|field| field.value.get_uint(0))
        .unwrap_or(1);
    let taken = exif
        .get_field(exif::Tag::DateTimeOriginal, exif::In::PRIMARY)
        .and_then(|field| match &field.value {
            exif::Value::Ascii(parts) => parts.first().and_then(|raw| parse_exif_time(raw)),
            _ => None,
        });
    Some(ExifInfo { orientation, taken })
}

// "2024:05:01 13:20:11" 형식을 "2024-05-01T13:20"으로 바꾼다.
fn parse_exif_time(raw: &[u8]) -> Option<String> {
    let text = std::str::from_utf8(raw).ok()?;
    if text.len() < 16 {
        return None;
    }
    let (date, time) = (&text[0..10], &text[11..16]);
    let digits = |s: &str| s.chars().filter(|c| c.is_ascii_digit()).count();
    if digits(date) != 8 || digits(time) != 4 || date.starts_with("0000") {
        return None;
    }
    Some(format!("{}T{}", date.replace(':', "-"), time))
}

// 폴더를 끌어 놓거나 고른 경로를 보관함 폴더로 바꾼다. 파일이면 그 파일이 든 폴더를 쓴다.
pub fn normalize_root(raw: &str) -> Option<PathBuf> {
    let path = PathBuf::from(raw);
    let dir = if path.is_dir() { path } else if path.is_file() { path.parent()?.to_path_buf() } else { return None };
    let text = dir.to_string_lossy().to_string();
    // "C:\"는 그대로 두고 끝의 구분자만 뗀다.
    let trimmed = if text.len() > 3 { text.trim_end_matches(['\\', '/']).to_string() } else { text };
    Some(PathBuf::from(trimmed))
}

pub fn is_inside(child: &str, parent: &str) -> bool {
    let child = child.to_lowercase();
    let parent = parent.to_lowercase();
    let parent = parent.trim_end_matches('\\');
    child == parent || child.starts_with(&format!("{parent}\\"))
}

pub fn relative_dir(info: &FileInfo) -> String {
    let parent = info.path.parent().unwrap_or(Path::new(""));
    parent
        .strip_prefix(&info.root)
        .map(|rel| rel.to_string_lossy().to_string())
        .unwrap_or_default()
}

pub fn file_name(path: &Path) -> String {
    path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default()
}

// 파일을 다른 폴더로 옮긴다. 같은 이름이 있으면 덮어쓰지 않는다.
// 다른 드라이브로는 이름 바꾸기가 안 되어 복사한 뒤 원본을 지우고, 원본을 지우지 못하면 사본을 거둬 처음 상태로 둔다.
pub fn move_file(path: &Path, dest_dir: &Path) -> Result<PathBuf, String> {
    let name = path.file_name().ok_or("파일 이름이 없습니다")?;
    let target = dest_dir.join(name);
    if target.exists() {
        return Err("같은 이름의 파일이 이미 있습니다".into());
    }
    match std::fs::rename(path, &target) {
        Ok(()) => Ok(target),
        // ERROR_NOT_SAME_DEVICE
        Err(error) if error.raw_os_error() == Some(17) => {
            std::fs::copy(path, &target).map_err(|e| e.to_string())?;
            if let Err(error) = std::fs::remove_file(path) {
                let _ = std::fs::remove_file(&target);
                return Err(error.to_string());
            }
            Ok(target)
        }
        Err(error) => Err(error.to_string()),
    }
}
