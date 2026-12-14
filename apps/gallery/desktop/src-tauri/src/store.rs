// 앱이 저장하는 것: 고른 폴더의 북마크, 항목마다의 즐겨찾기와 태그 같은 정보, 앱 안 휴지통 목록.
// 원본 폴더에는 아무것도 쓰지 않는다. 파일은 앱 지원 폴더의 library.json 한 개다.
use crate::scan::Scanned;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SavedFolder {
    pub id: String,
    pub bookmark: Vec<u8>,
    #[serde(default)]
    pub hidden: bool,
    /// 마지막으로 찾은 경로. 북마크를 풀지 못할 때 안내에 쓴다.
    pub last_path: String,
}

/// 항목마다 앱 안에만 두는 정보. 파일이나 파일의 확장 속성에는 쓰지 않는다.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Meta {
    pub favorite: bool,
    pub color_tag: Option<String>,
    pub note: String,
    pub tags: Vec<String>,
    pub rating: u8,
}

/// 앱에서 휴지통으로 보낸 항목. 되돌릴 자리와 휴지통 안 위치를 함께 둔다.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TrashEntry {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    file_number: Option<u64>,
    pub original_path: String,
    pub trashed_path: String,
    pub item: Scanned,
}

#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct Stored {
    pub folders: Vec<SavedFolder>,
    /// 보관함은 원본 경로, 휴지통은 삭제 건별 번호로 찾는다.
    pub meta: HashMap<String, Meta>,
    pub trash: Vec<TrashEntry>,
}

impl Stored {
    // 이전 버전은 같은 원래 경로의 사진끼리 메모를 공유했다. 구분할 수 없는 값은 각 기록에 보존한다.
    pub fn migrate_trash(&mut self) -> bool {
        let mut migrated = false;
        for entry in &mut self.trash {
            if !entry.id.is_empty() { continue; }
            entry.id = trash_id();
            if let Some(meta) = self.meta.get(&entry.original_path).cloned() {
                self.meta.insert(entry.id.clone(), meta);
            }
            migrated = true;
        }
        if migrated {
            for entry in &self.trash {
                if matches!(Path::new(&entry.original_path).try_exists(), Ok(false)) {
                    self.meta.remove(&entry.original_path);
                }
            }
        }
        migrated
    }

    pub fn put_in_trash(&mut self, item: Scanned, trashed_path: String) -> String {
        let id = trash_id();
        if let Some(meta) = self.meta.remove(&item.path) {
            self.meta.insert(id.clone(), meta);
        }
        let file_number = file_number(Path::new(&trashed_path));
        self.trash.push(TrashEntry { file_number, original_path: item.path.clone(), trashed_path, id: id.clone(), item });
        id
    }

    // 휴지통 폴더 자체에 접근할 수 있을 때만 Finder에서 지운 기록을 정리한다.
    pub fn prune_trash(&mut self) -> bool {
        let before = self.trash.len();
        self.trash.retain(|entry| {
            let path = Path::new(&entry.trashed_path);
            let missing = matches!(fs::symlink_metadata(path), Err(e) if e.kind() == std::io::ErrorKind::NotFound);
            if missing && path.parent().is_some_and(|dir| fs::read_dir(dir).is_ok()) {
                self.meta.remove(&entry.id);
                return false;
            }
            true
        });
        before != self.trash.len()
    }

    pub fn finish_trash(&mut self, id: &str, restore: bool) -> Result<Option<String>, String> {
        let index = self.trash.iter().position(|entry| entry.id == id).ok_or("휴지통 목록에 없습니다")?;
        let entry = &self.trash[index];
        let file = Path::new(&entry.trashed_path);
        entry.verify_file()?;
        if restore {
            crate::files::restore(file, Path::new(&entry.original_path))?;
        } else {
            crate::files::delete_from_trash(file)?;
        }
        let entry = self.trash.remove(index);
        let meta = self.meta.remove(id);
        if !restore { return Ok(None); }
        if let Some(value) = meta {
            self.meta.insert(entry.original_path.clone(), value);
        }
        Ok(Some(entry.original_path))
    }
}

fn trash_id() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static NEXT: AtomicU64 = AtomicU64::new(0);
    let time = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default();
    format!("trash:{}:{}", time.as_nanos(), NEXT.fetch_add(1, Ordering::Relaxed))
}

#[cfg(unix)]
fn file_number(path: &Path) -> Option<u64> {
    use std::os::unix::fs::MetadataExt;
    fs::symlink_metadata(path).ok().map(|m| m.ino())
}

#[cfg(not(unix))]
fn file_number(_: &Path) -> Option<u64> { None }

impl TrashEntry {
    pub fn verify_file(&self) -> Result<(), String> {
        let info = fs::symlink_metadata(&self.trashed_path).map_err(|_| "휴지통 파일의 위치와 읽기 권한을 확인하세요")?;
        let modified = info.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok());
        if self.file_number.is_some() && self.file_number != file_number(Path::new(&self.trashed_path)) {
            return Err("휴지통 파일이 교체됐습니다. Finder에서 확인하세요".into());
        }
        if !info.is_file() || info.len() != self.item.bytes
            || (self.item.modified_ms != 0 && modified.map(|t| t.as_millis() as u64) != Some(self.item.modified_ms)) {
            return Err("휴지통의 파일이 달라졌습니다. Finder에서 확인하세요".into());
        }
        Ok(())
    }
}

pub struct Store {
    file: PathBuf,
}

impl Store {
    pub fn new(dir: &Path) -> Self {
        Store { file: dir.join("library.json") }
    }

    /// 파일이 없으면 빈 상태다. 읽을 수 없는 파일은 덮어쓰지 않도록 오류로 알린다.
    pub fn load(&self) -> Result<Stored, String> {
        match fs::read(&self.file) {
            Ok(bytes) => serde_json::from_slice(&bytes).map_err(|e| format!("저장한 보관함 정보를 읽지 못했습니다: {e}")),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Stored::default()),
            Err(e) => Err(format!("저장한 보관함 정보를 읽지 못했습니다: {e}")),
        }
    }

    /// 임시 파일에 쓴 뒤 바꿔 끼워, 쓰는 도중 꺼져도 이전 파일이 남게 한다.
    pub fn save(&self, stored: &Stored) -> Result<(), String> {
        let dir = self.file.parent().ok_or("저장 폴더가 없습니다")?;
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        let temp = self.file.with_extension("json.tmp");
        let bytes = serde_json::to_vec_pretty(stored).map_err(|e| e.to_string())?;
        fs::write(&temp, bytes).map_err(|e| format!("보관함 정보를 저장하지 못했습니다: {e}"))?;
        fs::rename(&temp, &self.file).map_err(|e| format!("보관함 정보를 저장하지 못했습니다: {e}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip_and_broken_file() {
        let dir = std::env::temp_dir().join(format!("stillfold-store-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let store = Store::new(&dir);
        assert!(store.load().unwrap().folders.is_empty(), "파일이 없으면 빈 상태");
        let mut stored = Stored::default();
        stored.folders.push(SavedFolder { id: "f1".into(), bookmark: vec![1, 2, 3], hidden: false, last_path: "/tmp/x".into() });
        stored.meta.insert("/tmp/x/a.jpg".into(), Meta { favorite: true, rating: 4, ..Meta::default() });
        store.save(&stored).unwrap();
        // 0.2.0이 저장한 폴더에는 숨김 값이 없다.
        let mut legacy: serde_json::Value = serde_json::from_slice(&fs::read(&store.file).unwrap()).unwrap();
        legacy["folders"][0].as_object_mut().unwrap().remove("hidden");
        fs::write(&store.file, serde_json::to_vec(&legacy).unwrap()).unwrap();
        let loaded = store.load().unwrap();
        assert!(!loaded.folders[0].hidden);
        assert_eq!(loaded.folders[0].bookmark, vec![1, 2, 3]);
        assert_eq!(loaded.meta["/tmp/x/a.jpg"].rating, 4);
        fs::write(dir.join("library.json"), b"{").unwrap();
        assert!(store.load().is_err(), "깨진 파일은 오류");
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn trash_records_survive_reconnect_and_do_not_share_a_name() {
        let root = std::env::temp_dir().join(trash_id());
        let bin = root.join(".Trash");
        fs::create_dir_all(&bin).unwrap();
        let store = Store::new(&root);
        let original = root.join("photo.jpg");
        let first = bin.join("photo.jpg");
        let second = bin.join("photo 2.jpg");
        fs::write(&first, b"one").unwrap();
        fs::write(&second, b"two").unwrap();
        let item = serde_json::json!({
            "path": original, "kind":"image", "name":"photo.jpg", "width":1, "height":1,
            "bytes":3, "createdMs":0, "folderId":"folder"
        });
        let old = serde_json::json!({
            "trash":[{"originalPath":original, "trashedPath":first, "item":item}],
            "meta":{(original.to_str().unwrap()):{"note":"첫 사진"}}
        });
        fs::write(&store.file, old.to_string()).unwrap();
        let mut data = store.load().unwrap();
        assert!(data.migrate_trash());
        let id1 = data.trash[0].id.clone();
        data.meta.insert(original.display().to_string(), Meta { rating: 5, ..Meta::default() });
        let id2 = data.put_in_trash(serde_json::from_value(item).unwrap(), second.display().to_string());
        assert_ne!(id1, id2);
        store.save(&data).unwrap();
        let mut data = store.load().unwrap();
        assert!(!data.migrate_trash());
        let offline = root.join("offline");
        fs::rename(&bin, &offline).unwrap();
        assert!(!data.prune_trash());
        assert!(data.finish_trash(&id2, true).is_err());
        fs::rename(&offline, &bin).unwrap();
        assert_eq!(data.meta[&id1].note, "첫 사진");
        data.finish_trash(&id2, true).unwrap();
        assert_eq!(fs::read(&original).unwrap(), b"two");
        assert_eq!(data.meta[original.to_str().unwrap()].rating, 5);
        assert!(data.finish_trash(&id1, true).is_err());
        data.finish_trash(&id1, false).unwrap();
        assert!(!first.exists());
        assert_eq!(fs::read(&original).unwrap(), b"two");
        assert_eq!(data.meta[original.to_str().unwrap()].rating, 5);
        assert!(data.trash.is_empty());
        fs::remove_dir_all(root).unwrap();
    }

}
