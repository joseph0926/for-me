// mpv가 그린 영상을 창 안에서 웹 화면 아래에 놓는다.
// 자식 창으로 넣으면 영상이 웹 화면에 가려 보이지 않아, 그린 결과(swapchain)를 DirectComposition으로 창에 겹친다.
use std::ffi::c_void;

use windows::core::{IUnknown, Interface};
use windows::Win32::Foundation::{HWND, RECT};
use windows::Win32::Graphics::DirectComposition::{DCompositionCreateDevice, IDCompositionDevice, IDCompositionTarget, IDCompositionVisual};
use windows::Win32::Graphics::Dxgi::IDXGIDevice;
use windows::Win32::UI::WindowsAndMessaging::GetClientRect;

pub struct Surface {
    device: IDCompositionDevice,
    // 대상과 그림판은 놓는 순간 화면에서 사라지므로 창과 함께 유지한다.
    _target: IDCompositionTarget,
    visual: IDCompositionVisual,
    shown: isize,
}

// DirectComposition 장치는 여러 스레드에서 쓸 수 있다. 이 앱은 Mutex 안에서만 쓴다.
unsafe impl Send for Surface {}

impl Surface {
    pub fn new(hwnd: HWND) -> windows::core::Result<Surface> {
        unsafe {
            let device: IDCompositionDevice = DCompositionCreateDevice(None::<&IDXGIDevice>)?;
            // topmost가 false면 자식 창(웹 화면)보다 아래에 그린다.
            let target = device.CreateTargetForHwnd(hwnd, false)?;
            let visual = device.CreateVisual()?;
            target.SetRoot(&visual)?;
            Ok(Surface { device, _target: target, visual, shown: 0 })
        }
    }

    // mpv의 display-swapchain 값을 받아 바뀌었을 때만 갈아 끼운다.
    pub fn show(&mut self, swapchain: isize) -> windows::core::Result<()> {
        if swapchain == 0 || swapchain == self.shown {
            return Ok(());
        }
        unsafe {
            let raw = swapchain as *mut c_void;
            if let Some(content) = IUnknown::from_raw_borrowed(&raw) {
                self.visual.SetContent(content)?;
                self.device.Commit()?;
                self.shown = swapchain;
            }
        }
        Ok(())
    }
}

// 창 안쪽의 실제 픽셀 크기. 최소화하면 0이 되므로 그때는 None이다.
pub fn client_size(hwnd: HWND) -> Option<(i32, i32)> {
    let mut rect = RECT::default();
    unsafe { GetClientRect(hwnd, &mut rect) }.ok()?;
    (rect.right > 0 && rect.bottom > 0).then_some((rect.right, rect.bottom))
}
