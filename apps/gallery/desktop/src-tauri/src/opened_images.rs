// Finder가 화면 준비 전에 보낸 파일도 첫 조회에서 전달한다.
use crate::scan::{self, Kind, Scanned};
use serde::Serialize;
use std::{path::PathBuf, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
pub struct OpenedImages(Mutex<Vec<PathBuf>>);

pub fn enqueue(app: &AppHandle, paths: impl Iterator<Item = PathBuf>) {
    app.state::<OpenedImages>().0.lock().unwrap().extend(paths);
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
pub fn take_opened_images(app: AppHandle, opened: State<'_, OpenedImages>) -> OpenResult {
    let paths = std::mem::take(&mut *opened.0.lock().unwrap());
    let single = paths.len() == 1;
    let mut items = Vec::new();
    let mut unreadable = 0;
    let mut seen = std::collections::HashSet::new();
    for path in paths {
        if !seen.insert(path.clone()) { continue; }
        match read_image(&app, &path) {
            Some(item) => items.push(item),
            None => unreadable += 1,
        }
    }
    let mut index = 0;
    if single && let Some(selected) = items.first() {
        let selected = PathBuf::from(&selected.path);
        if let Some(entries) = selected.parent().and_then(|dir| dir.read_dir().ok()) {
            for entry in entries.flatten() {
                let path = entry.path();
                if entry.file_name().to_string_lossy().starts_with('.') || !entry.file_type().is_ok_and(|ty| ty.is_file()) || path == selected { continue; }
                if let Some(item) = read_image(&app, &path) { items.push(item); }
            }
            items.sort_by_cached_key(|item| item.name.to_lowercase());
            index = items.iter().position(|item| std::path::Path::new(&item.path) == selected).unwrap_or(0);
        }
    }
    OpenResult { items, unreadable, index }
}

fn read_image(app: &AppHandle, path: &std::path::Path) -> Option<Scanned> {
    let kind = scan::kind_of(path)?;
    if !matches!(kind, Kind::Image | Kind::Gif) { return None; }
    let meta = path.metadata().ok()?;
    if !meta.is_file() { return None; }
    let item = scan::read_item(path, kind, &meta, "")?;
    app.asset_protocol_scope().allow_file(path).ok()?;
    Some(item)
}
