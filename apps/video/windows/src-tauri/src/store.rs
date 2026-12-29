// 폴더 목록과 설정(library.json), 이어보기 기록과 자막 설정(history.json)을 앱 데이터 폴더에 둔다.
// 저장소와 영상 폴더에는 아무것도 쓰지 않는다.
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

use crate::library::{natural_order, path_key};

pub const RECENT_LIMIT: usize = 20;
pub const DEFAULT_SUBTITLE_SIZE: u32 = 20;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FolderSort {
    #[default]
    Added,
    Name,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Library {
    // 더한 순서대로 둔다.
    pub folders: Vec<String>,
    pub sort: FolderSort,
    pub volume: u32,
    pub muted: bool,
}

impl Default for Library {
    fn default() -> Self {
        Library { folders: Vec::new(), sort: FolderSort::Added, volume: 100, muted: false }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Record {
    pub path: String,
    pub position_ms: i64,
    pub duration_ms: i64,
    pub played_at_ms: i64,
    // 옮긴 파일을 다시 고를 때 같은 영상인지 견준다.
    pub bytes: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase", tag = "kind")]
pub enum SubtitleChoice {
    Off,
    Embedded { id: i64 },
    External { path: String },
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SubtitleSettings {
    // None이면 한 번도 고르지 않은 영상이라 같은 이름의 자막을 찾아 붙인다.
    pub choice: Option<SubtitleChoice>,
    // 자막 파일마다 고른 언어.
    pub languages: HashMap<String, String>,
    pub delay_ms: i64,
    pub size: u32,
}

impl Default for SubtitleSettings {
    fn default() -> Self {
        SubtitleSettings { choice: None, languages: HashMap::new(), delay_ms: 0, size: DEFAULT_SUBTITLE_SIZE }
    }
}

// 영상 하나에 딸린 기록 전부. 지우고 되돌릴 때 함께 움직인다.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Entry {
    pub record: Option<Record>,
    pub subtitle: Option<SubtitleSettings>,
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct History {
    videos: HashMap<String, Entry>,
}

// JSON 파일 하나. 읽지 못한 파일은 덮어쓰지 않아 사람이 고칠 수 있게 남긴다.
struct Document<T> {
    file: PathBuf,
    value: T,
    writable: bool,
}

impl<T: Clone + Default + Serialize + DeserializeOwned> Document<T> {
    fn load(file: PathBuf) -> (Self, Option<String>) {
        let loaded = match fs::read(&file) {
            Ok(raw) => serde_json::from_slice(&raw).map_err(|e| e.to_string()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(T::default()),
            Err(e) => Err(e.to_string()),
        };
        match loaded {
            Ok(value) => (Document { file, value, writable: true }, None),
            Err(error) => {
                let warning = format!("{}을 읽지 못해 저장을 멈췄습니다. {error}", file.display());
                (Document { file, value: T::default(), writable: false }, Some(warning))
            }
        }
    }

    // 다 쓴 파일로 바꿔 끼운 뒤에만 메모리에 반영한다. 쓰다가 꺼져도 이전 내용이 남는다.
    fn edit(&mut self, change: impl FnOnce(&mut T)) -> Result<(), String> {
        if !self.writable {
            return Err("기록 파일을 읽지 못해 저장하지 않았습니다. 앱 데이터 폴더의 파일을 확인한 뒤 다시 실행하세요".into());
        }
        let mut edited = self.value.clone();
        change(&mut edited);
        self.write(&edited).map_err(|e| format!("기록을 저장하지 못했습니다: {e}"))?;
        self.value = edited;
        Ok(())
    }

    fn write(&self, value: &T) -> std::io::Result<()> {
        if let Some(dir) = self.file.parent() {
            fs::create_dir_all(dir)?;
        }
        let temp = self.file.with_extension("tmp");
        let mut file = File::create(&temp)?;
        file.write_all(&serde_json::to_vec_pretty(value)?)?;
        // 전원이 꺼져도 빈 파일로 바뀌지 않게 내용을 디스크에 먼저 내린다.
        file.sync_all()?;
        fs::rename(&temp, &self.file)
    }
}

pub struct Store {
    library: Document<Library>,
    history: Document<History>,
}

impl Store {
    pub fn load(dir: &Path) -> (Store, Vec<String>) {
        let (library, library_warning) = Document::load(dir.join("library.json"));
        let (history, history_warning) = Document::load(dir.join("history.json"));
        (Store { library, history }, library_warning.into_iter().chain(history_warning).collect())
    }

    pub fn library(&self) -> &Library {
        &self.library.value
    }

    pub fn edit_library(&mut self, change: impl FnOnce(&mut Library)) -> Result<(), String> {
        self.library.edit(change)
    }

    pub fn sorted_folders(&self) -> Vec<String> {
        let mut folders = self.library.value.folders.clone();
        if self.library.value.sort == FolderSort::Name {
            let name = |path: &str| crate::library::file_name(Path::new(path));
            folders.sort_by(|a, b| natural_order(&name(a), &name(b)).then_with(|| a.cmp(b)));
        }
        folders
    }

    // 이미 있는 폴더는 자리를 그대로 둔다.
    pub fn add_folders(&mut self, paths: &[String]) -> Result<usize, String> {
        let known: Vec<String> = self.library.value.folders.iter().map(|path| path_key(path)).collect();
        let mut added: Vec<String> = Vec::new();
        for path in paths {
            let key = path_key(path);
            if !known.contains(&key) && !added.iter().any(|other| path_key(other) == key) {
                added.push(path.clone());
            }
        }
        let count = added.len();
        if count > 0 {
            self.library.edit(|library| library.folders.extend(added))?;
        }
        Ok(count)
    }

    pub fn remove_folder(&mut self, path: &str) -> Result<(), String> {
        let key = path_key(path);
        self.library.edit(|library| library.folders.retain(|folder| path_key(folder) != key))
    }

    pub fn record(&self, path: &str) -> Option<&Record> {
        self.history.value.videos.get(&path_key(path))?.record.as_ref()
    }

    pub fn put_record(&mut self, record: Record) -> Result<(), String> {
        let key = path_key(&record.path);
        self.history.edit(|history| history.videos.entry(key).or_default().record = Some(record))
    }

    pub fn subtitle(&self, path: &str) -> SubtitleSettings {
        self.history.value.videos.get(&path_key(path)).and_then(|entry| entry.subtitle.clone()).unwrap_or_default()
    }

    pub fn put_subtitle(&mut self, path: &str, settings: SubtitleSettings) -> Result<(), String> {
        self.history.edit(|history| history.videos.entry(path_key(path)).or_default().subtitle = Some(settings))
    }

    fn by_latest(&self) -> Vec<&Record> {
        let mut records: Vec<&Record> = self.history.value.videos.values().filter_map(|entry| entry.record.as_ref()).collect();
        records.sort_by(|a, b| b.played_at_ms.cmp(&a.played_at_ms).then_with(|| a.path.cmp(&b.path)));
        records
    }

    pub fn recent(&self) -> Vec<Record> {
        self.by_latest().into_iter().take(RECENT_LIMIT).cloned().collect()
    }

    // 이 폴더와 하위 폴더에서 가장 최근에 본 영상.
    pub fn latest_in(&self, folder: &str) -> Option<Record> {
        let mut prefix = path_key(folder);
        if !prefix.ends_with('\\') {
            prefix.push('\\');
        }
        self.by_latest().into_iter().find(|record| path_key(&record.path).starts_with(&prefix)).cloned()
    }

    // 지운 기록을 돌려준다. 되돌릴 때 put_entries에 그대로 넣는다.
    pub fn take_entries(&mut self, paths: &[String]) -> Result<Vec<(String, Entry)>, String> {
        let taken: Vec<(String, Entry)> = paths.iter().filter_map(|path| {
            let key = path_key(path);
            self.history.value.videos.get(&key).map(|entry| (key, entry.clone()))
        }).collect();
        if !taken.is_empty() {
            self.history.edit(|history| {
                for (key, _) in &taken {
                    history.videos.remove(key);
                }
            })?;
        }
        Ok(taken)
    }

    pub fn put_entries(&mut self, entries: Vec<(String, Entry)>) -> Result<(), String> {
        if entries.is_empty() {
            return Ok(());
        }
        // 지운 뒤 다시 본 영상은 새 기록이 앞선다.
        self.history.edit(|history| {
            for (key, entry) in entries {
                history.videos.entry(key).or_insert(entry);
            }
        })
    }

    // 옮긴 파일로 기록을 넘긴다. 그 자리에 이미 기록이 있으면 그 기록을 지킨다.
    pub fn move_entry(&mut self, from: &str, to: &str) -> Result<(), String> {
        let (from_key, to_key) = (path_key(from), path_key(to));
        self.history.edit(|history| {
            if from_key == to_key || history.videos.get(&to_key).is_some_and(|entry| entry.record.is_some()) {
                return;
            }
            if let Some(mut entry) = history.videos.remove(&from_key) {
                if let Some(record) = &mut entry.record {
                    record.path = to.to_string();
                }
                history.videos.insert(to_key, entry);
            }
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TempDir(PathBuf);

    impl TempDir {
        fn new(name: &str) -> TempDir {
            let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
            let dir = std::env::temp_dir().join(format!("video-{name}-{}-{nanos}", std::process::id()));
            fs::create_dir(&dir).unwrap();
            TempDir(dir)
        }
        fn open(&self) -> Store {
            let (store, warnings) = Store::load(&self.0);
            assert!(warnings.is_empty(), "{warnings:?}");
            store
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn record(path: &str, position_ms: i64, played_at_ms: i64) -> Record {
        Record { path: path.into(), position_ms, duration_ms: 60_000, played_at_ms, bytes: 1 }
    }

    #[test]
    fn position_survives_reopening_and_path_case() {
        let dir = TempDir::new("reopen");
        dir.open().put_record(record(r"C:\영상\Clip.mkv", 12_000, 1)).unwrap();
        assert_eq!(dir.open().record(r"c:\영상\clip.MKV").unwrap().position_ms, 12_000);
    }

    #[test]
    fn unreadable_history_is_never_replaced() {
        let dir = TempDir::new("broken");
        fs::write(dir.0.join("history.json"), b"{").unwrap();
        let (mut store, warnings) = Store::load(&dir.0);
        assert_eq!(warnings.len(), 1);
        assert!(store.put_record(record("a.mkv", 1, 1)).is_err());
        assert!(store.record("a.mkv").is_none());
        assert_eq!(fs::read(dir.0.join("history.json")).unwrap(), b"{");
        // 폴더 목록은 따로 있어 계속 쓸 수 있다.
        assert_eq!(store.add_folders(&["C:\\A".into()]), Ok(1));
    }

    #[test]
    fn failed_write_keeps_the_previous_value() {
        let dir = TempDir::new("failed");
        let mut store = dir.open();
        store.put_record(record("a.mkv", 1_000, 1)).unwrap();
        let blocked = dir.0.join("history.tmp");
        fs::create_dir(&blocked).unwrap();
        assert!(store.put_record(record("a.mkv", 2_000, 2)).is_err());
        assert_eq!(store.record("a.mkv").unwrap().position_ms, 1_000);
        fs::remove_dir(blocked).unwrap();
        assert_eq!(dir.open().record("a.mkv").unwrap().position_ms, 1_000);
    }

    #[test]
    fn removing_a_folder_keeps_its_records() {
        let dir = TempDir::new("folder");
        let mut store = dir.open();
        assert_eq!(store.add_folders(&["C:\\ten".into(), "C:\\Two2".into(), "c:\\TEN".into()]), Ok(2));
        store.put_record(record("C:\\ten\\sub\\a.mkv", 5_000, 1)).unwrap();
        store.put_record(record("C:\\tenth\\b.mkv", 5_000, 9)).unwrap();
        assert_eq!(store.latest_in("C:\\ten").unwrap().path, "C:\\ten\\sub\\a.mkv");
        store.remove_folder("C:\\TEN").unwrap();
        let reopened = dir.open();
        assert_eq!(reopened.sorted_folders(), ["C:\\Two2"]);
        assert_eq!(reopened.record("C:\\ten\\sub\\a.mkv").unwrap().position_ms, 5_000);
    }

    #[test]
    fn folder_order_is_added_first_then_name() {
        let dir = TempDir::new("sort");
        let mut store = dir.open();
        store.add_folders(&["D:\\Series10".into(), "C:\\series2".into()]).unwrap();
        assert_eq!(store.sorted_folders(), ["D:\\Series10", "C:\\series2"]);
        store.edit_library(|library| library.sort = FolderSort::Name).unwrap();
        assert_eq!(dir.open().sorted_folders(), ["C:\\series2", "D:\\Series10"]);
    }

    #[test]
    fn recent_shows_twenty_but_older_positions_remain() {
        let dir = TempDir::new("recent");
        let mut store = dir.open();
        for index in 0..23 {
            store.put_record(record(&format!("{index}.mkv"), index, index)).unwrap();
        }
        let recent = store.recent();
        assert_eq!((recent.len(), recent[0].path.as_str()), (20, "22.mkv"));
        assert_eq!(store.record("1.mkv").unwrap().position_ms, 1);
    }

    #[test]
    fn removed_records_come_back_with_subtitles_unless_watched_again() {
        let dir = TempDir::new("undo");
        let mut store = dir.open();
        let settings = SubtitleSettings { choice: Some(SubtitleChoice::Embedded { id: 2 }), delay_ms: 500, ..Default::default() };
        store.put_record(record("a.mkv", 1_000, 1)).unwrap();
        store.put_subtitle("a.mkv", settings.clone()).unwrap();
        store.put_record(record("b.mkv", 2_000, 2)).unwrap();
        let taken = store.take_entries(&["A.mkv".into(), "b.mkv".into(), "없음.mkv".into()]).unwrap();
        assert!(dir.open().recent().is_empty());
        store.put_record(record("b.mkv", 9_000, 3)).unwrap();
        store.put_entries(taken).unwrap();
        let reopened = dir.open();
        assert_eq!(reopened.record("a.mkv").unwrap().position_ms, 1_000);
        assert_eq!(reopened.subtitle("a.mkv"), settings);
        assert_eq!(reopened.record("b.mkv").unwrap().position_ms, 9_000);
    }

    #[test]
    fn moved_file_takes_its_position_but_never_replaces_another_record() {
        let dir = TempDir::new("move");
        let mut store = dir.open();
        store.put_record(record("C:\\old\\a.mkv", 7_000, 1)).unwrap();
        store.put_record(record("C:\\new\\b.mkv", 3_000, 2)).unwrap();
        store.move_entry("C:\\old\\a.mkv", "C:\\new\\b.mkv").unwrap();
        assert_eq!(store.record("C:\\new\\b.mkv").unwrap().position_ms, 3_000);
        store.move_entry("C:\\old\\a.mkv", "C:\\new\\a.mkv").unwrap();
        assert!(store.record("C:\\old\\a.mkv").is_none());
        let moved = store.record("C:\\new\\a.mkv").unwrap();
        assert_eq!((moved.position_ms, moved.path.as_str()), (7_000, "C:\\new\\a.mkv"));
    }
}
