// 폴더를 읽고 이름순으로 놓는 규칙과, 영상 옆에서 자막을 찾는 규칙. Android 장면의 VideoFolders와 같다.
use std::cmp::Ordering;
use std::fs;
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;

pub const VIDEO_EXTENSIONS: [&str; 20] = [
    "mp4", "m4v", "mkv", "webm", "mov", "avi", "wmv", "flv", "mpg", "mpeg", "3gp", "3g2", "ts", "mts", "m2ts", "vob", "ogv", "asf",
    "m2v", "mxf",
];
// 같은 순위의 자막이 여럿이면 앞의 형식을 쓴다.
pub const SUBTITLE_EXTENSIONS: [&str; 6] = ["srt", "smi", "sami", "vtt", "ass", "ssa"];
const KOREAN_MARKS: [&str; 5] = ["ko", "kor", "korean", "kr", "ko-kr"];

const HIDDEN_OR_SYSTEM: u32 = 0x2 | 0x4;

pub fn extension(path: &Path) -> String {
    path.extension().map(|ext| ext.to_string_lossy().to_lowercase()).unwrap_or_default()
}

pub fn is_video(path: &Path) -> bool {
    VIDEO_EXTENSIONS.contains(&extension(path).as_str())
}

pub fn is_subtitle(path: &Path) -> bool {
    SUBTITLE_EXTENSIONS.contains(&extension(path).as_str())
}

// Windows 경로는 대소문자를 구분하지 않으므로 소문자로 바꿔 같은 파일의 기록을 하나로 모은다.
pub fn path_key(path: &str) -> String {
    path.replace('/', "\\").to_lowercase()
}

pub fn file_name(path: &Path) -> String {
    path.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_else(|| path.to_string_lossy().into_owned())
}

// 화면에 보이는 영상 이름. 확장자는 뺀다.
pub fn title_of(path: &Path) -> String {
    path.file_stem().map(|name| name.to_string_lossy().into_owned()).unwrap_or_else(|| file_name(path))
}

pub fn millis(time: std::io::Result<SystemTime>) -> i64 {
    time.ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as i64)
}

// 숫자는 크기로, 나머지는 대소문자 없이 견준다. 2편이 10편보다 앞에 온다.
pub fn natural_order(left: &str, right: &str) -> Ordering {
    let (left_lower, right_lower) = (left.to_lowercase(), right.to_lowercase());
    let (mut a, mut b) = (left_lower.as_str(), right_lower.as_str());
    while let (Some(x), Some(y)) = (a.chars().next(), b.chars().next()) {
        if x.is_ascii_digit() && y.is_ascii_digit() {
            let digits = |text: &str| text.find(|c: char| !c.is_ascii_digit()).unwrap_or(text.len());
            let (number_a, rest_a) = a.split_at(digits(a));
            let (number_b, rest_b) = b.split_at(digits(b));
            let (value_a, value_b) = (number_a.trim_start_matches('0'), number_b.trim_start_matches('0'));
            let order = value_a.len().cmp(&value_b.len()).then_with(|| value_a.cmp(value_b));
            if order != Ordering::Equal {
                return order;
            }
            (a, b) = (rest_a, rest_b);
        } else {
            if x != y {
                return x.cmp(&y);
            }
            (a, b) = (&a[x.len_utf8()..], &b[y.len_utf8()..]);
        }
    }
    a.len().cmp(&b.len()).then_with(|| left.cmp(right))
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoFile {
    pub path: String,
    pub title: String,
    pub bytes: u64,
    pub modified_ms: i64,
}

#[derive(Clone, Debug, Serialize)]
pub struct SubFolder {
    pub path: String,
    pub name: String,
}

pub struct Listing {
    pub folders: Vec<SubFolder>,
    pub videos: Vec<VideoFile>,
}

pub fn read_folder(dir: &Path) -> std::io::Result<Listing> {
    let mut listing = Listing { folders: Vec::new(), videos: Vec::new() };
    for entry in fs::read_dir(dir)? {
        // 한 항목을 읽지 못해도 나머지는 보여 준다.
        let Ok(entry) = entry else { continue };
        let path = entry.path();
        let Ok(meta) = fs::metadata(&path) else { continue };
        if meta.file_attributes() & HIDDEN_OR_SYSTEM != 0 {
            continue;
        }
        let shown = path.to_string_lossy().into_owned();
        if meta.is_dir() {
            listing.folders.push(SubFolder { path: shown, name: file_name(&path) });
        } else if is_video(&path) {
            listing.videos.push(VideoFile { path: shown, title: title_of(&path), bytes: meta.len(), modified_ms: millis(meta.modified()) });
        }
    }
    listing.folders.sort_by(|a, b| natural_order(&a.name, &b.name));
    listing.videos.sort_by(|a, b| natural_order(&file_name(Path::new(&a.path)), &file_name(Path::new(&b.path))));
    Ok(listing)
}

// 같은 폴더에서 이 영상 다음에 볼 영상.
pub fn next_video(path: &Path) -> Option<PathBuf> {
    let videos = read_folder(path.parent()?).ok()?.videos;
    let key = path_key(&path.to_string_lossy());
    let index = videos.iter().position(|video| path_key(&video.path) == key)?;
    videos.get(index + 1).map(|video| PathBuf::from(&video.path))
}

pub fn subtitle_for(video: &Path) -> Option<PathBuf> {
    let dir = video.parent()?;
    let names: Vec<String> =
        fs::read_dir(dir).ok()?.flatten().filter(|entry| entry.path().is_file()).map(|entry| entry.file_name().to_string_lossy().into_owned()).collect();
    matching_subtitle(&file_name(video), &names).map(|name| dir.join(name))
}

fn stem(name: &str) -> &str {
    name.rsplit_once('.').map_or(name, |(stem, _)| stem)
}

// 이름이 같은 자막, 한국어 표시가 붙은 자막, 다른 표시가 붙은 자막 순이다.
// "영화.2부.srt"처럼 표시가 다른 영상의 이름이면 그 영상의 자막으로 본다.
fn matching_subtitle<'a>(video: &str, names: &'a [String]) -> Option<&'a String> {
    let base = stem(video).to_lowercase();
    let videos: Vec<String> = names.iter().filter(|name| is_video(Path::new(name))).map(|name| stem(name).to_lowercase()).collect();
    names.iter().filter_map(|name| {
        let format = SUBTITLE_EXTENSIONS.iter().position(|ext| *ext == extension(Path::new(name)))?;
        let subtitle = stem(name).to_lowercase();
        let rank = if subtitle == base {
            0
        } else {
            let mark = subtitle.strip_prefix(&base)?.strip_prefix('.')?;
            let owned_by_other = videos.iter().any(|other| {
                other.len() > base.len() && (subtitle == *other || subtitle.strip_prefix(other.as_str()).is_some_and(|rest| rest.starts_with('.')))
            });
            if owned_by_other {
                return None;
            }
            if KOREAN_MARKS.contains(&mark) { 1 } else { 2 }
        };
        Some(((rank, format, subtitle), name))
    }).min_by(|a, b| a.0.cmp(&b.0)).map(|(_, name)| name)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn matched(video: &str, names: &[&str]) -> Option<String> {
        let names: Vec<String> = names.iter().map(|name| name.to_string()).collect();
        matching_subtitle(video, &names).cloned()
    }

    #[test]
    fn numbers_sort_by_size_and_letters_ignore_case() {
        let mut names = ["Part100000000000000000000_1.mp4", "part10_1.mp4", "Part2_10.mp4", "part2_02.mp4"];
        names.sort_by(|a, b| natural_order(a, b));
        assert_eq!(names, ["part2_02.mp4", "Part2_10.mp4", "part10_1.mp4", "Part100000000000000000000_1.mp4"]);
        let mut korean = ["10편.mkv", "2편.mkv", "1편.mkv"];
        korean.sort_by(|a, b| natural_order(a, b));
        assert_eq!(korean, ["1편.mkv", "2편.mkv", "10편.mkv"]);
    }

    #[test]
    fn subtitle_with_the_same_name_wins_then_korean_mark_then_other_marks() {
        let files = ["Movie.en.srt", "Movie.ko.vtt", "movie.smi", "Movie.srt", "Movie 2.srt", "Movie.srt.bak"];
        assert_eq!(matched("Movie.mkv", &files).as_deref(), Some("Movie.srt"));
        assert_eq!(matched("Movie.mkv", &["Movie.en.srt", "Movie.ko.vtt", "movie.smi"]).as_deref(), Some("movie.smi"));
        assert_eq!(matched("Movie.mkv", &["Movie.en.srt", "Movie.ko.vtt"]).as_deref(), Some("Movie.ko.vtt"));
        assert_eq!(matched("Movie.mkv", &["Movie.en.srt", "Movie 2.srt"]).as_deref(), Some("Movie.en.srt"));
        assert_eq!(matched("Movie.mkv", &["Movie 2.srt", "Movie.srt.bak", "Other.srt"]), None);
    }

    #[test]
    fn numbered_sibling_owns_its_subtitles() {
        let files = ["Movie.mkv", "Movie.Part2.mkv", "Movie.Part2.srt", "Movie.Part2.ko.srt"];
        assert_eq!(matched("Movie.mkv", &files), None);
        assert_eq!(matched("Movie.Part2.mkv", &files).as_deref(), Some("Movie.Part2.srt"));
    }

    #[test]
    fn folder_lists_subfolders_first_and_next_skips_them() {
        let dir = std::env::temp_dir().join(format!("video-library-{}-{}", std::process::id(), millis(Ok(SystemTime::now()))));
        for folder in ["Series10", "series2"] {
            fs::create_dir_all(dir.join(folder)).unwrap();
        }
        for file in ["10편.mkv", "2편.MP4", "메모.txt", "2편.srt"] {
            fs::write(dir.join(file), b"x").unwrap();
        }
        let listing = read_folder(&dir).unwrap();
        assert_eq!(listing.folders.iter().map(|folder| folder.name.as_str()).collect::<Vec<_>>(), ["series2", "Series10"]);
        assert_eq!(listing.videos.iter().map(|video| video.title.as_str()).collect::<Vec<_>>(), ["2편", "10편"]);
        assert_eq!(next_video(&dir.join("2편.mp4")), Some(dir.join("10편.mkv")));
        assert_eq!(next_video(&dir.join("10편.mkv")), None);
        assert_eq!(subtitle_for(&dir.join("2편.MP4")), Some(dir.join("2편.srt")));
        fs::remove_dir_all(&dir).unwrap();
        assert!(read_folder(&dir).is_err());
    }
}
