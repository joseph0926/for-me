// 운영체제의 파일 기능: 폴더 북마크, 휴지통, 이름 바꾸기와 옮기기.
// 원본을 바꾸는 동작은 사용자가 그 동작을 고를 때만 부르고, 같은 이름이 있으면 덮어쓰지 않는다.
use std::fs;
use std::path::{Path, PathBuf};

pub type FileResult<T> = Result<T, String>;

/// 휴지통 안의 경로인지. 휴지통으로 옮긴 폴더의 북마크는 실패하지 않고 휴지통 안 위치로 풀린다(docs/mac-verification.md).
pub fn in_trash(path: &Path) -> bool {
    path.components().any(|c| matches!(c.as_os_str().to_str(), Some(".Trash" | ".Trashes" | "$Recycle.Bin")))
}

/// 파일 이름 하나만 받는다. 경로 구분자, 빈 이름, 숨김 이름은 거절한다.
pub fn valid_name(name: &str) -> FileResult<&str> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("이름이 비어 있습니다".into());
    }
    if trimmed.contains(['/', '\\', ':']) || trimmed.starts_with('.') {
        return Err("이름에 / \\ : 를 쓰거나 점으로 시작할 수 없습니다".into());
    }
    Ok(trimmed)
}

/// 같은 폴더 안에서 이름을 바꾼다. 같은 이름의 파일이 있으면 거절한다.
pub fn rename(path: &Path, name: &str) -> FileResult<PathBuf> {
    let name = valid_name(name)?;
    let parent = path.parent().ok_or("폴더를 알 수 없습니다")?;
    let target = parent.join(name);
    if target == path {
        return Ok(target);
    }
    rename_exclusive(path, &target).map_err(|e| format!("이름을 바꾸지 못했습니다: {e}"))?;
    Ok(target)
}

#[cfg(target_os = "macos")]
fn rename_exclusive(path: &Path, target: &Path) -> std::io::Result<()> {
    use std::ffi::{CString, c_char, c_int, c_uint};
    use std::os::unix::ffi::OsStrExt;
    // macOS sys/stdio.h. 운영체제가 파일을 옮기는 순간에 충돌을 검사한다.
    const RENAME_EXCL: c_uint = 4;
    unsafe extern "C" {
        fn renamex_np(from: *const c_char, to: *const c_char, flags: c_uint) -> c_int;
    }
    let from = CString::new(path.as_os_str().as_bytes())?;
    let to = CString::new(target.as_os_str().as_bytes())?;
    // 두 문자열은 호출이 끝날 때까지 살아 있고 끝에 널 문자가 있다.
    if unsafe { renamex_np(from.as_ptr(), to.as_ptr(), RENAME_EXCL) } == 0 {
        Ok(())
    } else {
        Err(std::io::Error::last_os_error())
    }
}

#[cfg(not(target_os = "macos"))]
fn rename_exclusive(path: &Path, target: &Path) -> std::io::Result<()> {
    if target.try_exists()? { return Err(std::io::ErrorKind::AlreadyExists.into()); }
    fs::rename(path, target)
}

/// 다른 폴더로 옮긴다. 같은 이름이 있으면 거절한다. 다른 디스크면 복사한 뒤 원래 파일을 지운다.
pub fn move_into(path: &Path, folder: &Path) -> FileResult<PathBuf> {
    let name = path.file_name().ok_or("파일 이름을 알 수 없습니다")?;
    let target = folder.join(name);
    if target == path {
        return Ok(target);
    }
    if target.exists() {
        return Err(format!("{}에 같은 이름의 파일이 있습니다", folder.display()));
    }
    platform::move_file(path, &target)?;
    Ok(target)
}

/// 휴지통에서 원래 자리로 되돌린다. 원래 자리에 같은 이름이 생겼거나 폴더가 없으면 거절한다.
pub fn restore(trashed: &Path, original: &Path) -> FileResult<()> {
    if !trashed.exists() {
        return Err("휴지통에서 이미 지워졌습니다".into());
    }
    if original.exists() {
        return Err("원래 자리에 같은 이름의 파일이 있습니다".into());
    }
    if !original.parent().is_some_and(Path::exists) {
        return Err("원래 폴더가 없습니다".into());
    }
    rename_exclusive(trashed, original).map_err(|e| format!("되돌리지 못했습니다: {e}"))
}

/// 휴지통 안의 파일을 영구 삭제한다. 휴지통 밖 경로는 지우지 않는다.
pub fn delete_from_trash(trashed: &Path) -> FileResult<()> {
    if !in_trash(trashed) {
        return Err("휴지통 밖의 파일은 영구 삭제하지 않습니다".into());
    }
    match fs::remove_file(trashed) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("영구 삭제하지 못했습니다: {e}")),
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use super::FileResult;
    use objc2::rc::Retained;
    use objc2::runtime::Bool;
    use objc2_foundation::{NSData, NSFileManager, NSString, NSURL, NSURLBookmarkCreationOptions, NSURLBookmarkResolutionOptions};
    use std::path::{Path, PathBuf};

    fn url(path: &Path) -> Retained<NSURL> {
        NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()))
    }

    fn path_of(url: &NSURL) -> Option<PathBuf> {
        url.path().map(|p| PathBuf::from(p.to_string()))
    }

    pub fn bookmark(path: &Path) -> FileResult<Vec<u8>> {
        let data = url(path)
            .bookmarkDataWithOptions_includingResourceValuesForKeys_relativeToURL_error(
                NSURLBookmarkCreationOptions::empty(),
                None,
                None,
            )
            .map_err(|e| format!("폴더 북마크를 만들지 못했습니다: {}", e.localizedDescription()))?;
        Ok(data.to_vec())
    }

    /// 북마크를 풀어 지금 경로와, 오래됐으면 새 북마크를 돌려준다.
    pub fn resolve(bytes: &[u8]) -> FileResult<(PathBuf, Option<Vec<u8>>)> {
        let data = NSData::with_bytes(bytes);
        let mut stale = Bool::NO;
        let resolved = unsafe {
            NSURL::URLByResolvingBookmarkData_options_relativeToURL_bookmarkDataIsStale_error(
                &data,
                NSURLBookmarkResolutionOptions::WithoutUI | NSURLBookmarkResolutionOptions::WithoutMounting,
                None,
                &mut stale,
            )
        }
        .map_err(|_| "폴더를 찾을 수 없습니다".to_string())?;
        let path = path_of(&resolved).ok_or("폴더를 찾을 수 없습니다")?;
        let refreshed = if stale.as_bool() { bookmark(&path).ok() } else { None };
        Ok((path, refreshed))
    }

    pub fn move_file(path: &Path, target: &Path) -> FileResult<()> {
        NSFileManager::defaultManager().moveItemAtURL_toURL_error(&url(path), &url(target))
            .map_err(|e| format!("옮기지 못했습니다: {}", e.localizedDescription()))
    }

    /// Finder 휴지통으로 옮기고 휴지통 안 위치를 돌려준다.
    pub fn trash(path: &Path) -> FileResult<PathBuf> {
        let manager = NSFileManager::defaultManager();
        let mut resulting: Option<Retained<NSURL>> = None;
        manager
            .trashItemAtURL_resultingItemURL_error(&url(path), Some(&mut resulting))
            .map_err(|e| format!("휴지통으로 옮기지 못했습니다: {}", e.localizedDescription()))?;
        resulting.as_deref().and_then(path_of).ok_or_else(|| "휴지통 안 위치를 알 수 없습니다".into())
    }
}

#[cfg(not(target_os = "macos"))]
mod platform {
    // Windows는 아직 연결하지 않았다. 북마크 대신 경로를 그대로 저장한다.
    use super::FileResult;
    use std::path::{Path, PathBuf};

    pub fn bookmark(path: &Path) -> FileResult<Vec<u8>> {
        Ok(path.to_string_lossy().as_bytes().to_vec())
    }

    pub fn resolve(bytes: &[u8]) -> FileResult<(PathBuf, Option<Vec<u8>>)> {
        Ok((PathBuf::from(String::from_utf8_lossy(bytes).into_owned()), None))
    }

    pub fn move_file(path: &Path, target: &Path) -> FileResult<()> {
        use std::fs;
        if fs::rename(path, target).is_ok() {
            return Ok(());
        }
        fs::copy(path, target).map_err(|e| format!("옮기지 못했습니다: {e}"))?;
        if let Err(e) = fs::remove_file(path) {
            // 복사본은 남았고 원본도 남았다. 원본을 지우지 못한 사실을 알린다.
            let _ = fs::remove_file(target);
            return Err(format!("원래 파일을 지우지 못해 옮기기를 취소했습니다: {e}"));
        }
        Ok(())
    }

    pub fn trash(_path: &Path) -> FileResult<PathBuf> {
        Err("이 운영체제의 휴지통은 아직 지원하지 않습니다".into())
    }
}

pub use platform::{bookmark, resolve, trash};

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("stillfold-files-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn trash_paths() {
        assert!(in_trash(Path::new("/Users/me/.Trash/a.jpg")));
        assert!(in_trash(Path::new("/Volumes/Card/.Trashes/501/a.jpg")));
        assert!(!in_trash(Path::new("/Users/me/Pictures/Trash photos/a.jpg")));
    }

    #[test]
    fn rename_rules() {
        let dir = temp_dir("rename");
        let a = dir.join("a.jpg");
        fs::write(&a, b"a").unwrap();
        fs::write(dir.join("b.jpg"), b"b").unwrap();
        assert!(rename(&a, "b.jpg").is_err(), "같은 이름은 덮어쓰지 않음");
        assert_eq!(fs::read(dir.join("b.jpg")).unwrap(), b"b");
        assert!(rename(&a, "../x.jpg").is_err(), "경로 구분자 거절");
        assert!(rename(&a, "  ").is_err(), "빈 이름 거절");
        assert!(rename(&a, ".hidden").is_err(), "숨김 이름 거절");
        let renamed = rename(&a, " 새 이름.jpg ").unwrap();
        assert_eq!(renamed, dir.join("새 이름.jpg"));
        assert_eq!(fs::read(&renamed).unwrap(), b"a");
        fs::remove_dir_all(dir).unwrap();
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn rename_case_preserves_distinct_files() {
        let dir = temp_dir("case");
        let a = dir.join("a.jpg");
        let upper = dir.join("A.jpg");
        fs::write(&a, b"first").unwrap();
        if upper.exists() {
            rename(&a, "A.jpg").unwrap();
            assert_eq!(fs::read(&upper).unwrap(), b"first");
            assert_eq!(fs::read_dir(&dir).unwrap().next().unwrap().unwrap().file_name(), "A.jpg");
        } else {
            fs::write(&upper, b"second").unwrap();
            assert!(rename(&a, "A.jpg").is_err());
            assert_eq!(fs::read(&a).unwrap(), b"first");
            assert_eq!(fs::read(&upper).unwrap(), b"second");
        }
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn move_and_restore_rules() {
        let dir = temp_dir("move");
        let from = dir.join("from");
        let to = dir.join("to");
        fs::create_dir_all(&from).unwrap();
        fs::create_dir_all(&to).unwrap();
        fs::write(from.join("a.jpg"), b"a").unwrap();
        fs::write(to.join("a.jpg"), b"other").unwrap();
        assert!(move_into(&from.join("a.jpg"), &to).is_err(), "같은 이름이 있으면 거절");
        assert_eq!(fs::read(to.join("a.jpg")).unwrap(), b"other");
        fs::remove_file(to.join("a.jpg")).unwrap();
        let moved = move_into(&from.join("a.jpg"), &to).unwrap();
        assert_eq!(moved, to.join("a.jpg"));
        assert!(!from.join("a.jpg").exists());

        // 되돌리기: 원래 자리가 차 있거나 휴지통에서 지워졌으면 거절
        fs::write(from.join("a.jpg"), b"new").unwrap();
        assert!(restore(&moved, &from.join("a.jpg")).is_err());
        assert!(restore(&dir.join("gone.jpg"), &from.join("gone.jpg")).is_err());
        assert!(delete_from_trash(&moved).is_err(), "휴지통 밖은 영구 삭제하지 않음");
        assert!(moved.exists());
        fs::remove_dir_all(dir).unwrap();
    }
}
