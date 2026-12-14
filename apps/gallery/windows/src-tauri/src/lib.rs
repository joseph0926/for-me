mod media;
mod shell;
mod store;
mod thumbs;
mod window_state;

use std::collections::HashMap;
use std::ffi::OsString;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::sync::{Arc, Mutex, RwLock};
use std::time::Duration;

use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use media::{FileInfo, Kind, Scanner};
use store::{FileStamp, Meta, MetaOp, Store};
use thumbs::{Job, Thumbs};
use window_state::WindowMemory;

struct AppState {
    store: Mutex<Store>,
    scanner: Mutex<Scanner>,
    // 마지막 스캔의 항목. 썸네일 요청과 삭제가 id로 경로를 찾는다.
    index: RwLock<HashMap<String, FileInfo>>,
    thumbs: Arc<Thumbs>,
    watcher: Mutex<Option<RecommendedWatcher>>,
    changes: mpsc::Sender<()>,
    // 시작할 때 생긴 경고. 첫 불러오기에서 화면에 한 번 전한다.
    startup_warning: Mutex<Option<String>>,
    // 보관함 밖에서 연 파일과 같은 폴더의 항목. 썸네일, 탐색기에서 보기, 편집이 id로 경로를 찾는다.
    external: RwLock<HashMap<String, FileInfo>>,
    // Windows가 "열기"로 넘긴 파일. 화면이 준비되면 한 번 가져간다.
    opened: Mutex<Option<PathBuf>>,
}

impl AppState {
    fn find(&self, id: &str) -> Option<FileInfo> {
        let library = self.index.read().unwrap().get(id).cloned();
        library.or_else(|| self.external.read().unwrap().get(id).cloned())
    }
}

// 실행 인자에서 연 파일을 찾는다. 첫 인자는 실행 파일이고, "-"로 시작하는 것은 옵션이라 건너뛴다.
fn path_argument(args: impl IntoIterator<Item = OsString>, cwd: &Path) -> Option<PathBuf> {
    args.into_iter().skip(1).find(|arg| !arg.to_string_lossy().starts_with('-')).map(|arg| cwd.join(arg))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ItemDto {
    id: String,
    kind: Kind,
    path: String,
    version: String,
    file_name: String,
    title: Option<String>,
    root: String,
    dir: String,
    width: u32,
    height: u32,
    bytes: u64,
    modified_ms: i64,
    created_ms: i64,
    exif_taken: Option<String>,
    duration: Option<f64>,
    palette: Option<Vec<String>>,
    note: String,
    tags: Vec<String>,
    rating: u8,
    favorite: bool,
    color_tag: Option<String>,
    trashed: bool,
    trash_order: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LibraryDto {
    roots: Vec<String>,
    hidden_roots: Vec<String>,
    items: Vec<ItemDto>,
    warnings: Vec<String>,
}

fn build_library(state: &AppState) -> LibraryDto {
    let (roots, hidden_roots) = {
        let store = state.store.lock().unwrap();
        (store.roots().to_vec(), store.hidden_roots().to_vec())
    };
    let scan = state.scanner.lock().unwrap().scan(&roots);
    let mut warnings = scan.warnings;
    if let Some(warning) = state.startup_warning.lock().unwrap().take() {
        warnings.insert(0, warning);
    }

    let store = state.store.lock().unwrap();
    let mut index = HashMap::with_capacity(scan.files.len());
    let mut items = Vec::with_capacity(scan.files.len());
    let mut missing = Vec::new();
    for info in scan.files {
        let id = media::id_of(&info.path);
        let key = media::thumb_key(&info);
        let palette = state.thumbs.palette(&key);
        if palette.is_none() {
            missing.push(Job { id: id.clone(), key, path: info.path.clone(), kind: info.kind });
        }
        let meta = store.meta(&id).map(|meta| meta.for_file(&info.path)).unwrap_or_default();
        items.push(to_dto(&id, &info, meta, palette));
        index.insert(id, info);
    }
    drop(store);
    *state.index.write().unwrap() = index;
    state.thumbs.fill_background(missing);
    LibraryDto { roots, hidden_roots, items, warnings }
}

fn to_dto(id: &str, info: &FileInfo, meta: Meta, palette: Option<Vec<String>>) -> ItemDto {
    ItemDto {
        id: id.to_string(),
        kind: info.kind,
        path: info.path.to_string_lossy().to_string(),
        version: media::version_of(info),
        file_name: media::file_name(&info.path),
        title: meta.title,
        root: info.root.clone(),
        dir: media::relative_dir(info),
        width: info.width,
        height: info.height,
        bytes: info.bytes,
        modified_ms: info.modified_ms,
        created_ms: info.created_ms,
        exif_taken: info.exif_taken.clone(),
        duration: info.duration,
        palette,
        note: meta.note,
        tags: meta.tags,
        rating: meta.rating,
        favorite: meta.favorite,
        color_tag: meta.color_tag,
        trashed: meta.trashed,
        trash_order: meta.trash_order,
    }
}

#[tauri::command]
async fn load_library(app: AppHandle) -> Result<LibraryDto, String> {
    tauri::async_runtime::spawn_blocking(move || build_library(&app.state::<AppState>()))
        .await
        .map_err(|e| e.to_string())
}

#[derive(Serialize)]
struct AddRootsResult {
    added: Vec<String>,
    skipped: Vec<String>,
}

// 이미 있는 폴더 안의 폴더는 더하지 않고, 새 폴더가 기존 폴더를 품으면 기존 것을 뺀다.
#[tauri::command]
fn add_roots(app: AppHandle, state: State<AppState>, paths: Vec<String>) -> Result<AddRootsResult, String> {
    let mut store = state.store.lock().unwrap();
    let mut roots = store.roots().to_vec();
    let mut added = Vec::new();
    let mut skipped = Vec::new();
    for raw in paths {
        let Some(root) = media::normalize_root(&raw) else {
            skipped.push(format!("{raw}: 폴더를 찾을 수 없습니다"));
            continue;
        };
        let root = root.to_string_lossy().to_string();
        if let Some(parent) = roots.iter().find(|existing| media::is_inside(&root, existing)) {
            skipped.push(format!("{root}: 이미 {parent}에 들어 있습니다"));
            continue;
        }
        roots.retain(|existing| !media::is_inside(existing, &root));
        app.asset_protocol_scope().allow_directory(&root, true).map_err(|e| e.to_string())?;
        roots.push(root.clone());
        added.push(root);
    }
    if !added.is_empty() {
        store.save_roots(roots.clone())?;
        drop(store);
        watch_roots(&state, &roots);
    }
    Ok(AddRootsResult { added, skipped })
}

// 보관함에서만 뺀다. 폴더와 파일은 그대로 둔다.
#[tauri::command]
fn remove_root(state: State<AppState>, path: String) -> Result<(), String> {
    let mut store = state.store.lock().unwrap();
    let roots: Vec<String> = store.roots().iter().filter(|root| **root != path).cloned().collect();
    store.save_roots(roots.clone())?;
    drop(store);
    watch_roots(&state, &roots);
    Ok(())
}

// 숨김은 보는 곳만 바꾸므로 다시 훑지 않는다. 화면이 숨김 목록을 바로 반영한다.
#[tauri::command]
fn set_root_hidden(state: State<AppState>, path: String, hidden: bool) -> Result<(), String> {
    state.store.lock().unwrap().set_root_hidden_and_save(&path, hidden)
}

#[tauri::command]
fn apply_meta(state: State<AppState>, op: MetaOp) -> Result<(), String> {
    state.store.lock().unwrap().save_edit(op, |id| {
        let info = state.index.read().unwrap().get(id).cloned().ok_or("보관함에 없는 파일입니다")?;
        let stamp = FileStamp::read(&info.path)?;
        if !stamp.matches_scan(info.bytes, info.created_ms, info.modified_ms) {
            return Err("목록을 읽은 뒤 파일이 바뀌었습니다".into());
        }
        Ok(stamp)
    })
}

#[derive(Serialize)]
struct DeleteResult {
    deleted: Vec<String>,
    failed: Vec<String>,
}

// 원본을 Windows 휴지통으로 옮긴다. 파일마다 따로 처리해 하나가 실패해도 나머지는 옮긴다.
#[tauri::command]
fn delete_files(state: State<AppState>, ids: Vec<String>) -> Result<DeleteResult, String> {
    let mut store = state.store.lock().unwrap();
    store.ensure_writable()?;
    let mut deleted = Vec::new();
    let mut failed = Vec::new();
    let paths: Vec<(String, Option<PathBuf>)> = {
        let index = state.index.read().unwrap();
        ids.into_iter().map(|id| { let path = index.get(&id).map(|info| info.path.clone()); (id, path) }).collect()
    };
    for (id, path) in paths {
        let Some(path) = path else {
            failed.push(format!("{id}: 보관함에 없는 항목입니다"));
            continue;
        };
        if let Err(error) = store.meta(&id).ok_or_else(|| "휴지통 기록이 없습니다".to_string())
            .and_then(|meta| meta.verify_delete(&path)) {
            failed.push(format!("{}: {error}", media::file_name(&path)));
            continue;
        }
        match trash::delete(&path) {
            Ok(()) => {
                state.scanner.lock().unwrap().forget(&path);
                state.index.write().unwrap().remove(&id);
                deleted.push(id);
            }
            Err(error) => failed.push(format!("{}: {error}", media::file_name(&path))),
        }
    }
    for id in &deleted {
        store.remove_meta(id);
    }
    store.save()?;
    Ok(DeleteResult { deleted, failed })
}

#[derive(Serialize)]
struct MoveResult {
    moved: Vec<String>,
    failed: Vec<String>,
}

// 고른 파일을 다른 폴더로 옮긴다. 파일마다 따로 처리해 하나가 실패해도 나머지는 옮긴다.
#[tauri::command]
fn move_files(state: State<AppState>, ids: Vec<String>, dest: String) -> Result<MoveResult, String> {
    let dest_dir = PathBuf::from(&dest);
    if !dest_dir.is_dir() {
        return Err(format!("폴더를 찾을 수 없습니다: {dest}"));
    }
    let paths: Vec<(String, Option<PathBuf>)> = {
        let index = state.index.read().unwrap();
        ids.into_iter().map(|id| { let path = index.get(&id).map(|info| info.path.clone()); (id, path) }).collect()
    };
    let mut moved = Vec::new();
    let mut failed = Vec::new();
    let mut store = state.store.lock().unwrap();
    store.ensure_writable()?;
    for (id, path) in paths {
        let Some(path) = path else {
            failed.push(format!("{id}: 보관함에 없는 항목입니다"));
            continue;
        };
        if path.parent() == Some(dest_dir.as_path()) {
            continue;
        }
        match media::move_file(&path, &dest_dir) {
            Ok(target) => {
                state.scanner.lock().unwrap().forget(&path);
                state.index.write().unwrap().remove(&id);
                store.move_meta(&id, &media::id_of(&target));
                moved.push(id);
            }
            Err(error) => failed.push(format!("{}: {error}", media::file_name(&path))),
        }
    }
    store.save()?;
    Ok(MoveResult { moved, failed })
}

#[tauri::command]
fn take_opened_file(state: State<AppState>) -> Option<String> {
    state.opened.lock().unwrap().take().map(|path| path.to_string_lossy().to_string())
}

#[derive(Serialize)]
struct ExternalDto {
    items: Vec<ItemDto>,
    index: usize,
}

// 보관함 밖의 파일을 크게 보기로 연다. 같은 폴더의 항목을 앞뒤로 넘길 수 있게 함께 돌려주고, 보관함에는 더하지 않는다.
#[tauri::command(async)]
fn open_external(app: AppHandle, state: State<AppState>, path: String, first: tauri::ipc::Channel<ItemDto>) -> Result<ExternalDto, String> {
    let file = PathBuf::from(&path);
    let kind = media::kind_of(&file).ok_or_else(|| format!("열 수 없는 형식입니다: {}", media::file_name(&file)))?;
    let dir = file.parent().ok_or("폴더를 찾을 수 없습니다")?;
    let target = media::id_of(&file);
    let info = file.metadata().ok().filter(|m| m.is_file())
        .and_then(|meta| media::read_info(&file, &dir.to_string_lossy(), kind, &meta))
        .ok_or_else(|| format!("파일을 읽지 못했습니다: {path}"))?;
    app.asset_protocol_scope().allow_directory(dir, false).map_err(|e| e.to_string())?;
    let meta = state.store.lock().unwrap().meta(&target).map(|m| m.for_file(&file)).unwrap_or_default();
    let dto = to_dto(&target, &info, meta, state.thumbs.palette(&media::thumb_key(&info)));
    state.external.write().unwrap().insert(target.clone(), info);
    let _ = first.send(dto);
    let infos = media::folder_items(dir);
    let index = infos.iter().position(|info| media::id_of(&info.path) == target).ok_or_else(|| format!("파일을 읽지 못했습니다: {path}"))?;

    let store = state.store.lock().unwrap();
    let mut external = HashMap::with_capacity(infos.len());
    let items = infos
        .into_iter()
        .map(|info| {
            let id = media::id_of(&info.path);
            let palette = state.thumbs.palette(&media::thumb_key(&info));
            let dto = to_dto(&id, &info, store.meta(&id).map(|meta| meta.for_file(&info.path)).unwrap_or_default(), palette);
            external.insert(id, info);
            dto
        })
        .collect();
    *state.external.write().unwrap() = external;
    Ok(ExternalDto { items, index })
}

// Screen Note가 열 수 있는 형식. 그 앱의 파일 연결(PNG, JPEG, WebP, GIF)과 같다.
const SCREEN_NOTE_FORMATS: [&str; 5] = ["png", "jpg", "jpeg", "webp", "gif"];

// 이미지를 Screen Note로 연다. Screen Note는 실행 인자의 경로를 편집 화면에 열고, 이미 켜져 있으면 그 창으로 넘긴다.
#[tauri::command]
fn edit_in_screen_note(state: State<AppState>, id: String) -> Result<(), String> {
    let path = state.find(&id).map(|info| info.path).ok_or("보관함에 없는 항목입니다")?;
    let ext = path.extension().map(|ext| ext.to_string_lossy().to_lowercase()).unwrap_or_default();
    if !SCREEN_NOTE_FORMATS.contains(&ext.as_str()) {
        return Err("Screen Note는 PNG, JPG, WebP, GIF만 엽니다".into());
    }
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).ok_or("사용자 앱 폴더를 찾을 수 없습니다")?;
    let exe = local.join("Screen Note").join("screen-note.exe");
    if !exe.is_file() {
        return Err("Screen Note가 설치되어 있지 않습니다".into());
    }
    std::process::Command::new(exe).arg("--edit").arg(&path).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn reveal(state: State<AppState>, id: String) -> Result<(), String> {
    let path = state.find(&id).map(|info| info.path).ok_or("보관함에 없는 항목입니다")?;
    // explorer는 /select, 뒤의 경로를 따옴표로 감싸야 공백이 든 경로를 고른다.
    std::process::Command::new("explorer")
        .raw_arg(format!("/select,\"{}\"", path.display()))
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

fn watch_roots(state: &AppState, roots: &[String]) {
    let sender = state.changes.clone();
    let watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
        let Ok(event) = event else { return };
        if matches!(event.kind, notify::EventKind::Access(_)) {
            return;
        }
        // 폴더 이름 변경처럼 확장자가 없는 경로도 받아 다시 훑는다.
        let relevant = event.paths.iter().any(|path| media::kind_of(path).is_some() || path.extension().is_none());
        if relevant {
            let _ = sender.send(());
        }
    });
    let mut slot = state.watcher.lock().unwrap();
    *slot = None;
    let Ok(mut watcher) = watcher else { return };
    for root in roots {
        let _ = watcher.watch(Path::new(root), RecursiveMode::Recursive);
    }
    *slot = Some(watcher);
}

// 파일이 연달아 바뀌는 동안(생성 프로그램이 여러 장을 쓰는 중) 기다렸다가 0.8초 조용해지면 한 번 알린다.
fn forward_changes(app: AppHandle, changes: mpsc::Receiver<()>) {
    while changes.recv().is_ok() {
        while changes.recv_timeout(Duration::from_millis(800)).is_ok() {}
        let _ = app.emit("library:changed", ());
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let opened = std::env::current_dir().ok().and_then(|cwd| path_argument(std::env::args_os(), &cwd));
    tauri::Builder::default()
        // Windows는 이미 켜져 있을 때 연 파일도 새 프로세스로 보낸다. 새 프로세스는 닫고 켜져 있는 창에서 연다.
        // 이 플러그인은 다른 플러그인보다 먼저 등록해야 한다.
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
            if let Some(path) = path_argument(args.into_iter().map(OsString::from), Path::new(&cwd)) {
                let _ = app.emit("open:file", path.to_string_lossy().to_string());
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol("thumb", |ctx, request, responder| {
            let app = ctx.app_handle();
            let state = app.state::<AppState>();
            let id = request.uri().path().trim_start_matches('/').to_string();
            match state.find(&id) {
                Some(info) => {
                    let job = Job { id, key: media::thumb_key(&info), path: info.path, kind: info.kind };
                    state.thumbs.request(job, responder);
                }
                None => responder.respond(thumbs::status(404)),
            }
        })
        .setup(move |app| {
            let handle = app.handle().clone();
            let data_dir = app.path().app_data_dir()?;
            let local_dir = app.path().app_local_data_dir()?;
            let cache_dir = local_dir.join("thumbs");
            let (store, warning) = Store::load(data_dir.join("library.json"));
            for root in store.roots() {
                app.asset_protocol_scope().allow_directory(root, true)?;
            }
            let roots = store.roots().to_vec();
            let (sender, receiver) = mpsc::channel();
            let state = AppState {
                store: Mutex::new(store),
                scanner: Mutex::new(Scanner::with_saved_file(local_dir.join("scan-info-v1.json"))),
                index: RwLock::new(HashMap::new()),
                thumbs: Thumbs::start(handle.clone(), cache_dir),
                watcher: Mutex::new(None),
                changes: sender,
                startup_warning: Mutex::new(warning),
                external: RwLock::new(HashMap::new()),
                opened: Mutex::new(opened),
            };
            watch_roots(&state, &roots);
            app.manage(state);
            // 창은 숨긴 채 만들어(tauri.conf.json의 visible: false) 지난 크기와 최대화 상태를 입힌 뒤 보인다.
            // 기본 크기로 잠깐 보였다가 바뀌는 깜빡임을 막는다.
            if let Some(window) = app.get_webview_window("main") {
                app.manage(WindowMemory::restore(data_dir.join("window.json"), &window));
                window.show()?;
            }
            std::thread::spawn(move || forward_changes(handle, receiver));
            Ok(())
        })
        .on_window_event(|window, event| {
            if let Some(memory) = window.try_state::<WindowMemory>() {
                memory.on_event(window, event);
            }
        })
        .invoke_handler(tauri::generate_handler![
            load_library,
            add_roots,
            remove_root,
            set_root_hidden,
            apply_meta,
            delete_files,
            move_files,
            reveal,
            take_opened_file,
            open_external,
            edit_in_screen_note
        ])
        .run(tauri::generate_context!())
        .expect("갤러리 앱을 시작하지 못했습니다");
}
