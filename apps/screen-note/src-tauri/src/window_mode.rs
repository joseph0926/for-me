use std::{cell::Cell, fs, io::ErrorKind};
use tauri::{AppHandle, Manager, WindowEvent};

#[cfg(target_os = "macos")]
fn restore_frame(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    use objc2_app_kit::NSWindow;
    use objc2_foundation::NSString;

    let name = NSString::from_str("ScreenNoteMain");
    // setup이 메인 스레드에서 호출되고 두 호출 동안 Tauri가 창을 소유한다.
    let native = unsafe { &*window.ns_window()?.cast::<NSWindow>() };
    native.setFrameUsingName(&name);
    if !native.setFrameAutosaveName(&name) {
        eprintln!("창 크기와 위치를 자동 저장하도록 설정할 수 없습니다.");
    }
    Ok(())
}

pub fn restore(app: &AppHandle) -> tauri::Result<()> {
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    #[cfg(target_os = "macos")]
    restore_frame(&window)?;

    let dir = app.path().app_data_dir()?;
    let file = dir.join("window-mode");
    let stored = match fs::read_to_string(&file) {
        Ok(mode) => match mode.as_str() {
            "fullscreen" => "fullscreen",
            "maximized" => "maximized",
            _ => "normal",
        },
        Err(error) if error.kind() == ErrorKind::NotFound => "normal",
        Err(error) => {
            eprintln!("창 모드를 읽을 수 없습니다. {error}");
            "normal"
        }
    };
    let result = match stored {
        "fullscreen" => window.set_fullscreen(true),
        "maximized" => window.maximize(),
        _ => Ok(()),
    };
    if let Err(error) = result {
        eprintln!("창 모드를 복원할 수 없습니다. {error}");
    }

    // macOS 앱 메뉴로 종료하면 창 닫기 요청을 거치지 않을 수 있어 모드가 바뀔 때도 저장한다.
    let last = Cell::new(stored);
    let handle = window.clone();
    window.on_window_event(move |event| {
        if !matches!(
            event,
            WindowEvent::Resized(_) | WindowEvent::CloseRequested { .. }
        ) {
            return;
        }
        let Ok(fullscreen) = handle.is_fullscreen() else {
            return;
        };
        let mode = if fullscreen {
            "fullscreen"
        } else {
            match handle.is_maximized() {
                Ok(true) => "maximized",
                Ok(false) => "normal",
                Err(_) => return,
            }
        };
        if last.get() == mode {
            return;
        }
        match fs::create_dir_all(&dir).and_then(|_| fs::write(&file, mode)) {
            Ok(()) => last.set(mode),
            Err(error) => eprintln!("창 모드를 저장할 수 없습니다. {error}"),
        }
    });
    Ok(())
}
