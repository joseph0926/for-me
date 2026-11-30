// 보통 창의 좌표와 크기는 AppKit이 모니터 배치에 맞춰 되살린다.
use objc2::{msg_send, runtime::AnyObject};
use objc2_foundation::NSString;
use tauri::{Manager, WindowEvent};

pub fn restore(app: &tauri::App) -> tauri::Result<()> {
    let Some(window) = app.get_webview_window("main") else { return Ok(()); };
    let name = NSString::from_str("StillfoldMain");
    let native = window.ns_window()?.cast::<AnyObject>();
    // setup은 메인 스레드에서 실행되며 이 창이 두 호출 동안 NSWindow를 소유한다.
    unsafe {
        let _: bool = msg_send![native, setFrameUsingName: &*name];
        let _: bool = msg_send![native, setFrameAutosaveName: &*name];
    }
    let file = app.path().app_data_dir()?.join("window-mode");
    match std::fs::read_to_string(&file).as_deref() {
        Ok("fullscreen") => { let _ = window.set_fullscreen(true); }
        Ok("maximized") => { let _ = window.maximize(); }
        _ => {}
    }
    let handle = window.clone();
    window.on_window_event(move |event| {
        if matches!(event, WindowEvent::CloseRequested { .. }) {
            let mode = if handle.is_fullscreen().unwrap_or(false) { "fullscreen" }
                else if handle.is_maximized().unwrap_or(false) { "maximized" }
                else { "normal" };
            if let Some(dir) = file.parent() {
                let _ = std::fs::create_dir_all(dir).and_then(|_| std::fs::write(&file, mode));
            }
        }
    });
    Ok(())
}
