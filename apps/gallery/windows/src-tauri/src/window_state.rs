// 창을 닫을 때의 최대화, 전체 화면 여부와 보통 크기를 기억했다가 다음에 켤 때 그대로 연다.
// 보통 크기는 Windows의 창 배치(GetWindowPlacement)에서 읽는다. 크기 변경 이벤트로 따라가면 최대화하는 순간의
// 이벤트가 아직 최대화로 보고되지 않아 최대화된 크기를 보통 크기로 잘못 기억했다.
use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{WebviewWindow, Window, WindowEvent};
use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::UI::WindowsAndMessaging::{GetWindowPlacement, SetWindowPlacement, SW_HIDE, WINDOWPLACEMENT};

#[derive(Clone, Copy, Serialize, Deserialize)]
struct Bounds {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Saved {
    maximized: bool,
    fullscreen: bool,
    // 최대화를 풀었을 때 돌아갈 크기와 위치(작업 영역 좌표).
    normal: Option<Bounds>,
}

pub struct WindowMemory {
    file: PathBuf,
    // 켤 때 읽은 보통 크기. 전체 화면으로 닫으면 Windows의 배치가 화면 전체라 이 값을 그대로 다시 쓴다.
    loaded_normal: Option<Bounds>,
}

fn placement(hwnd: HWND) -> Option<WINDOWPLACEMENT> {
    let mut value = WINDOWPLACEMENT { length: size_of::<WINDOWPLACEMENT>() as u32, ..Default::default() };
    unsafe { GetWindowPlacement(hwnd, &mut value) }.ok().map(|_| value)
}

impl WindowMemory {
    // 저장한 상태를 아직 숨겨 둔 창에 입힌다. 파일이 없거나 깨졌으면 설정 파일의 기본 크기로 둔다.
    pub fn restore(file: PathBuf, window: &WebviewWindow) -> WindowMemory {
        let saved: Saved = fs::read_to_string(&file).ok().and_then(|raw| serde_json::from_str(&raw).ok()).unwrap_or_default();
        if let (Some(bounds), Ok(raw)) = (saved.normal, window.hwnd()) {
            let hwnd = HWND(raw.0);
            if let Some(mut value) = placement(hwnd) {
                value.rcNormalPosition = RECT { left: bounds.x, top: bounds.y, right: bounds.x + bounds.width, bottom: bounds.y + bounds.height };
                // 보이게 하는 것은 상태를 다 입힌 뒤 show()가 한다.
                value.showCmd = SW_HIDE.0 as u32;
                // SetWindowPlacement는 사라진 모니터에 걸친 위치를 가까운 화면 안으로 옮겨 준다.
                let _ = unsafe { SetWindowPlacement(hwnd, &value) };
            }
        }
        if saved.fullscreen {
            let _ = window.set_fullscreen(true);
        } else if saved.maximized {
            let _ = window.maximize();
        }
        WindowMemory { file, loaded_normal: saved.normal }
    }

    pub fn on_event(&self, window: &Window, event: &WindowEvent) {
        if let WindowEvent::CloseRequested { .. } = event {
            self.save(window);
        }
    }

    fn save(&self, window: &Window) {
        let fullscreen = window.is_fullscreen().unwrap_or(false);
        let current = window.hwnd().ok().and_then(|raw| placement(HWND(raw.0))).map(|value| {
            let rect = value.rcNormalPosition;
            Bounds { x: rect.left, y: rect.top, width: rect.right - rect.left, height: rect.bottom - rect.top }
        });
        let saved = Saved {
            maximized: window.is_maximized().unwrap_or(false),
            fullscreen,
            normal: if fullscreen { self.loaded_normal.or(current) } else { current },
        };
        if let Some(dir) = self.file.parent() {
            let _ = fs::create_dir_all(dir);
        }
        if let Ok(json) = serde_json::to_string(&saved) {
            let _ = fs::write(&self.file, json);
        }
    }
}
