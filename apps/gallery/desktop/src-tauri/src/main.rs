#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;
mod opened_images;
mod scan;
mod store;
mod watch;
#[cfg(target_os = "macos")]
mod window_state;

use scan::Scanned;
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use store::{Meta, SavedFolder, Store, Stored, TrashEntry};
use tauri::{Manager, State};

/// 앱 상태. 저장 파일을 읽지 못했으면 `writable`을 끄고 덮어쓰지 않는다.
struct AppState {
    revision: std::sync::atomic::AtomicU64,
    store: Store,
    watch: Mutex<watch::FolderWatch>,
    stored: Mutex<Stored>,
    writable: Mutex<bool>,
    /// 이번에 찾은 폴더 경로(옮기기의 목적지)
    roots: Mutex<HashMap<String, PathBuf>>,
}

impl AppState {
    fn save(&self, stored: &Stored) -> Result<(), String> {
        if !*self.writable.lock().unwrap() {
            return Err("저장한 보관함 정보를 읽지 못해 바꾼 내용을 저장하지 않습니다".into());
        }
        self.store.save(stored)
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FolderView {
    id: String,
    name: String,
    path: String,
    hidden: bool,
    /// 찾지 못한 폴더의 이유. 있으면 다시 고르기를 안내한다.
    missing: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ItemView {
    #[serde(flatten)]
    item: Scanned,
    meta: Meta,
    /// 앱 안 휴지통에 있으면 휴지통 안 위치
    trashed_path: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Library {
    revision: u64,
    folders: Vec<FolderView>,
    items: Vec<ItemView>,
    unreadable: usize,
    /// 저장 파일을 읽지 못했을 때의 안내
    notice: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OpResult {
    path: String,
    new_path: Option<String>,
    error: Option<String>,
}

fn folder_name(path: &Path) -> String {
    path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| path.display().to_string())
}

/// 폴더를 다시 찾고 읽는다. 오래된 북마크는 새로 저장한다.
fn build_library(app: &tauri::AppHandle, state: &AppState, notice: Option<String>) -> Library {
    let mut stored = state.stored.lock().unwrap();
    let mut folders = Vec::new();
    let mut notice = notice;
    let mut items = Vec::new();
    let mut unreadable = 0;
    let mut roots = HashMap::new();
    let mut refreshed = false;
    let mut used_names: HashMap<String, usize> = HashMap::new();
    let scope = app.asset_protocol_scope();

    for folder in stored.folders.iter_mut() {
        let base = folder_name(Path::new(&folder.last_path));
        let resolved = files::resolve(&folder.bookmark);
        let (name, missing) = match resolved {
            Ok((path, new_bookmark)) if path.is_dir() && !files::in_trash(&path) => {
                if let Some(bytes) = new_bookmark {
                    folder.bookmark = bytes;
                    refreshed = true;
                }
                if folder.last_path != path.to_string_lossy() {
                    folder.last_path = path.to_string_lossy().into_owned();
                    refreshed = true;
                }
                let _ = scope.allow_directory(&path, true);
                if let Err(error) = state.watch.lock().unwrap().add(&path) { notice.get_or_insert(error); }
                let result = scan::scan_folder(&path, &folder.id);
                unreadable += result.unreadable;
                items.extend(result.items);
                roots.insert(folder.id.clone(), path.clone());
                (folder_name(&path), None)
            }
            Ok((path, _)) if files::in_trash(&path) => (base, Some("폴더가 휴지통에 있습니다".to_string())),
            _ => (base, Some("폴더를 찾을 수 없습니다".to_string())),
        };
        // 이름이 같은 폴더는 뒤에 번호를 붙여 목록과 옮기기 메뉴에서 구분한다.
        let count = used_names.entry(name.clone()).or_insert(0);
        *count += 1;
        let name = if *count > 1 { format!("{name} ({count})") } else { name };
        folders.push(FolderView { id: folder.id.clone(), name, missing, path: folder.last_path.clone(), hidden: folder.hidden });
    }

    // 같은 파일을 두 폴더가 함께 담으면(상위와 하위 폴더를 모두 고른 경우) 한 번만 보인다.
    let mut seen = std::collections::HashSet::new();
    items.retain(|item| seen.insert(item.path.clone()));

    // 앱 안 휴지통: 휴지통에서 이미 지워진 항목은 목록에서 뺀다.
    let before = stored.trash.len();
    stored.trash.retain(|entry| Path::new(&entry.trashed_path).exists());
    refreshed |= stored.trash.len() != before;

    let mut views: Vec<ItemView> = items
        .into_iter()
        .map(|item| {
            let meta = stored.meta.get(&item.path).cloned().unwrap_or_default();
            ItemView { item, meta, trashed_path: None }
        })
        .collect();
    for entry in &stored.trash {
        let _ = scope.allow_file(&entry.trashed_path);
        let meta = stored.meta.get(&entry.original_path).cloned().unwrap_or_default();
        let mut item = entry.item.clone();
        item.still_preview.get_or_insert_with(|| scan::supports_still_preview(Path::new(&entry.trashed_path), item.kind));
        views.push(ItemView { item, meta, trashed_path: Some(entry.trashed_path.clone()) });
    }

    state.watch.lock().unwrap().retain(&roots);
    *state.roots.lock().unwrap() = roots;
    if refreshed {
        if let Err(e) = state.save(&stored) {
            notice.get_or_insert(e);
        }
    }
    Library { revision: state.revision.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1, folders, items: views, unreadable, notice }
}

#[tauri::command(async)]
fn load_library(app: tauri::AppHandle, state: State<AppState>) -> Library {
    let notice = if *state.writable.lock().unwrap() { None } else { Some("저장한 보관함 정보를 읽지 못했습니다".into()) };
    build_library(&app, &state, notice)
}

// 각 경로를 따로 확인하고, 추가한 폴더들은 한 번에 저장한다.
#[tauri::command(async)]
fn add_folders(app: tauri::AppHandle, state: State<AppState>, paths: Vec<PathBuf>) -> Result<Library, String> {
    let mut rejected = Vec::new();
    {
        let mut stored = state.stored.lock().unwrap();
        let mut next = stored.clone();
        for input in paths {
            let result = (|| -> Result<(), String> {
                let path = input.canonicalize().map_err(|_| "위치나 읽기 권한을 확인하세요")?;
                let root = if path.is_file() { path.parent().ok_or("상위 폴더가 없습니다")? } else { path.as_path() };
                if !root.is_dir() || files::in_trash(root) { return Err("보관함에 추가할 수 없는 폴더입니다".into()); }
                if next.folders.iter().any(|f| root.starts_with(&f.last_path)) { return Err("이미 보관함에 있습니다".into()); }
                std::fs::read_dir(root).map_err(|_| "폴더 읽기 권한을 확인하세요")?;
                let bookmark = files::bookmark(root)?;
                let id = format!("f{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos());
                next.folders.push(SavedFolder { id, bookmark, last_path: root.to_string_lossy().into_owned(), hidden: false });
                Ok(())
            })();
            if let Err(error) = result { rejected.push(format!("{}: {error}", folder_name(&input))); }
        }
        if next.folders.len() == stored.folders.len() { return Err(rejected.join("\n")); }
        state.save(&next)?;
        *stored = next;
    }
    let notice = (!rejected.is_empty()).then(|| rejected.join("\n"));
    Ok(build_library(&app, &state, notice))
}

#[tauri::command(async)]
fn remove_folder(app: tauri::AppHandle, state: State<AppState>, id: String) -> Result<Library, String> {
    {
        let mut stored = state.stored.lock().unwrap();
        let mut next = stored.clone();
        next.folders.retain(|folder| folder.id != id);
        state.save(&next)?;
        *stored = next;
    }
    Ok(build_library(&app, &state, None))
}

#[tauri::command(async)]
fn set_folder_hidden(app: tauri::AppHandle, state: State<AppState>, id: String, hidden: bool) -> Result<Library, String> {
    let mut stored = state.stored.lock().unwrap();
    let mut next = stored.clone();
    next.folders.iter_mut().find(|folder| folder.id == id).ok_or("등록한 폴더를 찾을 수 없습니다")?.hidden = hidden;
    state.save(&next)?;
    *stored = next;
    drop(stored);
    Ok(build_library(&app, &state, None))
}

#[tauri::command]
fn save_meta(state: State<AppState>, meta: HashMap<String, Meta>) -> Result<(), String> {
    let mut stored = state.stored.lock().unwrap();
    let mut next = stored.clone();
    for (path, value) in meta {
        if value == Meta::default() { next.meta.remove(&path); } else { next.meta.insert(path, value); }
    }
    if next.meta != stored.meta {
        state.save(&next)?;
        *stored = next;
    }
    Ok(())
}

#[tauri::command(async)]
fn show_file(app: tauri::AppHandle, path: PathBuf, edit: bool) -> Result<(), String> {
    let path = path.canonicalize().map_err(|_| "파일의 위치와 읽기 권한을 확인하세요")?;
    if !path.is_file() || !app.asset_protocol_scope().is_allowed(&path) { return Err("열 수 있는 파일이 아닙니다".into()); }
    let mut command = std::process::Command::new("/usr/bin/open");
    if edit {
        let ext = path.extension().unwrap_or_default().to_string_lossy().to_ascii_lowercase();
        if !matches!(ext.as_str(), "jpg" | "jpeg" | "gif" | "webp" | "png") { return Err("Screen Note가 지원하는 이미지 형식이 아닙니다".into()); }
        let file_url = tauri::Url::from_file_path(&path).map_err(|_| "사진 경로를 열 수 없습니다")?;
        command.args(["-b", "dev.forme.screennote", "-u"]).arg(format!("screen-note-edit:{file_url}"));
    } else {
        command.arg("-R").arg(path);
    }
    let result = command.output().map_err(|e| e.to_string())?;
    if result.status.success() { Ok(()) } else if edit { Err("Screen Note 설치 상태와 파일 읽기 권한을 확인하세요".into()) } else { Err("Finder에서 파일을 찾지 못했습니다".into()) }
}

/// 항목마다 따로 처리해 하나가 실패해도 나머지는 휴지통으로 간다.
#[tauri::command]
fn trash_items(app: tauri::AppHandle, state: State<AppState>, items: Vec<Scanned>) -> Result<Vec<OpResult>, String> {
    let mut stored = state.stored.lock().unwrap();
    let mut results = Vec::new();
    for item in items {
        match files::trash(Path::new(&item.path)) {
            Ok(trashed) => {
                let trashed = trashed.to_string_lossy().into_owned();
                let _ = app.asset_protocol_scope().allow_file(&trashed);
                results.push(OpResult { path: item.path.clone(), new_path: Some(trashed.clone()), error: None });
                stored.trash.push(TrashEntry { original_path: item.path.clone(), trashed_path: trashed, item });
            }
            Err(error) => results.push(OpResult { path: item.path, new_path: None, error: Some(error) }),
        }
    }
    state.save(&stored)?;
    Ok(results)
}

#[tauri::command]
fn restore_items(state: State<AppState>, paths: Vec<String>) -> Result<Vec<OpResult>, String> {
    let mut stored = state.stored.lock().unwrap();
    let mut results = Vec::new();
    for path in paths {
        let Some(index) = stored.trash.iter().position(|entry| entry.original_path == path) else {
            results.push(OpResult { path, new_path: None, error: Some("휴지통 목록에 없습니다".into()) });
            continue;
        };
        let entry = &stored.trash[index];
        match files::restore(Path::new(&entry.trashed_path), Path::new(&entry.original_path)) {
            Ok(()) => {
                stored.trash.remove(index);
                results.push(OpResult { new_path: Some(path.clone()), path, error: None });
            }
            Err(error) => results.push(OpResult { path, new_path: None, error: Some(error) }),
        }
    }
    state.save(&stored)?;
    Ok(results)
}

#[tauri::command]
fn delete_forever(state: State<AppState>, paths: Vec<String>) -> Result<Vec<OpResult>, String> {
    let mut stored = state.stored.lock().unwrap();
    let mut results = Vec::new();
    for path in paths {
        let Some(index) = stored.trash.iter().position(|entry| entry.original_path == path) else {
            results.push(OpResult { path, new_path: None, error: Some("휴지통 목록에 없습니다".into()) });
            continue;
        };
        match files::delete_from_trash(Path::new(&stored.trash[index].trashed_path)) {
            Ok(()) => {
                stored.trash.remove(index);
                stored.meta.remove(&path);
                results.push(OpResult { path, new_path: None, error: None });
            }
            Err(error) => results.push(OpResult { path, new_path: None, error: Some(error) }),
        }
    }
    state.save(&stored)?;
    Ok(results)
}

#[tauri::command]
fn rename_item(state: State<AppState>, path: String, name: String) -> Result<String, String> {
    let renamed = files::rename(Path::new(&path), &name)?.to_string_lossy().into_owned();
    let mut stored = state.stored.lock().unwrap();
    if let Some(meta) = stored.meta.remove(&path) {
        stored.meta.insert(renamed.clone(), meta);
    }
    state.save(&stored)?;
    Ok(renamed)
}

#[tauri::command(async)]
fn move_items(app: tauri::AppHandle, state: State<AppState>, paths: Vec<String>, destination: Option<PathBuf>) -> Result<Vec<OpResult>, String> {
    use tauri_plugin_dialog::DialogExt;
    if !*state.writable.lock().unwrap() { return Err("저장된 보관함을 읽을 수 없어 파일을 옮기지 않습니다".into()); }
    let roots: Vec<_> = state.roots.lock().unwrap().values().cloned().collect();
    let root = match destination {
        Some(path) => {
            let path = path.canonicalize().map_err(|_| "옮길 폴더를 찾을 수 없습니다")?;
            if !roots.iter().any(|root| path.starts_with(root)) { return Err("보관함에서 옮길 폴더를 선택하세요".into()); }
            path
        }
        None => {
            let Some(folder) = app.dialog().file().blocking_pick_folder() else { return Ok(Vec::new()); };
            folder.into_path().map_err(|e| e.to_string())?
        }
    };
    if !root.is_dir() || files::in_trash(&root) { return Err("옮길 수 없는 폴더입니다".into()); }
    let mut stored = state.stored.lock().unwrap();
    let mut results = Vec::new();
    for path in paths {
        let source = Path::new(&path);
        if !source.is_file() || !source.canonicalize().is_ok_and(|p| roots.iter().any(|root| p.starts_with(root))) {
            results.push(OpResult { path, new_path: None, error: Some("보관함 파일의 위치와 권한을 확인하세요".into()) });
            continue;
        }
        if source.parent() == Some(root.as_path()) { continue; }
        match files::move_into(Path::new(&path), &root) {
            Ok(moved) => {
                let moved = moved.to_string_lossy().into_owned();
                if let Some(meta) = stored.meta.remove(&path) {
                    stored.meta.insert(moved.clone(), meta);
                }
                results.push(OpResult { path, new_path: Some(moved), error: None });
            }
            Err(error) => results.push(OpResult { path, new_path: None, error: Some(error) }),
        }
    }
    state.save(&stored)?;
    Ok(results)
}

fn main() {
    tauri::Builder::default()
        .manage(opened_images::OpenedImages::default())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            #[cfg(target_os = "macos")]
            window_state::restore(app)?;
            let dir = app.path().app_data_dir()?;
            let store = Store::new(&dir);
            let (stored, writable) = match store.load() {
                Ok(stored) => (stored, true),
                Err(_) => (Stored::default(), false),
            };
            app.manage(AppState {
                watch: Mutex::new(watch::FolderWatch::new(app.handle().clone())),
                revision: 0.into(),
                store,
                stored: Mutex::new(stored),
                writable: Mutex::new(writable),
                roots: Mutex::new(HashMap::new()),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            opened_images::take_opened_images,
            load_library,
            add_folders,
            set_folder_hidden,
            show_file,
            remove_folder,
            save_meta,
            trash_items,
            restore_items,
            delete_forever,
            rename_item,
            move_items
        ])
        .build(tauri::generate_context!())
        .expect("Stillfold를 시작하지 못했습니다")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                opened_images::enqueue(_app, urls.iter().filter_map(|url| url.to_file_path().ok()));
            }
        });
}
