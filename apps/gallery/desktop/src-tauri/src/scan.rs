// 고른 폴더와 하위 폴더의 사진, GIF, 동영상을 읽는다. 원본 파일은 읽기만 한다.
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::BufReader;
use std::path::Path;
use std::time::UNIX_EPOCH;

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Image,
    Video,
    Gif,
}

/// 화면에 넘기는 항목. 동영상의 크기와 길이는 화면 쪽이 재생기로 읽는다.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Scanned {
    pub path: String,
    pub kind: Kind,
    // 예전 휴지통 기록은 표시할 파일을 확인해 채운다.
    #[serde(default)]
    pub still_preview: Option<bool>,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub bytes: u64,
    #[serde(default)]
    pub modified_ms: u64,
    #[serde(default)]
    pub stamp: String,
    /// EXIF 촬영 시각("YYYY-MM-DDTHH:mm", 사진기의 지역 시각). 없으면 화면 쪽이 파일 시각을 쓴다.
    pub taken_at: Option<String>,
    /// 파일을 만든 시각(밀리초). 촬영 시각이 없을 때와 최근 추가 순서에 쓴다.
    pub created_ms: u64,
    pub folder_id: String,
}

#[derive(Default)]
pub struct ScanResult {
    pub items: Vec<Scanned>,
    /// 확장자는 사진이나 동영상인데 열 수 없는 파일 수
    pub unreadable: usize,
}

pub fn kind_of(path: &Path) -> Option<Kind> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    match ext.as_str() {
        "gif" => Some(Kind::Gif),
        "jpg" | "jpeg" | "png" | "heic" | "heif" | "avif" | "webp" | "tif" | "tiff" | "bmp" => Some(Kind::Image),
        "webm" | "mp4" | "mov" | "m4v" => Some(Kind::Video),
        _ => None,
    }
}

/// 숨김 파일과 앱 묶음, 사진 앱 보관함 같은 패키지 안은 건너뛴다.
fn skipped(path: &Path, is_dir: bool) -> bool {
    let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
    if name.starts_with('.') {
        return true;
    }
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    is_dir && matches!(ext.as_str(), "app" | "photoslibrary" | "bundle" | "photolibrary")
}

pub fn scan_folder(root: &Path, folder_id: &str, catalog: &mut crate::catalog::Catalog) -> ScanResult {
    let mut files = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            let Ok(ty) = entry.file_type() else { continue };
            if ty.is_symlink() || skipped(&path, ty.is_dir()) {
                continue;
            }
            if ty.is_dir() {
                stack.push(path);
                continue;
            }
            let Some(kind) = kind_of(&path) else { continue };
            if !ty.is_file() { continue; }
            files.push((path, kind));
        }
    }
    // 새 폴더의 촬영 정보를 최대 네 묶음으로 나눠 읽고, 발견한 순서대로 합친다.
    let read = |batch: &[(std::path::PathBuf, Kind)]| {
        batch.iter().filter_map(|(path, kind)| {
            let meta = path.symlink_metadata().ok()?;
            if !meta.is_file() { return None; }
            catalog.read(path, *kind, &meta, folder_id)
        }).collect::<Vec<_>>()
    };
    let items = if files.len() <= 96 {
        read(&files)
    } else {
        std::thread::scope(|scope| {
            let jobs: Vec<_> = files.chunks(files.len().div_ceil(4).max(96))
                .map(|batch| scope.spawn(move || read(batch))).collect();
            jobs.into_iter().flat_map(|job| job.join().unwrap()).collect()
        })
    };
    for item in &items { catalog.remember(item); }
    ScanResult { unreadable: files.len() - items.len(), items }
}

// PNG, WebP, HEIF 등은 같은 확장자로 정지 사진과 애니메이션을 모두 담을 수 있다.
#[cfg(target_os = "macos")]
fn single_frame(path: &Path) -> bool {
    use objc2::rc::Retained;
    use objc2_foundation::{NSString, NSURL};
    use std::ffi::c_void;

    #[link(name = "ImageIO", kind = "framework")]
    unsafe extern "C" {
        fn CGImageSourceCreateWithURL(url: *const c_void, options: *const c_void) -> *const c_void;
        fn CGImageSourceGetCount(source: *const c_void) -> usize;
    }
    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        fn CFRelease(value: *const c_void);
    }

    let url = NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
    // NSURL은 CFURL과 호환되며 Create로 받은 참조 하나만 해제한다.
    unsafe {
        let source = CGImageSourceCreateWithURL(Retained::as_ptr(&url).cast(), std::ptr::null());
        if source.is_null() { return false; }
        let count = CGImageSourceGetCount(source);
        CFRelease(source);
        count == 1
    }
}

pub fn supports_still_preview(path: &Path, kind: Kind) -> bool {
    if !matches!(kind, Kind::Image) { return false; }
    let ext = path.extension().and_then(|value| value.to_str()).unwrap_or("").to_ascii_lowercase();
    if matches!(ext.as_str(), "jpg" | "jpeg" | "bmp") { return true; }
    #[cfg(target_os = "macos")]
    { single_frame(path) }
    #[cfg(not(target_os = "macos"))]
    { false }
}

pub fn read_item(path: &Path, kind: Kind, meta: &fs::Metadata, folder_id: &str) -> Option<Scanned> {
    let mut item = file_info(path, kind, meta, folder_id);
    if kind != Kind::Video {
        (item.width, item.height, item.taken_at) = image_info(path)?;
        item.still_preview = Some(supports_still_preview(path, kind));
    }
    Some(item)
}

pub fn image_info(path: &Path) -> Option<(u32, u32, Option<String>)> {
    let size = imagesize::size(path).ok()?;
    let exif = read_exif(path);
    let (w, h) = (size.width as u32, size.height as u32);
    let (w, h) = if matches!(exif.orientation, Some(5..=8)) { (h, w) } else { (w, h) };
    Some((w, h, exif.taken_at))
}

pub fn file_info(path: &Path, kind: Kind, meta: &fs::Metadata, folder_id: &str) -> Scanned {
    let created_ms = meta
        .created()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    Scanned {
        path: path.to_string_lossy().into_owned(),
        kind,
        still_preview: Some(false),
        name: path.file_name().unwrap_or_default().to_string_lossy().into_owned(),
        width: 0,
        height: 0,
        stamp: crate::catalog::stamp(meta),
        bytes: meta.len(),
        modified_ms: meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64),
        taken_at: None,
        created_ms,
        folder_id: folder_id.to_owned(),
    }
}

#[derive(Default)]
struct ExifInfo {
    taken_at: Option<String>,
    orientation: Option<u32>,
}

fn read_exif(path: &Path) -> ExifInfo {
    let Ok(file) = fs::File::open(path) else { return ExifInfo::default() };
    let Ok(exif) = exif::Reader::new().read_from_container(&mut BufReader::new(file)) else {
        return ExifInfo::default();
    };
    let taken_at = exif
        .get_field(exif::Tag::DateTimeOriginal, exif::In::PRIMARY)
        .and_then(|field| match &field.value {
            exif::Value::Ascii(parts) => parts.first().and_then(|bytes| exif_stamp(&String::from_utf8_lossy(bytes))),
            _ => None,
        });
    let orientation = exif
        .get_field(exif::Tag::Orientation, exif::In::PRIMARY)
        .and_then(|field| field.value.get_uint(0));
    ExifInfo { taken_at, orientation }
}

/// "2026:11:28 09:00:00"을 "2026-11-28T09:00"으로 바꾼다. 빈 날짜("0000:00:00")는 버린다.
pub fn exif_stamp(text: &str) -> Option<String> {
    let text = text.trim();
    let (date, time) = text.split_once(' ')?;
    let parts: Vec<&str> = date.split(':').collect();
    if parts.len() != 3 || parts.iter().any(|p| p.parse::<u32>().is_err()) {
        return None;
    }
    let (year, month, day) = (parts[0].parse::<u32>().ok()?, parts[1].parse::<u32>().ok()?, parts[2].parse::<u32>().ok()?);
    if year == 0 || !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    let hm: Vec<&str> = time.split(':').collect();
    let (hour, minute) = (hm.first()?.parse::<u32>().ok()?, hm.get(1)?.parse::<u32>().ok()?);
    Some(format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(target_os = "macos")]
    #[test]
    fn only_single_frame_pngs_use_still_previews() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"));
        assert!(supports_still_preview(&root.join("icons/icon.png"), Kind::Image));
        assert!(!supports_still_preview(&root.join("tests/fixtures/two-frame.png"), Kind::Image));
        assert!(!supports_still_preview(&root.join("missing.png"), Kind::Image));
    }

    #[test]
    fn exif_stamps() {
        assert_eq!(exif_stamp("2026:11:28 09:05:33").as_deref(), Some("2026-11-28T09:05"));
        assert_eq!(exif_stamp("0000:00:00 00:00:00"), None);
        assert_eq!(exif_stamp("garbage"), None);
    }

    #[test]
    fn kinds() {
        assert_eq!(kind_of(Path::new("a.JPG")), Some(Kind::Image));
        assert_eq!(kind_of(Path::new("a.heic")), Some(Kind::Image));
        assert_eq!(kind_of(Path::new("a.gif")), Some(Kind::Gif));
        assert_eq!(kind_of(Path::new("a.MOV")), Some(Kind::Video));
        assert_eq!(kind_of(Path::new("a.txt")), None);
        assert_eq!(kind_of(Path::new("noext")), None);
    }
}
