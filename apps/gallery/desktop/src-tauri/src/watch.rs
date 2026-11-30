use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::Duration;
use tauri::Emitter;

pub struct FolderWatch {
    watcher: Result<RecommendedWatcher, notify::Error>,
    paths: HashSet<PathBuf>,
}

impl FolderWatch {
    pub fn new(app: tauri::AppHandle) -> Self {
        let (tx, rx) = mpsc::channel();
        let watcher = notify::recommended_watcher(move |event: notify::Result<Event>| {
            if !matches!(event, Ok(Event { kind: EventKind::Access(_), .. })) {
                let _ = tx.send(());
            }
        });
        std::thread::spawn(move || {
            while rx.recv().is_ok() {
                while rx.recv_timeout(Duration::from_millis(400)).is_ok() {}
                let _ = app.emit("library-changed", ());
            }
        });
        Self { watcher, paths: HashSet::new() }
    }

    pub fn add(&mut self, path: &Path) -> Result<(), String> {
        if self.paths.contains(path) { return Ok(()); }
        self.watcher.as_mut().map_err(|e| e.to_string())?
            .watch(path, RecursiveMode::Recursive)
            .map_err(|e| format!("폴더 변경을 감지할 수 없습니다: {e}"))?;
        self.paths.insert(path.to_owned());
        Ok(())
    }

    pub fn retain(&mut self, roots: &HashMap<String, PathBuf>) {
        self.paths.retain(|path| {
            if roots.values().any(|root| root == path) { return true; }
            if let Ok(watcher) = &mut self.watcher { let _ = watcher.unwatch(path); }
            false
        });
    }
}
