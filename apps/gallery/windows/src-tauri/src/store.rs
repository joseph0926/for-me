// 보관함 폴더 목록과 항목마다 사용자가 붙인 정보(이름, 메모, 태그, 별점 등)를 앱 데이터 폴더의 JSON에 둔다.
// 원본 파일과 그 안의 메타데이터는 바꾸지 않는다.
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Deserializer, Serialize};

pub const COLOR_TAGS: [&str; 7] = ["red", "orange", "yellow", "green", "blue", "purple", "gray"];

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Meta {
    // 비어 있으면 파일 이름을 보여 준다.
    pub title: Option<String>,
    pub note: String,
    pub tags: Vec<String>,
    pub rating: u8,
    pub favorite: bool,
    pub color_tag: Option<String>,
    pub trashed: bool,
    pub trash_order: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    trash_file: Option<FileStamp>,
}

// 경로를 재사용한 파일과 같은 파일에 새로 쓴 내용을 모두 구분한다.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct FileStamp {
    volume: u64,
    index: u64,
    created: std::time::SystemTime,
    modified: std::time::SystemTime,
    bytes: u64,
}

impl FileStamp {
    pub fn read(path: &Path) -> Result<Self, String> {
        Self::inspect(path).map_err(|e| format!("파일을 확인하지 못했습니다: {e}"))
    }

    fn inspect(path: &Path) -> std::io::Result<Self> {
        if !fs::symlink_metadata(path)?.is_file() {
            return Err(std::io::ErrorKind::InvalidInput.into());
        }
        let file = fs::File::open(path)?;
        let meta = file.metadata()?;
        #[cfg(windows)]
        let (volume, index) = {
            use std::os::windows::io::AsRawHandle;
            use windows::Win32::Foundation::HANDLE;
            use windows::Win32::Storage::FileSystem::{BY_HANDLE_FILE_INFORMATION, GetFileInformationByHandle};
            let mut info = BY_HANDLE_FILE_INFORMATION::default();
            // file이 열린 동안 해당 핸들의 정보를 초기화한 구조체에 받는다.
            unsafe { GetFileInformationByHandle(HANDLE(file.as_raw_handle()), &mut info) }
                .map_err(std::io::Error::other)?;
            (u64::from(info.dwVolumeSerialNumber), (u64::from(info.nFileIndexHigh) << 32) | u64::from(info.nFileIndexLow))
        };
        #[cfg(unix)]
        let (volume, index) = {
            use std::os::unix::fs::MetadataExt;
            (meta.dev(), meta.ino())
        };
        if index == 0 { return Err(std::io::ErrorKind::Unsupported.into()); }
        Ok(Self { volume, index, created: meta.created()?, modified: meta.modified()?, bytes: meta.len() })
    }

    pub fn matches_scan(&self, bytes: u64, created_ms: i64, modified_ms: i64) -> bool {
        let ms = |time: std::time::SystemTime| time.duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
        self.bytes == bytes && ms(self.created) == created_ms && ms(self.modified) == modified_ms
    }
}

impl Meta {
    pub fn for_file(&self, path: &Path) -> Self {
        let mut shown = self.clone();
        if let Some(expected) = self.trash_file.as_ref().filter(|_| self.trashed) {
            if FileStamp::read(path).as_ref() != Ok(expected) {
                shown.trashed = false;
                shown.trash_order = 0;
            }
        }
        shown
    }

    pub fn verify_delete(&self, path: &Path) -> Result<(), String> {
        if !self.trashed { return Err("갤러리 휴지통에 없는 파일입니다".into()); }
        let expected = self.trash_file.as_ref().ok_or("이전 버전에서 버린 파일입니다. 복원 후 다시 휴지통에 넣어 주세요")?;
        if &FileStamp::read(path)? != expected {
            return Err("파일이 바뀌어 옮기지 않았습니다".into());
        }
        Ok(())
    }
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct StoreData {
    roots: Vec<String>,
    // 모든 항목, 즐겨찾기, 최근 추가, 휴지통에서 뺄 보관함 폴더. roots에 있는 것만 둔다.
    hidden_roots: Vec<String>,
    // 항목 id(경로의 해시)마다 하나.
    meta: HashMap<String, Meta>,
}

#[derive(Clone)]
pub struct Store {
    file: PathBuf,
    data: StoreData,
    writable: bool,
}

impl Store {
    pub fn load(file: PathBuf) -> (Store, Option<String>) {
        let loaded = match fs::read(&file) {
            Ok(raw) => serde_json::from_slice(&raw).map_err(|e| e.to_string()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(StoreData::default()),
            Err(e) => Err(e.to_string()),
        };
        match loaded {
            Ok(data) => (Store { file, data, writable: true }, None),
            Err(error) => (Store { file, data: StoreData::default(), writable: false },
                Some(format!("보관함을 읽지 못해 저장을 중단했습니다. 파일과 권한을 확인한 뒤 다시 실행하세요. {error}"))),
        }
    }

    pub fn ensure_writable(&self) -> Result<(), String> {
        if self.writable { Ok(()) } else { Err("보관함 파일과 권한을 확인한 뒤 다시 실행하세요".into()) }
    }

    // 임시 파일에 다 쓴 뒤 바꿔 끼워, 쓰다가 꺼져도 이전 내용이 남게 한다.
    pub fn save(&self) -> Result<(), String> {
        self.ensure_writable()?;
        if let Some(dir) = self.file.parent() {
            fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        let json = serde_json::to_string_pretty(&self.data).map_err(|e| e.to_string())?;
        let temp = self.file.with_extension("tmp");
        fs::write(&temp, json).map_err(|e| e.to_string())?;
        fs::rename(&temp, &self.file).map_err(|e| e.to_string())
    }

    pub fn roots(&self) -> &[String] {
        &self.data.roots
    }

    // 빠진 보관함 폴더의 숨김 표시도 함께 지운다. 같은 경로를 다시 더하면 보이는 상태로 시작한다.
    pub fn save_roots(&mut self, roots: Vec<String>) -> Result<(), String> {
        let mut edited = self.clone();
        edited.set_roots(roots);
        edited.save()?;
        self.data = edited.data;
        Ok(())
    }

    fn set_roots(&mut self, roots: Vec<String>) {
        self.data.hidden_roots.retain(|hidden| roots.contains(hidden));
        self.data.roots = roots;
    }

    pub fn hidden_roots(&self) -> &[String] {
        &self.data.hidden_roots
    }

    pub fn set_root_hidden_and_save(&mut self, root: &str, hidden: bool) -> Result<(), String> {
        if !self.data.roots.iter().any(|existing| existing == root) {
            return Err(format!("보관함에 없는 폴더입니다: {root}"));
        }
        let mut edited = self.clone();
        edited.data.hidden_roots.retain(|existing| existing != root);
        if hidden {
            edited.data.hidden_roots.push(root.to_string());
        }
        edited.save()?;
        self.data = edited.data;
        Ok(())
    }

    pub fn meta(&self, id: &str) -> Option<&Meta> {
        self.data.meta.get(id)
    }

    pub fn remove_meta(&mut self, id: &str) {
        self.data.meta.remove(id);
    }

    // 파일을 옮기면 경로에서 만든 id가 바뀌므로, 붙여 둔 정보를 새 id로 넘긴다.
    pub fn move_meta(&mut self, from: &str, to: &str) {
        if let Some(meta) = self.data.meta.remove(from) {
            self.data.meta.insert(to.to_string(), meta);
        }
    }

    #[cfg(test)]
    fn apply_and_save(&mut self, op: MetaOp) -> Result<(), String> {
        self.save_edit(op, |_| Err("파일을 확인하지 못했습니다".into()))
    }

    pub fn save_edit(&mut self, op: MetaOp, inspect: impl Fn(&str) -> Result<FileStamp, String>) -> Result<(), String> {
        self.ensure_writable()?;
        let mut edited = self.clone();
        edited.apply(op, inspect)?;
        edited.save()?;
        self.data = edited.data;
        Ok(())
    }

    fn apply(&mut self, op: MetaOp, inspect: impl Fn(&str) -> Result<FileStamp, String>) -> Result<(), String> {
        match op {
            MetaOp::Patch { ids, patch } => {
                if let Some(rating) = patch.rating {
                    if rating > 5 {
                        return Err(format!("별점은 0~5여야 합니다: {rating}"));
                    }
                }
                if let Some(Some(tag)) = &patch.color_tag {
                    if !COLOR_TAGS.contains(&tag.as_str()) {
                        return Err(format!("알 수 없는 색 태그입니다: {tag}"));
                    }
                }
                for id in ids {
                    let meta = self.data.meta.entry(id.clone()).or_default();
                    if let Some(favorite) = patch.favorite {
                        meta.favorite = favorite;
                    }
                    if let Some(rating) = patch.rating {
                        meta.rating = rating;
                    }
                    if let Some(color_tag) = &patch.color_tag {
                        meta.color_tag = color_tag.clone();
                    }
                    if let Some(trashed) = patch.trashed {
                        meta.trash_file = if trashed { Some(inspect(&id)?) } else { None };
                        meta.trashed = trashed;
                        meta.trash_order = if trashed { patch.trash_order.unwrap_or(0) } else { 0 };
                    }
                }
            }
            MetaOp::Rename { id, name } => {
                let name = name.trim().to_string();
                if name.is_empty() {
                    return Err("빈 이름은 저장하지 않습니다".into());
                }
                self.data.meta.entry(id).or_default().title = Some(name);
            }
            MetaOp::Note { id, note } => self.data.meta.entry(id).or_default().note = note,
            MetaOp::AddTag { ids, tag } => {
                let tag = tag.trim().to_string();
                if tag.is_empty() {
                    return Err("빈 태그는 더하지 않습니다".into());
                }
                for id in ids {
                    let meta = self.data.meta.entry(id).or_default();
                    if !meta.tags.contains(&tag) {
                        meta.tags.push(tag.clone());
                    }
                }
            }
            MetaOp::RemoveTag { id, tag } => {
                if let Some(meta) = self.data.meta.get_mut(&id) {
                    meta.tags.retain(|other| other != &tag);
                }
            }
        }
        Ok(())
    }
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum MetaOp {
    Patch { ids: Vec<String>, patch: MetaPatch },
    Rename { id: String, name: String },
    Note { id: String, note: String },
    AddTag { ids: Vec<String>, tag: String },
    RemoveTag { id: String, tag: String },
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetaPatch {
    favorite: Option<bool>,
    rating: Option<u8>,
    // 빠진 값(바꾸지 않음)과 null(색 태그 지우기)을 구분한다.
    #[serde(default, deserialize_with = "present")]
    color_tag: Option<Option<String>>,
    trashed: Option<bool>,
    trash_order: Option<i64>,
}

fn present<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<Option<String>>, D::Error> {
    Option::<String>::deserialize(deserializer).map(Some)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "gallery-{name}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
        ));
        fs::create_dir(&dir).unwrap();
        dir
    }

    #[test]
    fn hidden_roots_keep_older_files_and_follow_root_removal() {
        let dir = temp_dir("hidden");
        let file = dir.join("library.json");
        // 숨김 기능 전의 파일: hiddenRoots가 없다.
        fs::write(&file, r#"{"roots":["C:\\A","C:\\B"],"meta":{"x":{"note":"남김"}}}"#).unwrap();
        let (mut store, warning) = Store::load(file.clone());
        assert!(warning.is_none());
        assert!(store.hidden_roots().is_empty());
        assert_eq!(store.meta("x").unwrap().note, "남김");

        store.set_root_hidden_and_save("C:\\B", true).unwrap();
        store.set_root_hidden_and_save("C:\\B", true).unwrap();
        assert!(store.set_root_hidden_and_save("C:\\Z", true).is_err());
        let (mut reopened, _) = Store::load(file.clone());
        assert_eq!(reopened.hidden_roots(), ["C:\\B"]);
        assert_eq!(reopened.roots(), ["C:\\A", "C:\\B"]);

        reopened.set_roots(vec!["C:\\A".into()]);
        reopened.save().unwrap();
        let (after_remove, _) = Store::load(file.clone());
        fs::remove_file(file).unwrap();
        fs::remove_dir(dir).unwrap();
        assert!(after_remove.hidden_roots().is_empty());
        assert_eq!(after_remove.meta("x").unwrap().note, "남김");
    }

    #[test]
    fn failed_edit_leaves_previous_value_in_memory_and_on_disk() {
        let dir = std::env::temp_dir().join(format!(
            "gallery-store-{}-{}",
            std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
        ));
        fs::create_dir(&dir).unwrap();
        let file = dir.join("library.json");
        let (mut store, _) = Store::load(file.clone());
        let edit = |text: &str| MetaOp::Note { id: "a".into(), note: text.into() };
        store.apply_and_save(edit("처음")).unwrap();
        // 임시 파일 자리를 폴더로 막아 실제 파일 쓰기를 실패시킨다.
        let blocked = file.with_extension("tmp");
        fs::create_dir(&blocked).unwrap();
        assert!(store.apply_and_save(edit("실패")).is_err());
        fs::remove_dir(blocked).unwrap();
        let after_failure = store.meta("a").unwrap().note.clone();
        store.apply_and_save(MetaOp::AddTag { ids: vec!["a".into()], tag: "보관".into() }).unwrap();
        let (reopened, warning) = Store::load(file.clone());
        fs::remove_file(file).unwrap();
        fs::remove_dir(dir).unwrap();

        assert_eq!(after_failure, "처음");
        assert!(warning.is_none());
        let meta = reopened.meta("a").unwrap();
        assert_eq!(meta.note, "처음");
        assert_eq!(meta.tags, ["보관"]);
    }
    #[test]
    fn read_failure_never_replaces_the_library() {
        let dir = temp_dir("read");
        let file = dir.join("library.json");
        fs::create_dir(&file).unwrap();
        let (mut store, warning) = Store::load(file.clone());
        assert!(warning.is_some());
        fs::remove_dir(&file).unwrap();
        let old = br#"{"roots":["old"]}"#;
        fs::write(&file, old).unwrap();
        assert!(store.save_roots(vec!["new".into()]).is_err());
        assert!(store.roots().is_empty());
        assert_eq!(fs::read(&file).unwrap(), old);
        for broken in [b"{".as_slice(), &[255]] {
            fs::write(&file, broken).unwrap();
            let (store, warning) = Store::load(file.clone());
            assert!(warning.is_some());
            assert!(store.save().is_err());
            assert_eq!(fs::read(&file).unwrap(), broken);
        }
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn only_the_marked_file_can_be_sent_to_the_system_bin() {
        let dir = temp_dir("identity");
        let file = dir.join("library.json");
        let photo = dir.join("photo.jpg");
        fs::write(&photo, b"one").unwrap();
        fs::write(&file, br#"{"meta":{"x":{"trashed":true,"rating":4}}}"#).unwrap();
        let (mut store, warning) = Store::load(file.clone());
        assert!(warning.is_none());
        assert!(store.meta("x").unwrap().verify_delete(&photo).is_err());
        let patch = |trashed: bool| serde_json::from_value::<MetaOp>(serde_json::json!({
            "type":"patch","ids":["x"],"patch":{"trashed":trashed}
        })).unwrap();
        store.apply_and_save(patch(false)).unwrap();
        assert!(store.meta("x").unwrap().verify_delete(&photo).is_err());
        store.save_edit(patch(true), |_| FileStamp::read(&photo)).unwrap();
        let (reopened, _) = Store::load(file);
        let meta = reopened.meta("x").unwrap();
        assert_eq!(meta.rating, 4);
        assert!(meta.verify_delete(&photo).is_ok());
        fs::rename(&photo, dir.join("old.jpg")).unwrap();
        fs::write(&photo, b"two").unwrap();
        assert!(!meta.for_file(&photo).trashed);
        assert!(meta.verify_delete(&photo).is_err());
        assert_eq!(fs::read(&photo).unwrap(), b"two");
        fs::remove_dir_all(dir).unwrap();
    }

}
