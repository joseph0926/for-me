//! 창에서는 읽을거리 번호와 이미 보이는 줄의 이름만 받는다. 파일 경로는 저장된 기록에서 찾는다.
mod symbols;
use crate::notes;
use serde::Serialize;
use std::{
    fs,
    io::Read,
    os::unix::fs::MetadataExt,
    path::{Component, Path},
};

const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;
const MAX_LINES: usize = 60;
const MAX_BYTES: usize = 32 * 1024;

#[derive(serde::Deserialize)]
pub struct Selection {
    pub line: usize,
    pub name: String,
}

#[derive(Serialize)]
pub struct Definition {
    pub file: String,
    pub line: usize,
    #[serde(flatten)]
    pub snippet: Snippet,
}

#[derive(Serialize)]
pub struct Snippet {
    pub lines: Vec<String>,
    pub truncated: bool,
}

fn saved_line<'a>(note: &'a serde_json::Value, selection: &Selection) -> Option<&'a str> {
    if let Some(start) = note["startLine"].as_u64()
        && let Some(index) = selection.line.checked_sub(start as usize)
        && let Some(text) = note["code"].get(index).and_then(|v| v.as_str())
    {
        return Some(text);
    }
    note["outside"].as_array()?.iter().find(|item| {
        item["line"] == selection.line
            && item["names"]
                .as_array()
                .is_some_and(|names| names.iter().any(|n| n == &selection.name))
    })?["text"]
        .as_str()
}

pub fn load(dir: &Path, id: &str, trail: &[Selection]) -> Option<Definition> {
    if trail.len() > 8 {
        return None;
    }
    let records = notes::load(dir).ok()?;
    let note = records.iter().rev().find(|note| note["id"] == id)?;
    let repo = Path::new(note["repo"].as_str()?);
    let mut file = Path::new(note["file"].as_str()?).to_path_buf();
    let mut source = read_source(repo, &file)?;
    let mut result: Option<Definition> = None;

    // 다음 단계에서도 화면이 임의의 파일을 지정하지 못하게 앞서 보여 준 코드에서만 이어 간다.
    for selection in trail {
        let name = &selection.name;
        if name.is_empty()
            || name.len() > 256
            || !name
                .chars()
                .all(|c| c.is_alphanumeric() || matches!(c, '_' | '$'))
        {
            return None;
        }
        let saved = match &result {
            Some(previous) => previous
                .snippet
                .lines
                .get(selection.line.checked_sub(previous.line)?)?
                .as_str(),
            None => saved_line(note, selection)?,
        };
        if !symbols::has_word(saved, name) {
            return None;
        }
        let lines: Vec<_> = source.lines().collect();
        let mut at = selection.line.checked_sub(1)?;
        if lines.get(at).map(|line| line.trim()) != Some(saved.trim()) {
            // 줄이 이동한 지난 기록은 같은 문장이 하나뿐일 때만 연결한다.
            let mut matches = lines
                .iter()
                .enumerate()
                .filter(|(_, line)| line.trim() == saved.trim());
            at = matches.next()?.0;
            if matches.next().is_some() {
                return None;
            }
        }
        let index = if let Some(local) = symbols::local(&lines, at, name) {
            local
        } else if let Some(import) = symbols::imported(&file, &lines, at, name) {
            let (path, code) = import
                .files
                .into_iter()
                .find_map(|path| read_source(repo, &path).map(|code| (path, code)))?;
            let found = symbols::exported(&path, &code, &import.original)?;
            file = path;
            source = code;
            found
        } else if result.is_none() {
            // 매개변수 등 기록할 때만 찾은 이름은 그 선언을 다시 확인한다.
            let hint = note["outside"].as_array()?.iter().find(|item| {
                item["names"]
                    .as_array()
                    .is_some_and(|names| names.iter().any(|n| n == name))
            })?;
            let index = (hint["line"].as_u64()? as usize).checked_sub(1)?;
            if lines.get(index)?.trim() != hint["text"].as_str()?.trim() {
                return None;
            }
            index
        } else {
            return None;
        };
        result = Some(Definition {
            file: file.to_str()?.to_owned(),
            line: index + 1,
            snippet: checked_excerpt(&source, index)?,
        });
    }
    result
}

fn checked_excerpt(source: &str, index: usize) -> Option<Snippet> {
    let mut lines = source.lines().skip(index);
    let first = lines.next()?;
    if first.len() > MAX_BYTES {
        return None;
    }
    let result = excerpt(first, lines);
    // 기록할 때 검사한 적 없는 본문에 인증 정보가 보이면 저장된 한 줄만 쓴다.
    for line in &result.lines {
        let lower = line.to_ascii_lowercase();
        if symbols::has_word(&lower, "secret")
            || [
                "private key-----",
                "bearer ",
                "password",
                "api_key",
                "apikey",
                "api-key",
                "access_token",
                "accesstoken",
                "access-token",
                "github_pat_",
                "ghp_",
                "sk-",
            ]
            .iter()
            .any(|marker| lower.contains(marker))
        {
            return None;
        }
    }
    Some(result)
}

fn read_source(repo: &Path, file: &Path) -> Option<String> {
    let extension = file.extension()?.to_str()?.to_ascii_lowercase();
    const CODE_EXTENSIONS: &[&str] = &[
        "c", "cc", "cjs", "cpp", "cs", "css", "go", "h", "html", "java", "js", "jsx", "kt", "kts",
        "mjs", "py", "rb", "rs", "scss", "sh", "sql", "swift", "ts", "tsx", "vue",
    ];
    if !CODE_EXTENSIONS.contains(&extension.as_str())
        || !repo.is_absolute()
        || repo
            .components()
            .any(|part| part.as_os_str().to_string_lossy().starts_with('.'))
        || !repo.join(".git").exists()
        || file.components().any(|part| {
            let Component::Normal(name) = part else {
                return true;
            };
            let name = name.to_string_lossy().to_ascii_lowercase();
            name.starts_with('.')
                || matches!(name.as_str(), "node_modules" | "target" | "build" | "dist")
                || ["secret", "credential", "private_key", "private-key"]
                    .iter()
                    .any(|s| name.contains(s))
        })
    {
        return None;
    }
    let path = repo.join(file);
    if path.canonicalize().ok()? != path {
        return None;
    }
    let before = fs::symlink_metadata(&path).ok()?;
    if !before.is_file() || before.nlink() != 1 || before.len() > MAX_FILE_BYTES {
        return None;
    }
    let handle = fs::File::open(path).ok()?;
    let opened = handle.metadata().ok()?;
    if opened.dev() != before.dev() || opened.ino() != before.ino() || opened.nlink() != 1 {
        return None;
    }
    let mut text = String::new();
    handle
        .take(MAX_FILE_BYTES + 1)
        .read_to_string(&mut text)
        .ok()?;
    (text.len() <= MAX_FILE_BYTES as usize && !text.contains('\0')).then_some(text)
}

// 들여쓰기가 깊어진 본문과 같은 깊이의 닫는 줄까지만 보여 준다.
// 괄호가 문자열이나 주석에 있는 경우에도 그 뒤의 다른 함수를 끌어오지 않는다.
fn excerpt<'a>(first: &'a str, rest: impl Iterator<Item = &'a str>) -> Snippet {
    let indent = first.len() - first.trim_start().len();
    let mut lines = vec![first.to_owned()];
    let mut bytes = first.len();
    let mut truncated = false;
    if first.trim_end().ends_with(['{', '[', '(', ':']) {
        for line in rest {
            let content = line.trim_start();
            let width = line.len() - content.len();
            let closing = width == indent && content.starts_with(['}', ']', ')']);
            if !content.is_empty() && width <= indent && !closing {
                break;
            }
            bytes += line.len();
            if lines.len() == MAX_LINES || bytes > MAX_BYTES {
                truncated = true;
                break;
            }
            lines.push(line.to_owned());
            if closing {
                break;
            }
        }
    }
    while lines.last().is_some_and(|line| line.trim().is_empty()) {
        lines.pop();
    }
    Snippet { lines, truncated }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 정의의_마지막_줄과_초과를_구분한다() {
        let body = std::iter::repeat_n("  step();", 58);
        let exact = excerpt("fn f() {", body.clone().chain(["}"]));
        assert_eq!(exact.lines.len(), 60);
        assert!(!exact.truncated);
        let over = excerpt("fn f() {", body.chain(["  more();", "}"]));
        assert_eq!(over.lines.len(), 60);
        assert!(over.truncated);
        let python = excerpt("def f():", ["  return 1", "", "next()"].into_iter());
        assert_eq!(python.lines, ["def f():", "  return 1"]);
    }
}
