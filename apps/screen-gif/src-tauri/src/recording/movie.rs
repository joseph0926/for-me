//! MP4 변환기는 만든 스레드에서만 사용하고 해제한다.
use std::{
    ffi::{CString, c_char, c_void},
    path::Path,
    ptr::NonNull,
    time::Duration,
};

use super::{CapturedFrame, Format, FrameQueue, fit_into};

unsafe extern "C" {
    fn movie_create(
        path: *const c_char,
        width: u32,
        height: u32,
        fps: u32,
        bitrate: u32,
        out: *mut *mut c_void,
    ) -> i32;
    fn movie_append(handle: *mut c_void, rgba: *const u8, start: i64, duration: i64) -> i32;
    fn movie_finish(handle: *mut c_void) -> i32;
    fn movie_destroy(handle: *mut c_void);
}

struct Movie(NonNull<c_void>);

impl Drop for Movie {
    fn drop(&mut self) {
        // 생성이 성공한 경우에만 핸들을 소유하며 다른 스레드로 보내지 않는다.
        unsafe { movie_destroy(self.0.as_ptr()) };
    }
}

fn check(code: i32, action: &str) -> Result<(), String> {
    if code == 0 {
        Ok(())
    } else {
        Err(format!("MP4 {action} 실패 ({code})"))
    }
}

fn ticks(time: Duration) -> i64 {
    (time.as_nanos() / 100) as i64
}

pub(super) fn convert(queue: &FrameQueue<CapturedFrame>, path: &Path) -> Result<(), String> {
    let Some(mut pending) = queue.pop() else {
        return match queue.ended_at() {
            Some(_) => Err("녹화된 화면이 없습니다".into()),
            None => Ok(()),
        };
    };
    let size = (pending.width, pending.height);
    let even = |n: u32| n.checked_add(n % 2).ok_or("화면이 너무 큽니다");
    let output = (even(size.0)?, even(size.1)?);
    let area = u64::from(output.0) * u64::from(output.1);
    if area == 0 || area > u64::from(u32::MAX) / 4 {
        return Err("녹화할 수 없는 화면 크기입니다".into());
    }
    let path = CString::new(path.to_str().ok_or("저장 경로를 읽을 수 없습니다")?)
        .map_err(|_| "저장 경로가 잘못되었습니다")?;
    let bitrate = (area * 5).clamp(1_000_000, 40_000_000) as u32;
    let mut handle = std::ptr::null_mut();
    // 경로는 생성 중에만 읽으며 성공하면 새 핸들의 소유권을 받는다.
    check(
        unsafe {
            movie_create(
                path.as_ptr(),
                output.0,
                output.1,
                Format::Mp4.fps(),
                bitrate,
                &mut handle,
            )
        },
        "시작",
    )?;
    let movie = Movie(NonNull::new(handle).ok_or("MP4 변환기를 열 수 없습니다")?);
    let mut padded = Vec::new();
    let mut start = 0;
    // 다음 화면 또는 정지 시각을 알 때까지 한 장만 보류한다. 첫 화면은 0초부터 보여 준다.
    loop {
        let next = queue.pop();
        let end = match &next {
            Some(frame) => ticks(frame.presented_at),
            None => match queue.ended_at() {
                // 아주 빠른 정지도 출력 시간 단위로 반올림했을 때 마지막 화면을 남긴다.
                Some(time) => ticks(time).max(start + 20_000),
                None => return Ok(()), // 취소
            },
        };
        if end > start {
            if (pending.width, pending.height) != size
                || pending.pixels.len() != size.0 as usize * size.1 as usize * 4
            {
                return Err("MP4 화면 크기가 올바르지 않습니다".into());
            }
            let pixels = if size == output {
                &pending.pixels
            } else {
                fit_into(&pending.pixels, size, output, &mut padded);
                &padded
            };
            // 위에서 길이를 검증한 불투명 RGBA를 호출 중에만 빌려 준다.
            check(
                unsafe { movie_append(movie.0.as_ptr(), pixels.as_ptr(), start, end - start) },
                "화면 쓰기",
            )?;
            start = end;
        }
        let Some(frame) = next else { break };
        pending = frame;
    }
    // 성공한 경우에만 호출자가 최종 파일명을 붙인다.
    check(unsafe { movie_finish(movie.0.as_ptr()) }, "저장")
}
