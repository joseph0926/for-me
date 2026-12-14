mod definition;
mod notes;

use std::{
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};

use serde_json::Value;
use tauri::{
    AppHandle, Emitter, Manager, WindowEvent,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};

const MAIN_WINDOW: &str = "main";
const TRAY: &str = "main";
const WATCH_INTERVAL: Duration = Duration::from_secs(1);

/// 창이 닫혀 있는 동안 온 읽을거리가 있는지. 메뉴 막대 아이콘의 점이 이 값을 따른다.
struct Unseen(AtomicBool);

#[tauri::command]
fn load_notes() -> Result<Vec<Value>, String> {
    notes::load(&notes::data_dir()?)
}

#[tauri::command]
async fn load_definition(
    note_id: String,
    trail: Vec<definition::Selection>,
) -> Option<definition::Definition> {
    let dir = notes::data_dir().ok()?;
    tauri::async_runtime::spawn_blocking(move || definition::load(&dir, &note_id, &trail))
        .await
        .ok()
        .flatten()
}

#[tauri::command]
fn record_view(view: notes::View) -> Result<(), String> {
    notes::append_view(&notes::data_dir()?, &view)
}

fn set_unseen(app: &AppHandle, unseen: bool) {
    if app.state::<Unseen>().0.swap(unseen, Ordering::Relaxed) == unseen {
        return;
    }
    let Some(tray) = app.tray_by_id(TRAY) else {
        return;
    };
    let icon = if unseen {
        tauri::include_image!("icons/tray-dot.png")
    } else {
        tauri::include_image!("icons/tray.png")
    };
    let _ = tray.set_icon_templated(Some(icon));
}

fn window_showing(app: &AppHandle) -> bool {
    app.get_webview_window(MAIN_WINDOW).is_some_and(|window| {
        window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false)
    })
}

fn show_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window(MAIN_WINDOW) else {
        return;
    };
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
    set_unseen(app, false);
}

fn watch_notes(app: AppHandle) {
    let Ok(dir) = notes::data_dir() else { return };
    std::thread::spawn(move || {
        let mut watcher = notes::Watcher::new(&dir);
        loop {
            std::thread::sleep(WATCH_INTERVAL);
            let Some(change) = watcher.poll(&dir) else {
                continue;
            };
            let _ = app.emit("notes-changed", ());
            if change.added && !window_showing(&app) {
                set_unseen(&app, true);
            }
        }
    });
}

fn main() {
    tauri::Builder::default()
        .manage(Unseen(AtomicBool::new(false)))
        .invoke_handler(tauri::generate_handler![
            load_notes,
            load_definition,
            record_view
        ])
        .setup(|app| {
            // 옆에 띄워 두는 창과 메뉴 막대 아이콘만 쓰므로 Dock 아이콘을 두지 않는다. Info.plist의
            // LSUIElement만으로는 시작할 때 창 라이브러리가 일반 앱으로 되돌리므로 여기서도 정한다.
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let name = &app.package_info().name;
            let open = MenuItem::with_id(app, "open", format!("{name} 열기"), true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "종료", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &quit])?;
            TrayIconBuilder::with_id(TRAY)
                .icon_templated(tauri::include_image!("icons/tray.png"))
                .tooltip(name)
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "open" => show_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    let left_click = matches!(
                        event,
                        TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        }
                    );
                    if left_click {
                        show_window(tray.app_handle());
                    }
                })
                .build(app)?;

            watch_notes(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| match event {
            // 창을 닫아도 앱은 메뉴 막대에 남아 새 읽을거리를 점으로 알린다.
            WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                let _ = window.hide();
            }
            WindowEvent::Focused(true) => set_unseen(window.app_handle(), false),
            _ => {}
        })
        .build(tauri::generate_context!())
        .expect("Linemark를 시작할 수 없습니다")
        .run(|_app, _event| {
            // 창을 닫아 둔 채 Spotlight나 Finder에서 앱을 다시 열면 숨겨 둔 창을 보여 준다.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                show_window(_app);
            }
        });
}
