// Windows 셸의 썸네일과 동영상 속성. 탐색기와 같은 썸네일 처리기와 캐시를 쓰므로 동영상도 정지 화면을 얻는다.
use std::ffi::c_void;
use std::os::windows::ffi::OsStrExt;
use std::path::Path;

use image::RgbaImage;
use windows::core::PCWSTR;
use windows::Win32::Foundation::SIZE;
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
    DIB_RGB_COLORS, HGDIOBJ,
};
use windows::Win32::Storage::EnhancedStorage::{PKEY_Media_Duration, PKEY_Video_FrameHeight, PKEY_Video_FrameWidth};
use windows::Win32::System::Com::{CoInitializeEx, IBindCtx, COINIT_MULTITHREADED};
use windows::Win32::UI::Shell::{
    IShellItem2, IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_RESIZETOFIT, SIIGBF_THUMBNAILONLY,
};

pub struct VideoProps {
    pub width: u32,
    pub height: u32,
    pub duration: Option<f64>,
}

// 스레드마다 한 번 부르면 된다. 이미 초기화된 스레드에서 다시 불러도 해가 없다.
pub fn ensure_com() {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
}

fn wide(path: &Path) -> Vec<u16> {
    path.as_os_str().encode_wide().chain(std::iter::once(0)).collect()
}

pub fn thumbnail(path: &Path, size: i32) -> Option<RgbaImage> {
    ensure_com();
    let wide_path = wide(path);
    unsafe {
        let factory: IShellItemImageFactory =
            SHCreateItemFromParsingName(PCWSTR(wide_path.as_ptr()), None::<&IBindCtx>).ok()?;
        // THUMBNAILONLY가 없으면 썸네일을 못 만들 때 파일 형식 아이콘을 돌려준다.
        let bitmap = factory
            .GetImage(SIZE { cx: size, cy: size }, SIIGBF_RESIZETOFIT | SIIGBF_THUMBNAILONLY)
            .ok()?;
        let object = HGDIOBJ(bitmap.0);
        let result = read_bitmap(object);
        let _ = DeleteObject(object);
        result
    }
}

unsafe fn read_bitmap(object: HGDIOBJ) -> Option<RgbaImage> {
    let mut info = BITMAP::default();
    let read = unsafe { GetObjectW(object, size_of::<BITMAP>() as i32, Some(&mut info as *mut BITMAP as *mut c_void)) };
    if read == 0 || info.bmWidth <= 0 || info.bmHeight == 0 {
        return None;
    }
    let width = info.bmWidth;
    let height = info.bmHeight.abs();
    let mut header = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width,
            // 음수 높이는 위에서 아래 순서로 줄을 받는다는 뜻이다.
            biHeight: -height,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut pixels = vec![0u8; (width * height * 4) as usize];
    let hdc = unsafe { CreateCompatibleDC(None) };
    let lines = unsafe {
        GetDIBits(
            hdc,
            windows::Win32::Graphics::Gdi::HBITMAP(object.0),
            0,
            height as u32,
            Some(pixels.as_mut_ptr() as *mut c_void),
            &mut header,
            DIB_RGB_COLORS,
        )
    };
    let _ = unsafe { DeleteDC(hdc) };
    if lines == 0 {
        return None;
    }

    // 셸 비트맵은 BGRA다. 불투명한 사진은 알파가 모두 0으로 오고, 투명한 PNG는 알파를 곱한 값으로 온다.
    let has_alpha = pixels.as_chunks::<4>().0.iter().any(|px| px[3] != 0);
    for px in pixels.as_chunks_mut::<4>().0 {
        px.swap(0, 2);
        if !has_alpha {
            px[3] = 255;
        } else if px[3] > 0 && px[3] < 255 {
            let alpha = px[3] as u32;
            for channel in &mut px[0..3] {
                *channel = ((*channel as u32 * 255 + alpha / 2) / alpha).min(255) as u8;
            }
        }
    }
    RgbaImage::from_raw(width as u32, height as u32, pixels)
}

pub fn video_props(path: &Path) -> Option<VideoProps> {
    ensure_com();
    let wide_path = wide(path);
    unsafe {
        let item: IShellItem2 = SHCreateItemFromParsingName(PCWSTR(wide_path.as_ptr()), None::<&IBindCtx>).ok()?;
        let width = item.GetUInt32(&PKEY_Video_FrameWidth).unwrap_or(0);
        let height = item.GetUInt32(&PKEY_Video_FrameHeight).unwrap_or(0);
        // 100나노초 단위다.
        let duration = item.GetUInt64(&PKEY_Media_Duration).ok().filter(|ticks| *ticks > 0).map(|ticks| ticks as f64 / 10_000_000.0);
        Some(VideoProps { width, height, duration })
    }
}
