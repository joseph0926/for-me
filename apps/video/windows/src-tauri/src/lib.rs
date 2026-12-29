mod library;
mod media;
mod mpv;
mod player;
mod progress;
mod recycle;
mod shell;
mod store;
mod subtitles;
mod surface;
mod thumbs;
mod window_state;

use std::ffi::OsString;
use std::fs;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use percent_encoding::percent_decode_str;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};

use library::SubFolder;
use media::Details;
use player::{Fit, Player, StateDto};
use recycle::{Blocked, Target};
use store::{Entry, FolderSort, Record, Store};
use thumbs::Thumbs;
use window_state::WindowMemory;

// 마지막에 지운 것 하나만 되돌린다. 화면의 되돌리기 알림도 마지막 것만 남긴다.
enum Undo {
    Records(Vec<(String, Entry)>),
    Files { paths: Vec<String>, entries: Vec<(String, Entry)> },
}

struct AppState {
    store: Arc<Mutex<Store>>,
    player: Arc<Player>,
    thumbs: Arc<Thumbs>,
    dll: PathBuf,
    undo: Mutex<Option<Undo>>,
    // 시작할 때 생긴 경고와 Windows가 "열기"로 넘긴 파일. 화면이 준비되면 한 번 가져간다.
    warnings: Mutex<Vec<String>>,
    opened: Mutex<Option<PathBuf>>,
}

// 실행 인자에서 연 파일을 찾는다. 첫 인자는 실행 파일이고, "-"로 시작하는 것은 옵션이라 건너뛴다.
fn path_argument(args: impl IntoIterator<Item = OsString>, cwd: &Path) -> Option<PathBuf> {
    args.into_iter().skip(1).find(|arg| !arg.to_string_lossy().starts_with('-')).map(|arg| cwd.join(arg))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Startup {
    warnings: Vec<String>,
    opened: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct VideoRow {
    path: String,
    title: String,
    // 파일이 없으면 None이다. 이때는 기록만 지울 수 있다.
    file: Option<FileDto>,
    position_ms: i64,
    duration_ms: i64,
    played_at_ms: Option<i64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FileDto {
    bytes: u64,
    modified_ms: i64,
}

#[derive(Serialize)]
struct Folder {
    path: String,
    name: String,
    available: bool,
}

#[derive(Serialize)]
struct Home {
    folders: Vec<Folder>,
    sort: FolderSort,
    recent: Vec<VideoRow>,
}

#[derive(Serialize)]
struct FolderView {
    name: String,
    folders: Vec<SubFolder>,
    videos: Vec<VideoRow>,
    // 이 폴더와 하위 폴더에서 마지막에 본 영상.
    latest: Option<VideoRow>,
}

#[derive(Serialize)]
struct DeleteResult {
    // 비어 있지 않으면 아무것도 옮기지 않았다.
    blocked: Vec<Blocked>,
    moved: Vec<String>,
    failed: Vec<Blocked>,
}

fn file_dto(path: &Path) -> Option<FileDto> {
    let meta = fs::metadata(path).ok().filter(|meta| meta.is_file())?;
    Some(FileDto { bytes: meta.len(), modified_ms: library::millis(meta.modified()) })
}

fn row_of(record: Record) -> VideoRow {
    let path = PathBuf::from(&record.path);
    VideoRow {
        title: library::title_of(&path),
        file: file_dto(&path),
        path: record.path,
        position_ms: record.position_ms,
        duration_ms: record.duration_ms,
        played_at_ms: Some(record.played_at_ms),
    }
}

#[tauri::command]
fn take_startup(state: State<AppState>) -> Startup {
    Startup {
        warnings: std::mem::take(&mut *state.warnings.lock().unwrap()),
        opened: state.opened.lock().unwrap().take().map(|path| path.to_string_lossy().into_owned()),
    }
}

// ---- 보관함. 디스크를 읽으므로 화면 스레드 밖에서 실행한다. ----

#[tauri::command(async)]
fn load_home(state: State<AppState>) -> Home {
    let (folders, sort, recent) = {
        let store = state.store.lock().unwrap();
        (store.sorted_folders(), store.library().sort, store.recent())
    };
    Home {
        folders: folders.into_iter().map(|path| Folder {
            name: library::file_name(Path::new(&path)),
            available: Path::new(&path).is_dir(),
            path,
        }).collect(),
        sort,
        recent: recent.into_iter().map(row_of).collect(),
    }
}

#[tauri::command(async)]
fn load_folder(state: State<AppState>, path: String) -> Result<FolderView, String> {
    let dir = PathBuf::from(&path);
    let listing = library::read_folder(&dir).map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => "missing".to_string(),
        std::io::ErrorKind::PermissionDenied => "denied".to_string(),
        _ => e.to_string(),
    })?;
    let store = state.store.lock().unwrap();
    let videos = listing.videos.into_iter().map(|video| {
        let record = store.record(&video.path);
        VideoRow {
            position_ms: record.map_or(0, |record| record.position_ms),
            duration_ms: record.map_or(0, |record| record.duration_ms),
            played_at_ms: record.map(|record| record.played_at_ms),
            file: Some(FileDto { bytes: video.bytes, modified_ms: video.modified_ms }),
            title: video.title,
            path: video.path,
        }
    }).collect();
    let latest = store.latest_in(&path);
    drop(store);
    Ok(FolderView { name: library::file_name(&dir), folders: listing.folders, videos, latest: latest.map(row_of).filter(|row| row.file.is_some()) })
}

// 아직 보지 않은 영상의 길이. 폴더 목록을 먼저 보여 주고 뒤에서 채운다.
#[tauri::command(async)]
fn read_durations(paths: Vec<String>) -> Vec<Option<i64>> {
    paths.iter().map(|path| shell::duration_ms(Path::new(path))).collect()
}

#[tauri::command(async)]
fn add_folders(state: State<AppState>, paths: Vec<String>) -> Result<usize, String> {
    let folders: Vec<String> = paths.into_iter().filter(|path| Path::new(path).is_dir()).collect();
    state.store.lock().unwrap().add_folders(&folders)
}

#[tauri::command(async)]
fn remove_folder(state: State<AppState>, path: String) -> Result<(), String> {
    state.store.lock().unwrap().remove_folder(&path)
}

#[tauri::command(async)]
fn set_folder_sort(state: State<AppState>, sort: FolderSort) -> Result<(), String> {
    state.store.lock().unwrap().edit_library(|library| library.sort = sort)
}

#[tauri::command(async)]
fn load_video(state: State<AppState>, path: String) -> VideoRow {
    let record = state.store.lock().unwrap().record(&path).cloned();
    let played_at_ms = record.as_ref().map(|record| record.played_at_ms);
    let row = row_of(record.unwrap_or(Record { path, ..Default::default() }));
    VideoRow { played_at_ms, ..row }
}

#[tauri::command(async)]
fn load_details(state: State<AppState>, path: String) -> Option<Details> {
    media::details(&state.dll, Path::new(&path))
}

#[tauri::command]
fn reveal(path: String) -> Result<(), String> {
    // explorer는 /select, 뒤의 경로를 따옴표로 감싸야 공백이 든 경로를 고른다. Windows 경로에는 따옴표가 들어갈 수 없다.
    if path.contains('"') {
        return Err("열 수 없는 경로입니다".into());
    }
    std::process::Command::new("explorer").raw_arg(format!("/select,\"{path}\"")).spawn().map(|_| ()).map_err(|e| e.to_string())
}

// ---- 지우기와 되돌리기 ----

#[tauri::command(async)]
fn delete_videos(app: AppHandle, state: State<AppState>, targets: Vec<Target>) -> Result<DeleteResult, String> {
    let blocked = recycle::blocked(&targets);
    if !blocked.is_empty() {
        return Ok(DeleteResult { blocked, moved: Vec::new(), failed: Vec::new() });
    }
    if targets.iter().any(|target| state.player.is_open(&target.path)) {
        state.player.close();
    }
    let (moved, failed) = recycle::send(&targets);
    // 파일은 이미 옮겼으므로 기록을 못 지워도 실패로 끝내지 않는다. 되돌리기는 그대로 할 수 있어야 한다.
    let entries = state.store.lock().unwrap().take_entries(&moved).unwrap_or_else(|error| {
        let _ = app.emit("app:warning", error);
        Vec::new()
    });
    state.thumbs.forget(&moved);
    if !moved.is_empty() {
        *state.undo.lock().unwrap() = Some(Undo::Files { paths: moved.clone(), entries });
    }
    Ok(DeleteResult { blocked: Vec::new(), moved, failed })
}

#[tauri::command(async)]
fn remove_records(state: State<AppState>, paths: Vec<String>) -> Result<(), String> {
    let entries = state.store.lock().unwrap().take_entries(&paths)?;
    state.thumbs.forget(&paths);
    *state.undo.lock().unwrap() = Some(Undo::Records(entries));
    Ok(())
}

// 되돌리지 못한 파일을 돌려준다. 그 파일의 기록은 되살리지 않는다.
#[tauri::command(async)]
fn undo_removal(state: State<AppState>) -> Result<Vec<String>, String> {
    let Some(undo) = state.undo.lock().unwrap().take() else { return Ok(Vec::new()) };
    let (failed, entries) = match undo {
        Undo::Records(entries) => (Vec::new(), entries),
        Undo::Files { paths, entries } => {
            let failed = recycle::restore(&paths);
            let failed_keys: Vec<String> = failed.iter().map(|path| library::path_key(path)).collect();
            (failed, entries.into_iter().filter(|(key, _)| !failed_keys.contains(key)).collect())
        }
    };
    state.store.lock().unwrap().put_entries(entries)?;
    Ok(failed)
}

// ---- 재생 ----
// 끌기와 놓기처럼 순서가 중요한 명령은 화면 스레드에서 차례로 받는다. mpv에는 기다리지 않는 명령만 보낸다.

#[tauri::command]
fn player_state(state: State<AppState>) -> StateDto {
    state.player.state()
}

#[tauri::command(async)]
fn open_video(state: State<AppState>, path: String, from_start: bool) {
    state.player.open(PathBuf::from(path), from_start);
}

// 옮긴 파일을 다시 골랐다. 크기가 같으면 같은 영상으로 보고 기록을 넘긴다.
#[tauri::command(async)]
fn reopen_moved(state: State<AppState>, from: String, to: String) -> Result<(), String> {
    let bytes = fs::metadata(&to).map(|meta| meta.len()).unwrap_or(0);
    {
        let mut store = state.store.lock().unwrap();
        if store.record(&from).is_some_and(|record| record.bytes > 0 && record.bytes == bytes) {
            store.move_entry(&from, &to)?;
        }
    }
    state.player.open(PathBuf::from(to), false);
    Ok(())
}

#[tauri::command(async)]
fn open_next(state: State<AppState>) {
    if let Some(path) = state.player.next_path() {
        state.player.open(path, false);
    }
}

#[tauri::command]
fn close_player(state: State<AppState>) {
    state.player.close();
}

#[tauri::command]
fn set_paused(state: State<AppState>, paused: bool) {
    state.player.set_paused(paused);
}

#[tauri::command]
fn drag_to(state: State<AppState>, position_ms: i64) {
    state.player.drag(position_ms);
}

#[tauri::command]
fn seek_to(state: State<AppState>, position_ms: i64) {
    state.player.seek(position_ms);
}

#[tauri::command]
fn cancel_drag(state: State<AppState>) {
    state.player.cancel_drag();
}

#[tauri::command]
fn skip(state: State<AppState>, delta_ms: i64) {
    state.player.skip(delta_ms);
}

#[tauri::command]
fn lift_subtitle(state: State<AppState>, lifted: bool) {
    state.player.lift_subtitle(lifted);
}

#[tauri::command]
fn set_volume(state: State<AppState>, volume: u32, muted: bool) {
    state.player.set_volume(volume, muted);
}

#[tauri::command]
fn change_volume(state: State<AppState>, step: i32) -> u32 {
    state.player.change_volume(step)
}

#[tauri::command]
fn set_rate(state: State<AppState>, rate: f64) {
    state.player.set_rate(rate);
}

#[tauri::command]
fn set_fit(state: State<AppState>, fit: Fit) {
    state.player.set_fit(fit);
}

#[tauri::command]
fn subtitle_off(state: State<AppState>) {
    state.player.choose_subtitle_off();
}

#[tauri::command]
fn subtitle_embedded(state: State<AppState>, id: i64) {
    state.player.choose_embedded(id);
}

#[tauri::command]
fn subtitle_external(state: State<AppState>, language: Option<String>) {
    state.player.choose_external(language);
}

#[tauri::command(async)]
fn load_subtitle(state: State<AppState>, path: String) {
    state.player.load_subtitle(PathBuf::from(path));
}

#[tauri::command]
fn set_subtitle_delay(state: State<AppState>, delay_ms: i64) {
    state.player.set_subtitle_delay(delay_ms);
}

#[tauri::command]
fn set_subtitle_size(state: State<AppState>, size: u32) {
    state.player.set_subtitle_size(size);
}

// 끌어 놓은 경로를 종류별로 나눈다.
#[derive(Serialize)]
struct Dropped {
    folders: Vec<String>,
    video: Option<String>,
    subtitle: Option<String>,
}

#[tauri::command(async)]
fn sort_dropped(paths: Vec<String>) -> Dropped {
    let find = |matches: fn(&Path) -> bool| paths.iter().find(|path| Path::new(path).is_file() && matches(Path::new(path))).cloned();
    Dropped {
        folders: paths.iter().filter(|path| Path::new(path).is_dir()).cloned().collect(),
        video: find(library::is_video),
        subtitle: find(library::is_subtitle),
    }
}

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
            let raw = request.uri().path().trim_start_matches('/');
            let path = PathBuf::from(percent_decode_str(raw).decode_utf8_lossy().into_owned());
            match ctx.app_handle().try_state::<AppState>().filter(|_| library::is_video(&path)) {
                Some(state) => state.thumbs.request(path, responder),
                None => responder.respond(thumbs::status(404)),
            }
        })
        .setup(move |app| {
            let data_dir = app.path().app_data_dir()?;
            let dll = app.path().resource_dir()?.join("libmpv-2.dll");
            let (store, warnings) = Store::load(&data_dir);
            let store = Arc::new(Mutex::new(store));
            let window = app.get_webview_window("main").ok_or("창을 만들지 못했습니다")?;
            // 창은 숨긴 채 만들어(tauri.conf.json의 visible: false) 지난 크기를 입힌 뒤 보인다.
            let memory = WindowMemory::restore(data_dir.join("window.json"), &window);
            let player = Player::start(app.handle().clone(), &dll, window.hwnd()?.0 as isize, store.clone())?;
            app.manage(AppState {
                store,
                player,
                thumbs: Thumbs::start(app.path().app_local_data_dir()?.join("thumbs"), dll.clone()),
                dll,
                undo: Mutex::new(None),
                warnings: Mutex::new(warnings),
                opened: Mutex::new(opened),
            });
            app.manage(memory);
            window.show()?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let Some(memory) = window.try_state::<WindowMemory>() {
                memory.on_event(window, event);
            }
            let Some(state) = window.try_state::<AppState>() else { return };
            match event {
                WindowEvent::Resized(_) => state.player.resized(),
                WindowEvent::CloseRequested { .. } => {
                    state.player.save();
                    state.player.save_controls();
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            take_startup, load_home, load_folder, read_durations, add_folders, remove_folder, set_folder_sort, load_video, load_details, reveal,
            delete_videos, remove_records, undo_removal, player_state, open_video, reopen_moved, open_next, close_player, set_paused,
            drag_to, seek_to, cancel_drag, skip, lift_subtitle, set_volume, change_volume, set_rate, set_fit, subtitle_off, subtitle_embedded, subtitle_external,
            load_subtitle, set_subtitle_delay, set_subtitle_size, sort_dropped
        ])
        .run(tauri::generate_context!())
        .expect("장면을 시작하지 못했습니다");
}
