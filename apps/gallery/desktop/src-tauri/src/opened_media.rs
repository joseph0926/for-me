// Finder가 화면 준비 전에 보낸 파일도 첫 조회에서 전달한다.
use crate::scan::{self, Kind, Scanned};
use serde::Serialize;
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
pub struct OpenedMedia(Mutex<Vec<PathBuf>>);

pub fn enqueue(app: &AppHandle, paths: impl Iterator<Item = PathBuf>) {
    app.state::<OpenedMedia>().0.lock().unwrap().extend(paths);
    let _ = app.emit("finder-open", ());
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[derive(Serialize)]
pub struct OpenResult {
    items: Vec<Scanned>,
    unreadable: usize,
    index: usize,
}

#[tauri::command(async)]
pub fn take_opened_media(app: AppHandle, opened: State<'_, OpenedMedia>, first: tauri::ipc::Channel<Scanned>) -> OpenResult {
    let paths = std::mem::take(&mut *opened.0.lock().unwrap());
    let scope = app.asset_protocol_scope();
    collect_files(paths, |path| scope.allow_file(path).is_ok(), |item| { let _ = first.send(item); })
}

fn collect_files(paths: Vec<PathBuf>, allow: impl Fn(&Path) -> bool, first: impl FnOnce(Scanned)) -> OpenResult {
    let single = paths.len() == 1;
    let mut items = Vec::new();
    let mut unreadable = 0;
    let mut seen = std::collections::HashSet::new();
    for path in paths {
        if !seen.insert(path.clone()) {
            continue;
        }
        match read_media(&path, &allow) {
            Some(item) => items.push(item),
            None => unreadable += 1,
        }
    }
    let mut index = 0;
    // Finder에서 동영상을 열 때는 선택하지 않은 주변 파일에 접근하지 않는다.
    if single
        && let Some(selected) = items.first()
        && selected.kind != Kind::Video
    {
        // 같은 폴더의 나머지 파일을 읽는 동안 선택한 사진은 이미 볼 수 있게 한다.
        first(selected.clone());
        let selected = PathBuf::from(&selected.path);
        if let Some(entries) = selected.parent().and_then(|dir| dir.read_dir().ok()) {
            for entry in entries.flatten() {
                let path = entry.path();
                if entry.file_name().to_string_lossy().starts_with('.')
                    || !entry.file_type().is_ok_and(|ty| ty.is_file())
                    || path == selected
                {
                    continue;
                }
                if !matches!(scan::kind_of(&path), Some(Kind::Image | Kind::Gif)) {
                    continue;
                }
                if let Some(item) = read_media(&path, &allow) {
                    items.push(item);
                }
            }
            items.sort_by_cached_key(|item| item.name.to_lowercase());
            index = items
                .iter()
                .position(|item| std::path::Path::new(&item.path) == selected)
                .unwrap_or(0);
        }
    }
    OpenResult {
        items,
        unreadable,
        index,
    }
}

fn read_media(path: &Path, allow: &impl Fn(&Path) -> bool) -> Option<Scanned> {
    let kind = scan::kind_of(path)?;
    let meta = path.metadata().ok()?;
    if !meta.is_file() {
        return None;
    }
    // 사진과 달리 동영상은 목록을 만들 때 내용을 읽지 않아 여기서 읽기 권한을 확인한다.
    if kind == Kind::Video {
        std::fs::File::open(path).ok()?;
    }
    let item = scan::read_item(path, kind, &meta, "")?;
    allow(path).then_some(item)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finder_handles_videos_without_expanding_their_folder() {
        let dir = std::env::temp_dir().join(format!("stillfold-open-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let videos =
            ["sample.MP4", "sample.mov", "sample.m4v", "sample.webm"].map(|name| dir.join(name));
        for video in &videos {
            std::fs::write(video, b"test").unwrap();
        }
        let image = dir.join("a.png");
        let other = dir.join("b.png");
        for path in [&image, &other] {
            std::fs::copy(
                Path::new(env!("CARGO_MANIFEST_DIR")).join("icons/icon.png"),
                path,
            )
            .unwrap();
        }
        let singles = videos.each_ref().map(|file| {
            collect_files(vec![file.clone()], |p| {
                assert_eq!(p, file);
                true
            }, |_| panic!("동영상은 한 번에 반환해야 합니다"))
        });
        let mut first = None;
        let photos = collect_files(vec![other.clone()], |_| true, |item| first = Some(item.name));
        assert_eq!(first.as_deref(), Some("b.png"));
        let mixed = collect_files(
            vec![
                videos[1].clone(),
                image,
                videos[1].clone(),
                videos[2].clone(),
                dir.join("missing.mp4"),
                dir.join("bad.txt"),
            ],
            |p| p != videos[2],
            |_| panic!("여러 파일은 한 번에 반환해야 합니다"),
        );
        std::fs::remove_dir_all(dir).unwrap();

        for single in singles {
            assert_eq!(
                (single.items.len(), single.unreadable, single.index),
                (1, 0, 0)
            );
            assert_eq!(single.items[0].kind, Kind::Video);
        }
        assert_eq!((photos.items.len(), photos.index), (2, 1));
        assert_eq!(photos.items[photos.index].name, "b.png");
        assert_eq!(mixed.unreadable, 3);
        assert_eq!(
            mixed
                .items
                .iter()
                .map(|i| i.name.as_str())
                .collect::<Vec<_>>(),
            ["sample.mov", "a.png"]
        );
    }
}
