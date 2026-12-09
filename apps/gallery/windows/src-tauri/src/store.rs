// 보관함 폴더 목록과 항목마다 사용자가 붙인 정보(이름, 메모, 태그, 별점 등)를 앱 데이터 폴더의 JSON에 둔다.
// 원본 파일과 그 안의 메타데이터는 바꾸지 않는다.
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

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
}

impl Store {
    // 파일이 깨졌으면 옆에 남겨 두고 빈 보관함으로 시작한다. 그 사실은 경고로 화면까지 전한다.
    pub fn load(file: PathBuf) -> (Store, Option<String>) {
        let raw = match fs::read_to_string(&file) {
            Ok(raw) => raw,
            Err(_) => return (Store { file, data: StoreData::default() }, None),
        };
        match serde_json::from_str::<StoreData>(&raw) {
            Ok(data) => (Store { file, data }, None),
            Err(error) => {
                let aside = file.with_extension("broken.json");
                let _ = fs::rename(&file, &aside);
                let warning = format!("보관함 정보를 읽지 못해 새로 시작합니다({error}). 이전 파일: {}", aside.display());
                (Store { file, data: StoreData::default() }, Some(warning))
            }
        }
    }

    // 임시 파일에 다 쓴 뒤 바꿔 끼워, 쓰다가 꺼져도 이전 내용이 남게 한다.
    pub fn save(&self) -> Result<(), String> {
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
    pub fn set_roots(&mut self, roots: Vec<String>) {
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

    pub fn apply_and_save(&mut self, op: MetaOp) -> Result<(), String> {
        let mut edited = self.clone();
        edited.apply(op)?;
        edited.save()?;
        self.data = edited.data;
        Ok(())
    }

    fn apply(&mut self, op: MetaOp) -> Result<(), String> {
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
                    let meta = self.data.meta.entry(id).or_default();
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
}
