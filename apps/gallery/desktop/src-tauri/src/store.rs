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
    pub original_path: String,
    pub trashed_path: String,
    pub item: Scanned,
}

#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct Stored {
    pub folders: Vec<SavedFolder>,
    /// 원본 경로마다의 정보
    pub meta: HashMap<String, Meta>,
    pub trash: Vec<TrashEntry>,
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
}
