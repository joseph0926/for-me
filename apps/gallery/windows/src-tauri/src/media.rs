// 보관함 폴더를 훑어 이미지, 동영상, GIF의 크기와 날짜를 읽는다.
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::BufReader;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use walkdir::WalkDir;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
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

#[derive(Clone, Debug, Serialize, Deserialize)]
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

// 이전 스캔에서 크기, 수정 시각, 생성 시각과 보관함 폴더가 같은 파일은 다시 읽지 않는다.
// 읽은 정보는 파일에도 남겨 다음 실행에서 쓴다. 켤 때마다 동영상 셸 속성과 EXIF를 다시 읽으면
// 사진 1,000장과 동영상 100개에서 약 0.85초가 걸렸다(docs/verification.md의 2026-12-14 시작 시간 구간).
#[derive(Default)]
pub struct Scanner {
    cache: HashMap<PathBuf, FileInfo>,
    // 없으면 메모리에만 둔다.
    saved_file: Option<PathBuf>,
    loaded: bool,
}

impl Scanner {
    // read_info가 읽는 항목이나 그 해석이 바뀌면 파일 이름의 번호를 올려 예전 정보를 버린다.
    pub fn with_saved_file(file: PathBuf) -> Self {
        Self { cache: HashMap::new(), saved_file: Some(file), loaded: false }
    }

    pub fn scan(&mut self, roots: &[String]) -> ScanResult {
        if !self.loaded {
            self.loaded = true;
            self.cache = self.saved_file.as_deref().map(load_saved).unwrap_or_default();
        }
        let mut read_any = false;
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
                        Some(info) => {
                            read_any = true;
                            info
                        }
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

        // 새로 읽은 것이 없으면 next는 cache의 일부라, 개수가 같을 때만 내용도 같다.
        let changed = read_any || next.len() != self.cache.len();
        self.cache = next;
        if changed {
            if let Some(file) = &self.saved_file {
                save(file, &self.cache);
            }
        }
        ScanResult { files, warnings }
    }

    pub fn forget(&mut self, path: &Path) {
        self.cache.remove(path);
    }
}

// 다시 만들 수 있는 정보다. 없거나 깨졌으면 처음부터 읽는다.
fn load_saved(file: &Path) -> HashMap<PathBuf, FileInfo> {
    let Ok(raw) = fs::read(file) else { return HashMap::new() };
    let Ok(saved) = serde_json::from_slice::<Vec<FileInfo>>(&raw) else { return HashMap::new() };
    saved.into_iter().filter(|info| info.width > 0 && info.height > 0).map(|info| (info.path.clone(), info)).collect()
}

// 쓰지 못해도 보관함은 그대로 열고, 다음 실행에서 다시 읽는다.
fn save(file: &Path, cache: &HashMap<PathBuf, FileInfo>) {
    let Ok(bytes) = serde_json::to_vec(&cache.values().collect::<Vec<_>>()) else { return };
    let temp = file.with_extension(format!("json.{}.tmp", std::process::id()));
    if fs::write(&temp, bytes).is_ok() && fs::rename(&temp, file).is_err() {
        let _ = fs::remove_file(&temp);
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

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "gallery-{name}-{}-{}",
            std::process::id(),
            SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()
        ));
        fs::create_dir_all(dir.join("photos")).unwrap();
        dir
    }

    // 크기와 시각은 그대로 두고 내용만 읽을 수 없게 바꾼다. 다시 읽으면 실패하므로 저장한 정보를 썼는지 드러난다.
    fn break_keeping_stamp(path: &Path) {
        let modified = fs::metadata(path).unwrap().modified().unwrap();
        let len = fs::metadata(path).unwrap().len() as usize;
        let file = fs::OpenOptions::new().write(true).open(path).unwrap();
        std::io::Write::write_all(&mut &file, &vec![0u8; len]).unwrap();
        file.set_modified(modified).unwrap();
    }

    #[test]
    fn next_launch_reuses_saved_info_until_the_file_changes() {
        let dir = temp_dir("scan-info");
        let root = dir.join("photos").to_string_lossy().to_string();
        let saved = dir.join("scan-info-v1.json");
        let photo = dir.join("photos").join("a.png");
        fs::copy("icons/gallery/32x32.png", &photo).unwrap();

        let first = Scanner::with_saved_file(saved.clone()).scan(&[root.clone()]);
        assert_eq!(first.files.len(), 1);
        assert_eq!((first.files[0].width, first.files[0].height), (32, 32));

        break_keeping_stamp(&photo);
        let reopened = Scanner::with_saved_file(saved.clone()).scan(&[root.clone()]);
        assert_eq!(reopened.files.len(), 1, "{:?}", reopened.warnings);
        assert_eq!(reopened.files[0].width, 32);
        // 저장한 정보가 없으면 같은 파일을 읽지 못한다.
        assert!(Scanner::default().scan(&[root.clone()]).files.is_empty());

        // 크기가 바뀐 파일은 다시 읽는다.
        fs::copy("icons/gallery/128x128.png", &photo).unwrap();
        let replaced = Scanner::with_saved_file(saved.clone()).scan(&[root.clone()]);
        assert_eq!(replaced.files[0].width, 128);
        assert_eq!(Scanner::with_saved_file(saved.clone()).scan(&[root.clone()]).files[0].width, 128);

        // 지운 파일은 저장한 정보에서도 빠진다.
        fs::remove_file(&photo).unwrap();
        assert!(Scanner::with_saved_file(saved.clone()).scan(&[root.clone()]).files.is_empty());
        assert!(load_saved(&saved).is_empty());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn broken_saved_info_is_rebuilt_without_losing_the_scan() {
        let dir = temp_dir("scan-info-broken");
        let root = dir.join("photos").to_string_lossy().to_string();
        let saved = dir.join("scan-info-v1.json");
        fs::copy("icons/gallery/32x32.png", dir.join("photos").join("a.png")).unwrap();
        fs::write(&saved, b"{").unwrap();

        let result = Scanner::with_saved_file(saved.clone()).scan(&[root]);
        assert_eq!(result.files.len(), 1);
        assert!(result.warnings.is_empty());
        assert_eq!(load_saved(&saved).len(), 1);
        fs::remove_dir_all(dir).unwrap();
    }
}
