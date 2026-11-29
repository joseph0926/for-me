#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;
mod scan;
mod store;

use scan::Scanned;
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use store::{Meta, SavedFolder, Store, Stored, TrashEntry};
use tauri::{Manager, State};

/// 앱 상태. 저장 파일을 읽지 못했으면 `writable`을 끄고 덮어쓰지 않는다.
struct AppState {
    store: Store,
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
        folders.push(FolderView { id: folder.id.clone(), name, missing });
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
        views.push(ItemView { item: entry.item.clone(), meta, trashed_path: Some(entry.trashed_path.clone()) });
    }

    *state.roots.lock().unwrap() = roots;
    let mut notice = notice;
    if refreshed {
        if let Err(e) = state.save(&stored) {
            notice.get_or_insert(e);
        }
    }
    Library { folders, items: views, unreadable, notice }
}

#[tauri::command]
fn load_library(app: tauri::AppHandle, state: State<AppState>) -> Library {
    let notice = if *state.writable.lock().unwrap() { None } else { Some("저장한 보관함 정보를 읽지 못했습니다".into()) };
    build_library(&app, &state, notice)
}

#[tauri::command]
fn add_folder(app: tauri::AppHandle, state: State<AppState>, path: String) -> Result<Library, String> {
    let path = PathBuf::from(path);
    if !path.is_dir() {
        return Err("폴더가 아닙니다".into());
    }
    {
        let mut stored = state.stored.lock().unwrap();
        let canonical = path.canonicalize().unwrap_or(path.clone());
        let duplicate = state.roots.lock().unwrap().values().any(|root| root.canonicalize().ok().as_ref() == Some(&canonical));
        if duplicate {
            return Err("이미 있는 폴더입니다".into());
        }
        let bookmark = files::bookmark(&path)?;
        let id = format!("f{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0));
        stored.folders.push(SavedFolder { id, bookmark, last_path: path.to_string_lossy().into_owned() });
        state.save(&stored)?;
    }
    Ok(build_library(&app, &state, None))
}

/// 목록에서만 뺀다. 폴더와 파일은 그대로다.
#[tauri::command]
fn remove_folder(app: tauri::AppHandle, state: State<AppState>, id: String) -> Result<Library, String> {
    {
        let mut stored = state.stored.lock().unwrap();
        stored.folders.retain(|folder| folder.id != id);
        state.save(&stored)?;
    }
    Ok(build_library(&app, &state, None))
}

/// 화면이 가진 정보(즐겨찾기, 태그, 별점, 메모, 색)를 원본 경로마다 저장한다. 기본값인 항목은 넣지 않는다.
#[tauri::command]
fn save_meta(state: State<AppState>, meta: HashMap<String, Meta>) -> Result<(), String> {
    let mut stored = state.stored.lock().unwrap();
    stored.meta = meta.into_iter().filter(|(_, value)| *value != Meta::default()).collect();
    state.save(&stored)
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

#[tauri::command]
fn move_items(state: State<AppState>, paths: Vec<String>, folder_id: String) -> Result<Vec<OpResult>, String> {
    let root = state.roots.lock().unwrap().get(&folder_id).cloned().ok_or("옮길 폴더를 찾을 수 없습니다")?;
    let mut stored = state.stored.lock().unwrap();
    let mut results = Vec::new();
    for path in paths {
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
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            let store = Store::new(&dir);
            let (stored, writable) = match store.load() {
                Ok(stored) => (stored, true),
                Err(_) => (Stored::default(), false),
            };
            app.manage(AppState {
                store,
                stored: Mutex::new(stored),
                writable: Mutex::new(writable),
                roots: Mutex::new(HashMap::new()),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_library,
            add_folder,
            remove_folder,
            save_meta,
            trash_items,
            restore_items,
            delete_forever,
            rename_item,
            move_items
        ])
        .run(tauri::generate_context!())
        .expect("Stillfold를 시작하지 못했습니다");
}
