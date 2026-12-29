// 사용자가 고른 영상만 Windows 휴지통으로 보내고 되돌린다.
// 휴지통이 없거나 넘치는 드라이브에서는 Windows가 영구 삭제로 바꾸므로, 그런 파일이 하나라도 섞이면 아무것도 옮기지 않는다.
use std::fs;
use std::os::windows::ffi::OsStrExt;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use windows::core::{HSTRING, PCWSTR};
use windows::Win32::Storage::FileSystem::{GetDriveTypeW, GetVolumeNameForVolumeMountPointW, GetVolumePathNameW};
use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};

use crate::library::{is_video, millis, path_key};

const DRIVE_FIXED: u32 = 3;

// 화면에서 고를 때 본 파일. 그 사이 다른 파일로 바뀌었는지 견준다.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Target {
    pub path: String,
    pub bytes: u64,
    pub modified_ms: i64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Reason {
    Missing,
    Changed,
    // 휴지통이 없는 드라이브이거나, 휴지통을 거치지 않게 설정했다.
    NoRecycleBin,
    TooLarge,
    Failed,
}

#[derive(Clone, Debug, Serialize)]
pub struct Blocked {
    pub path: String,
    pub reason: Reason,
}

fn wide(path: &Path) -> Vec<u16> {
    path.as_os_str().encode_wide().chain(std::iter::once(0)).collect()
}

fn text(buffer: &[u16]) -> String {
    String::from_utf16_lossy(&buffer[..buffer.iter().position(|unit| *unit == 0).unwrap_or(buffer.len())])
}

struct Bin {
    bypassed: bool,
    // 휴지통에 담을 수 있는 크기(MB). 설정을 읽지 못하면 None이고, 넘칠 때는 Windows가 지우기 전에 묻는다.
    capacity_mb: Option<u64>,
}

fn bin_of(path: &Path) -> Option<Bin> {
    let mut mount = [0u16; 512];
    let mut volume = [0u16; 64];
    unsafe {
        GetVolumePathNameW(PCWSTR(wide(path).as_ptr()), &mut mount).ok()?;
        if GetDriveTypeW(PCWSTR(mount.as_ptr())) != DRIVE_FIXED {
            return None;
        }
        GetVolumeNameForVolumeMountPointW(PCWSTR(mount.as_ptr()), &mut volume).ok()?;
    }
    let name = text(&volume);
    let id = &name[name.find('{')?..=name.find('}')?];
    let key = HSTRING::from(format!(r"Software\Microsoft\Windows\CurrentVersion\Explorer\BitBucket\Volume\{id}"));
    let read = |value: &str| {
        let mut data = 0u32;
        let mut size = size_of::<u32>() as u32;
        let code = unsafe {
            RegGetValueW(HKEY_CURRENT_USER, &key, &HSTRING::from(value), RRF_RT_REG_DWORD, None, Some(&mut data as *mut u32 as *mut _), Some(&mut size))
        };
        code.is_ok().then_some(data)
    };
    Some(Bin { bypassed: read("NukeOnDelete") == Some(1), capacity_mb: read("MaxCapacity").map(u64::from) })
}

fn check(target: &Target) -> Result<(), Reason> {
    let path = Path::new(&target.path);
    let meta = fs::symlink_metadata(path).map_err(|_| Reason::Missing)?;
    if !meta.is_file() || !is_video(path) || meta.len() != target.bytes || millis(meta.modified()) != target.modified_ms {
        return Err(Reason::Changed);
    }
    let bin = bin_of(path).filter(|bin| !bin.bypassed).ok_or(Reason::NoRecycleBin)?;
    if bin.capacity_mb.is_some_and(|capacity| meta.len() > capacity * 1024 * 1024) {
        return Err(Reason::TooLarge);
    }
    Ok(())
}

pub fn blocked(targets: &[Target]) -> Vec<Blocked> {
    targets.iter().filter_map(|target| check(target).err().map(|reason| Blocked { path: target.path.clone(), reason })).collect()
}

// trash는 부른 스레드의 COM 설정에 기댄다. 명령을 받는 스레드는 썸네일을 읽으며 다른 방식으로 켜 두었을 수 있어
// 휴지통 작업마다 새 스레드를 쓴다.
fn on_clean_thread<T: Send>(work: impl FnOnce() -> T + Send, on_panic: impl FnOnce() -> T) -> T {
    std::thread::scope(|scope| scope.spawn(work).join()).unwrap_or_else(|_| on_panic())
}

// 옮긴 경로를 돌려준다. 한 파일이 실패해도 나머지 결과는 그대로 알린다.
pub fn send(targets: &[Target]) -> (Vec<String>, Vec<Blocked>) {
    on_clean_thread(
        || send_here(targets),
        // 중간에 멈췄으면 실제로 사라진 파일을 옮긴 것으로 본다.
        || {
            let (gone, left): (Vec<&Target>, Vec<&Target>) = targets.iter().partition(|target| !Path::new(&target.path).exists());
            (
                gone.into_iter().map(|target| target.path.clone()).collect(),
                left.into_iter().map(|target| Blocked { path: target.path.clone(), reason: Reason::Failed }).collect(),
            )
        },
    )
}

fn send_here(targets: &[Target]) -> (Vec<String>, Vec<Blocked>) {
    let mut moved = Vec::new();
    let mut failed = Vec::new();
    for target in targets {
        // 앞 파일을 옮기는 사이 바뀌었을 수 있어 옮기기 직전에 한 번 더 견준다.
        let result = check(target).and_then(|()| trash::delete(&target.path).map_err(|_| Reason::Failed));
        match result {
            Ok(()) if !Path::new(&target.path).exists() => moved.push(target.path.clone()),
            Ok(()) => failed.push(Blocked { path: target.path.clone(), reason: Reason::Failed }),
            Err(reason) => failed.push(Blocked { path: target.path.clone(), reason }),
        }
    }
    (moved, failed)
}

// 되돌리지 못한 경로를 돌려준다.
pub fn restore(paths: &[String]) -> Vec<String> {
    on_clean_thread(|| restore_here(paths), || paths.iter().filter(|path| !Path::new(path).exists()).cloned().collect())
}

fn restore_here(paths: &[String]) -> Vec<String> {
    let mut items = trash::os_limited::list().unwrap_or_default();
    // 같은 자리에서 여러 번 지웠으면 가장 나중에 지운 것을 되돌린다.
    items.sort_by_key(|item| std::cmp::Reverse(item.time_deleted));
    paths.iter().filter(|path| {
        let key = path_key(path);
        let found = items.iter().find(|item| {
            let original: PathBuf = item.original_parent.join(&item.name);
            path_key(&original.to_string_lossy()) == key
        });
        // 그 자리에 새 파일이 생겼으면 덮어쓰지 않는다.
        let restored = !Path::new(path).exists() && found.is_some_and(|item| trash::os_limited::restore_all([item.clone()]).is_ok());
        !(restored && Path::new(path).exists())
    }).cloned().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn target(path: &Path) -> Target {
        let meta = fs::metadata(path).unwrap();
        Target { path: path.to_string_lossy().into_owned(), bytes: meta.len(), modified_ms: millis(meta.modified()) }
    }

    #[test]
    fn only_the_file_the_user_saw_can_be_moved() {
        let dir = std::env::temp_dir().join(format!("video-recycle-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("시험.mkv");
        fs::write(&file, b"one").unwrap();
        let seen = target(&file);
        assert!(blocked(std::slice::from_ref(&seen)).is_empty());
        fs::write(&file, b"other").unwrap();
        assert_eq!(blocked(std::slice::from_ref(&seen))[0].reason, Reason::Changed);
        fs::write(dir.join("자막.srt"), b"x").unwrap();
        assert_eq!(blocked(&[target(&dir.join("자막.srt"))])[0].reason, Reason::Changed);
        fs::remove_file(&file).unwrap();
        assert_eq!(blocked(&[seen])[0].reason, Reason::Missing);
        fs::remove_dir_all(dir).unwrap();
    }

    // 실제 휴지통을 쓴다. 직접 만든 파일만 보내고 되돌린 뒤 지운다.
    #[test]
    fn moved_file_comes_back_with_its_content() {
        let dir = std::env::temp_dir().join(format!("video-restore-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("되돌리기 시험.mkv");
        fs::write(&file, b"content").unwrap();
        let (moved, failed) = send(&[target(&file)]);
        assert!(failed.is_empty(), "{failed:?}");
        assert!(!file.exists());
        assert!(restore(&moved).is_empty());
        assert_eq!(fs::read(&file).unwrap(), b"content");
        fs::remove_dir_all(dir).unwrap();
    }

    // 앱에서는 썸네일을 읽던 스레드가 삭제 명령도 받는다. 그 스레드의 COM 설정과 무관하게 옮기고 되돌려야 한다.
    #[test]
    fn a_thread_that_read_thumbnails_can_still_move_and_restore() {
        let dir = std::env::temp_dir().join(format!("video-com-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("스레드 시험.mkv");
        fs::write(&file, b"content").unwrap();
        let worker = file.clone();
        std::thread::spawn(move || {
            crate::shell::duration_ms(&worker);
            let (moved, failed) = send(&[target(&worker)]);
            assert!(failed.is_empty(), "{failed:?}");
            assert!(restore(&moved).is_empty());
        })
        .join()
        .unwrap();
        assert_eq!(fs::read(&file).unwrap(), b"content");
        fs::remove_dir_all(dir).unwrap();
    }

    // 휴지통의 지운 시각은 초 단위라 두 번의 삭제 사이를 1초 넘게 둔다.
    #[test]
    fn the_latest_of_two_files_deleted_from_one_place_comes_back_first() {
        let dir = std::env::temp_dir().join(format!("video-twice-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("두 번 지운 영상.mkv");
        let mut moved = Vec::new();
        for content in [b"first", b"later"] {
            fs::write(&file, content).unwrap();
            moved = send(&[target(&file)]).0;
            assert_eq!(moved.len(), 1);
            std::thread::sleep(std::time::Duration::from_millis(1_100));
        }
        for content in [b"later", b"first"] {
            assert!(restore(&moved).is_empty());
            assert_eq!(fs::read(&file).unwrap(), content);
            fs::remove_file(&file).unwrap();
        }
        fs::remove_dir_all(dir).unwrap();
    }
}
