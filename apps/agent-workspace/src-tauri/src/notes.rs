//! 읽을거리 파일을 읽고 읽음 기록을 쓴다. 읽을거리는 `scripts/reading-notes.mjs`가 홈 폴더에 남긴다.
//! 이 앱은 읽을거리 파일을 고치지 않고, 읽음 기록(`reads.jsonl`)에만 덧붙인다.

use std::{
    fs,
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
    time::SystemTime,
};

use serde::{Deserialize, Serialize};
use serde_json::Value;

const NOTES_FILE: &str = "notes.jsonl";
const READS_FILE: &str = "reads.jsonl";

/// 식별자와 시각 문자열의 길이 한도. 읽을거리 ID는 36자 UUID이고 시각은 24자 ISO 문자열이다.
pub const MAX_TEXT_LEN: usize = 64;
/// 한 번 보는 시간으로 적는 가장 큰 값(하루). 창을 며칠 열어 둬도 기록은 계속 남도록 넘는 값은 이 값으로 적는다.
pub const MAX_VISIBLE_MS: u64 = 24 * 60 * 60 * 1000;

/// 기록 명령과 같은 규칙으로 데이터 폴더를 정한다.
pub fn data_dir() -> Result<PathBuf, String> {
    if let Some(dir) = std::env::var_os("AGENT_WORKSPACE_DIR").filter(|dir| !dir.is_empty()) {
        return Ok(PathBuf::from(dir));
    }
    std::env::var_os("HOME")
        .map(|home| PathBuf::from(home).join(".agent-workspace"))
        .ok_or_else(|| "홈 폴더를 알 수 없습니다.".to_string())
}

/// 한 줄이 깨져도 나머지 줄은 읽는다. 파일이 없으면 아직 남긴 것이 없는 것이다.
fn read_jsonl(path: &Path) -> Result<Vec<Value>, String> {
    let bytes = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(format!("{}을 읽을 수 없습니다: {error}", path.display())),
    };
    Ok(String::from_utf8_lossy(&bytes)
        .lines()
        .filter_map(|line| serde_json::from_str(line).ok())
        .collect())
}

/// 건너뜀 기록을 뺀 읽을거리만 돌려준다. 각 항목의 모양은 창(`src/notes.ts`)이 확인한다.
pub fn load(dir: &Path) -> Result<Vec<Value>, String> {
    let records = read_jsonl(&dir.join(NOTES_FILE))?;
    Ok(records
        .into_iter()
        .filter(|record| record.get("type").and_then(Value::as_str) == Some("note"))
        .collect())
}

/// 읽을거리 파일이 바뀌었는지 가르는 값. 내용을 다시 읽기 전에 싸게 비교한다.
fn stamp(dir: &Path) -> Option<(SystemTime, u64)> {
    let meta = fs::metadata(dir.join(NOTES_FILE)).ok()?;
    Some((meta.modified().ok()?, meta.len()))
}

/// 읽을거리 파일을 주기적으로 들여다보고 달라진 때를 알려 준다.
pub struct Watcher {
    stamp: Option<(SystemTime, u64)>,
    count: usize,
}

#[derive(Debug, PartialEq)]
pub struct Change {
    /// 읽을거리가 늘었는지. 건너뜀 기록만 붙었거나 파일이 줄었으면 거짓이다.
    pub added: bool,
}

impl Watcher {
    pub fn new(dir: &Path) -> Self {
        Self {
            stamp: stamp(dir),
            count: load(dir).map_or(0, |notes| notes.len()),
        }
    }

    /// 지난번 확인 뒤 파일이 바뀌었으면 무엇이 달라졌는지 돌려준다. 읽지 못하면 다음 확인에서 다시 본다.
    pub fn poll(&mut self, dir: &Path) -> Option<Change> {
        let now = stamp(dir);
        if now == self.stamp {
            return None;
        }
        let count = load(dir).ok()?.len();
        let added = count > self.count;
        self.stamp = now;
        self.count = count;
        Some(Change { added })
    }
}

/// 읽을거리 하나가 창에 보인 한 구간. 같은 `view_id`로 여러 번 오면 뒤의 값이 앞의 값을 대신한다.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct View {
    pub view_id: String,
    pub note_id: String,
    pub started_at: String,
    pub at: String,
    pub visible_ms: u64,
}

pub fn append_view(dir: &Path, view: &View) -> Result<(), String> {
    for (name, text) in [
        ("viewId", &view.view_id),
        ("noteId", &view.note_id),
        ("startedAt", &view.started_at),
        ("at", &view.at),
    ] {
        if text.is_empty() || text.len() > MAX_TEXT_LEN || text.chars().any(char::is_control) {
            return Err(format!("{name} 값을 기록할 수 없습니다."));
        }
    }
    let record = View {
        visible_ms: view.visible_ms.min(MAX_VISIBLE_MS),
        ..view.clone()
    };
    let line = serde_json::to_string(&record).map_err(|error| error.to_string())? + "\n";
    fs::create_dir_all(dir)
        .map_err(|error| format!("{}을 만들 수 없습니다: {error}", dir.display()))?;
    let path = dir.join(READS_FILE);
    fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .and_then(|mut file| file.write_all(line.as_bytes()))
        .map_err(|error| format!("{}에 쓸 수 없습니다: {error}", path.display()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    struct TempDir(PathBuf);

    impl TempDir {
        fn new() -> Self {
            static NEXT: AtomicU32 = AtomicU32::new(0);
            let name = format!(
                "agent-workspace-test-{}-{}",
                std::process::id(),
                NEXT.fetch_add(1, Ordering::Relaxed)
            );
            let path = std::env::temp_dir().join(name);
            fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn view(visible_ms: u64) -> View {
        View {
            view_id: "v1".into(),
            note_id: "n1".into(),
            started_at: "2026-12-13T05:00:00.000Z".into(),
            at: "2026-12-13T05:00:12.000Z".into(),
            visible_ms,
        }
    }

    #[test]
    fn 파일이_없으면_읽을거리가_없다() {
        let dir = TempDir::new();
        assert_eq!(load(&dir.0).unwrap(), Vec::<Value>::new());
        assert_eq!(Watcher::new(&dir.0).poll(&dir.0), None);
    }

    #[test]
    fn 깨진_줄과_건너뜀_기록을_빼고_나머지_읽을거리를_순서대로_읽는다() {
        let dir = TempDir::new();
        let mut bytes = Vec::new();
        bytes.extend_from_slice(b"{\"type\":\"note\",\"id\":\"a\"}\n");
        bytes.extend_from_slice(b"{\"type\":\"note\",\"id\":\n");
        bytes.extend_from_slice(b"{\"type\":\"skip\",\"id\":\"s\"}\n");
        bytes.extend_from_slice(&[0xff, 0xfe, b'\n']);
        bytes.extend_from_slice(b"\n{\"type\":\"note\",\"id\":\"b\"}");
        fs::write(dir.0.join(NOTES_FILE), bytes).unwrap();
        let ids: Vec<_> = load(&dir.0)
            .unwrap()
            .iter()
            .map(|note| note["id"].as_str().unwrap().to_string())
            .collect();
        assert_eq!(ids, ["a", "b"]);
    }

    fn append(dir: &Path, line: &str) {
        fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(dir.join(NOTES_FILE))
            .unwrap()
            .write_all(line.as_bytes())
            .unwrap();
    }

    #[test]
    fn 읽을거리가_늘어난_때와_다른_변화를_가른다() {
        let dir = TempDir::new();
        let mut watcher = Watcher::new(&dir.0);

        append(&dir.0, "{\"type\":\"note\",\"id\":\"a\"}\n");
        assert_eq!(watcher.poll(&dir.0), Some(Change { added: true }));
        assert_eq!(watcher.poll(&dir.0), None);

        append(&dir.0, "{\"type\":\"skip\",\"id\":\"s\"}\n");
        assert_eq!(watcher.poll(&dir.0), Some(Change { added: false }));

        append(
            &dir.0,
            "{\"type\":\"note\",\"id\":\"b\"}\n{\"type\":\"note\",\"id\":\"c\"}\n",
        );
        assert_eq!(watcher.poll(&dir.0), Some(Change { added: true }));

        fs::remove_file(dir.0.join(NOTES_FILE)).unwrap();
        assert_eq!(watcher.poll(&dir.0), Some(Change { added: false }));
        assert_eq!(watcher.poll(&dir.0), None);
    }

    #[test]
    fn 시작할_때_이미_있던_읽을거리는_새것으로_세지_않는다() {
        let dir = TempDir::new();
        append(&dir.0, "{\"type\":\"note\",\"id\":\"a\"}\n");
        let mut watcher = Watcher::new(&dir.0);
        assert_eq!(watcher.poll(&dir.0), None);
        append(&dir.0, "{\"type\":\"skip\",\"id\":\"s\"}\n");
        assert_eq!(watcher.poll(&dir.0), Some(Change { added: false }));
    }

    #[test]
    fn 읽음_기록은_없던_폴더에도_한_줄씩_덧붙는다() {
        let dir = TempDir::new();
        let data = dir.0.join("data");
        append_view(&data, &view(4_000)).unwrap();
        append_view(&data, &view(12_000)).unwrap();
        let text = fs::read_to_string(data.join(READS_FILE)).unwrap();
        let lines: Vec<Value> = text
            .lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect();
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0]["noteId"], "n1");
        assert_eq!(lines[0]["visibleMs"], 4_000);
        assert_eq!(lines[1]["visibleMs"], 12_000);
        assert_eq!(lines[1]["startedAt"], "2026-12-13T05:00:00.000Z");
    }

    #[test]
    fn 하루를_넘는_시간은_하루로_적고_잘못된_글자_값은_거절한다() {
        let dir = TempDir::new();
        append_view(&dir.0, &view(MAX_VISIBLE_MS)).unwrap();
        append_view(&dir.0, &view(MAX_VISIBLE_MS + 1)).unwrap();
        let longest = View {
            note_id: "n".repeat(MAX_TEXT_LEN),
            ..view(1)
        };
        append_view(&dir.0, &longest).unwrap();

        let too_long = View {
            note_id: "n".repeat(MAX_TEXT_LEN + 1),
            ..view(1)
        };
        assert!(append_view(&dir.0, &too_long).is_err());
        assert!(
            append_view(
                &dir.0,
                &View {
                    view_id: String::new(),
                    ..view(1)
                }
            )
            .is_err()
        );
        assert!(
            append_view(
                &dir.0,
                &View {
                    at: "a\nb".into(),
                    ..view(1)
                }
            )
            .is_err()
        );

        let text = fs::read_to_string(dir.0.join(READS_FILE)).unwrap();
        let lines: Vec<Value> = text
            .lines()
            .map(|line| serde_json::from_str(line).unwrap())
            .collect();
        assert_eq!(lines.len(), 3);
        assert_eq!(lines[0]["visibleMs"], MAX_VISIBLE_MS);
        assert_eq!(lines[1]["visibleMs"], MAX_VISIBLE_MS);
        assert_eq!(lines[2]["noteId"].as_str().unwrap().len(), MAX_TEXT_LEN);
    }

    #[test]
    fn 창이_보낸_읽음_기록은_정한_이름의_값만_받는다() {
        let json = r#"{"viewId":"v","noteId":"n","startedAt":"s","at":"a","visibleMs":10}"#;
        assert_eq!(serde_json::from_str::<View>(json).unwrap().visible_ms, 10);
        assert!(
            serde_json::from_str::<View>(
                r#"{"viewId":"v","noteId":"n","startedAt":"s","at":"a","visibleMs":-1}"#
            )
            .is_err()
        );
        assert!(
            serde_json::from_str::<View>(
                r#"{"viewId":"v","noteId":"n","startedAt":"s","at":"a","visibleMs":1,"path":"/x"}"#
            )
            .is_err()
        );
    }

    #[test]
    fn 저장된_선언_없이_같은_파일에서_가져온_함수까지_이어_읽는다() {
        use crate::definition::{Selection, load as lookup};
        let dir = TempDir::new();
        let repo = dir.0.canonicalize().unwrap();
        fs::create_dir(repo.join(".git")).unwrap();
        fs::create_dir(repo.join("ui")).unwrap();
        let source = repo.join("ui/demo.ts");
        let imported = repo.join("data.ts");
        let text = "import {\n  fetchItems as fetchList,\n} from '../data';\nshow();\nfunction show() {\n  fetchList();\n}\n";
        fs::write(&source, text).unwrap();
        fs::write(
            &imported,
            "export function fetchItems() {\n  return [];\n}\n",
        )
        .unwrap();
        let note = serde_json::json!({
            "id":"demo", "type":"note", "repo":repo, "file":"ui/demo.ts",
            "startLine":1, "code":["show();"]
        });
        append(&dir.0, &note.to_string());
        let select = |line, name: &str| Selection {
            line,
            name: name.into(),
        };
        let read = |trail: &[Selection]| lookup(&dir.0, "demo", trail);
        let first = read(&[select(1, "show")]).unwrap();
        assert_eq!(first.line, 5);
        let trail = [select(1, "show"), select(6, "fetchList")];
        let next = read(&trail).unwrap();
        assert_eq!(next.file, "data.ts");
        assert_eq!(
            next.snippet.lines,
            ["export function fetchItems() {", "  return [];", "}"]
        );
        assert!(read(&[select(1, "fetchList")]).is_none());
        assert!(read(&[select(1, "show"), select(2, "fetchList")]).is_none());
        fs::write(&source, text.replace("../data", "../../data")).unwrap();
        assert!(read(&trail).is_none());
        fs::write(&source, format!("{text}show();\n")).unwrap();
        assert!(read(&trail).is_none());
        assert_eq!(load(&dir.0).unwrap(), vec![note]);
    }

    #[test]
    fn 저장된_선언만_읽고_파일이_달라지면_열지_않는다() {
        let dir = TempDir::new();
        let repo = dir.0.canonicalize().unwrap();
        fs::create_dir(repo.join(".git")).unwrap();
        let source = repo.join("demo.mjs");
        let body = "function run() {\n  if (ok) {\n    next();\n  }\n}\nfunction other() {}";
        fs::write(&source, body).unwrap();
        let note = serde_json::json!({
            "id":"demo", "type":"note", "repo":repo, "file":"demo.mjs",
            "outside":[{"line":1, "names":["run"], "text":"function run() {"}]
        });
        append(&dir.0, &note.to_string());
        let select = |line| {
            [crate::definition::Selection {
                line,
                name: "run".into(),
            }]
        };
        let read = || crate::definition::load(&dir.0, "demo", &select(1));
        let found = read().unwrap();
        assert_eq!(
            found.snippet.lines,
            ["function run() {", "  if (ok) {", "    next();", "  }", "}"]
        );
        assert!(!found.snippet.truncated);
        assert!(crate::definition::load(&dir.0, "demo", &select(6)).is_none());
        assert!(crate::definition::load(&dir.0, "missing", &select(1)).is_none());
        fs::write(&source, "function run() {\n  return password;\n}").unwrap();
        assert!(read().is_none());
        fs::write(&source, "function renamed() {}").unwrap();
        assert!(read().is_none());
        fs::rename(&source, repo.join("moved.mjs")).unwrap();
        assert!(read().is_none());
        fs::write(repo.join("moved.mjs"), body).unwrap();
        std::os::unix::fs::symlink("moved.mjs", &source).unwrap();
        assert!(read().is_none());
        assert_eq!(load(&dir.0).unwrap(), vec![note]);
    }
}
