// 파일 자체를 다시 열어 크기와 촬영 정보를 해석하는 비용만 줄인다.
// 경로, 접근 권한, 폴더 소속과 휴지통 정보는 매번 실제 보관함에서 확인한다.
use crate::scan::{Kind, Scanned};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize, Deserialize, PartialEq, Clone)]
struct Entry {
    stamp: String,
    width: u32,
    height: u32,
    taken_at: Option<String>,
    still: bool,
}

#[cfg(unix)]
pub fn stamp(meta: &fs::Metadata) -> String {
    use std::os::unix::fs::MetadataExt;
    format!("{}-{}-{}-{}-{}-{}-{}", meta.dev(), meta.ino(), meta.len(),
        meta.mtime(), meta.mtime_nsec(), meta.ctime(), meta.ctime_nsec())
}

#[cfg(not(unix))]
pub fn stamp(meta: &fs::Metadata) -> String {
    format!("{}-{:?}-{:?}", meta.len(), meta.created().ok(), meta.modified().ok())
}

pub struct Catalog {
    file: PathBuf,
    previous: HashMap<String, Entry>,
    current: HashMap<String, Entry>,
}

impl Catalog {
    pub fn open(dir: &Path) -> Self {
        let file = dir.join("image-info-v1.json");
        let previous = fs::read(&file).ok().and_then(|bytes| serde_json::from_slice(&bytes).ok()).unwrap_or_default();
        Self { file, previous, current: HashMap::new() }
    }

    pub fn read(&self, path: &Path, kind: Kind, meta: &fs::Metadata, folder: &str) -> Option<Scanned> {
        let mut item = crate::scan::file_info(path, kind, meta, folder);
        if kind == Kind::Video {
            fs::File::open(path).ok()?;
            return Some(item);
        }
        let stamp = item.stamp.clone();
        let entry = match self.previous.get(&item.path) {
            Some(old) if old.stamp == stamp && old.width > 0 && old.height > 0 => {
                fs::File::open(path).ok()?;
                old.clone()
            }
            _ => {
                let (width, height, taken_at) = crate::scan::image_info(path)?;
                Entry { stamp, width, height, taken_at, still: crate::scan::supports_still_preview(path, kind) }
            }
        };
        item.width = entry.width;
        item.height = entry.height;
        item.taken_at = entry.taken_at;
        item.still_preview = Some(entry.still);
        Some(item)
    }

    pub fn remember(&mut self, item: &Scanned) {
        if item.kind == Kind::Video { return; }
        self.current.insert(item.path.clone(), Entry {
            stamp: item.stamp.clone(),
            width: item.width,
            height: item.height,
            taken_at: item.taken_at.clone(),
            still: item.still_preview.unwrap_or(false),
        });
    }

    pub fn finish(self) {
        if self.current == self.previous { return; }
        // 다시 만들 수 있는 정보다. 쓰지 못해도 보관함은 그대로 연다.
        let Ok(bytes) = serde_json::to_vec(&self.current) else { return };
        let temp = self.file.with_extension(format!("{}.tmp", std::process::id()));
        if fs::write(&temp, bytes).is_ok() {
            let _ = fs::rename(temp, self.file);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rebuilds_bad_catalog_and_forgets_replaced_or_missing_photos() {
        let root = std::env::temp_dir().join(format!("stillfold-catalog-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        let photo = root.join("photo.png");
        let library = root.join("library.json");
        fs::write(&library, b"preserve").unwrap();
        fs::write(root.join("image-info-v1.json"), b"{").unwrap();
        let scan = || {
            let mut catalog = Catalog::open(&root);
            let result = crate::scan::scan_folder(&root, "folder", &mut catalog);
            catalog.finish();
            result
        };
        fs::copy("icons/icon.png", &photo).unwrap();
        let first = scan().items.remove(0);
        assert_eq!(Catalog::open(&root).previous.len(), 1);
        assert_eq!(scan().items[0].stamp, first.stamp);
        fs::copy("tests/fixtures/two-frame.png", &photo).unwrap();
        let replaced = scan().items.remove(0);
        assert_ne!(replaced.width, first.width);
        assert_eq!(replaced.still_preview, Some(false));
        fs::write(&photo, b"broken").unwrap();
        assert_eq!(scan().unreadable, 1);
        fs::remove_file(photo).unwrap();
        assert!(scan().items.is_empty());
        assert!(Catalog::open(&root).previous.is_empty());
        assert_eq!(fs::read(library).unwrap(), b"preserve");
        fs::remove_dir_all(root).unwrap();
    }
}
