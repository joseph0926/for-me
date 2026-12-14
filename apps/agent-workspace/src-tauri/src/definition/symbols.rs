//! 코드 조각을 만들 때 추린 선언 수와 관계없이, 누른 이름 하나의 선언을 찾는다.
use std::path::{Component, Path, PathBuf};

pub fn has_word(line: &str, name: &str) -> bool {
    line.split(|c: char| !c.is_alphanumeric() && !matches!(c, '_' | '$'))
        .any(|word| word == name)
}

fn indent(line: &str) -> usize {
    line.len() - line.trim_start().len()
}

fn declares(text: &str, name: &str) -> bool {
    const MODIFIERS: &[&str] = &[
        "export",
        "default",
        "pub",
        "pub(crate)",
        "async",
        "private",
        "public",
        "protected",
        "internal",
        "unsafe",
        "final",
        "open",
        "suspend",
    ];
    const DECLARATIONS: &[&str] = &[
        "function",
        "function*",
        "fn",
        "fun",
        "func",
        "def",
        "class",
        "type",
        "interface",
        "struct",
        "enum",
        "trait",
        "mod",
        "object",
        "static",
    ];
    let mut words = text
        .split_whitespace()
        .skip_while(|word| MODIFIERS.contains(word));
    let Some(keyword) = words.next() else {
        return false;
    };
    let variable = matches!(keyword, "var" | "val" | "let" | "const");
    if !variable && !DECLARATIONS.contains(&keyword) {
        return text.strip_prefix(name).is_some_and(|tail| {
            let rest = tail.trim_start();
            rest.starts_with(":=")
                || (rest.starts_with('=') && !rest.starts_with("==") && !rest.starts_with("=>"))
        });
    }
    let mut binding = words.next().unwrap_or("");
    if binding == "mut" {
        binding = words.next().unwrap_or("");
    }
    if variable && binding.starts_with(['[', '{']) {
        return text
            .split_once('=')
            .is_some_and(|(left, _)| has_word(left, name));
    }
    binding.strip_prefix(name).is_some_and(|tail| {
        tail.is_empty() || tail.starts_with(['(', '<', ':', '=', '{', ';', ','])
    })
}

fn parameter(text: &str, name: &str) -> bool {
    let Some((prefix, rest)) = text.split_once('(') else {
        return false;
    };
    let Some((params, after)) = rest.split_once(')') else {
        return false;
    };
    if !(prefix
        .split_whitespace()
        .any(|s| matches!(s, "function" | "fn" | "def" | "fun" | "func"))
        || after.trim_start().starts_with("=>"))
    {
        return false;
    }
    params.split(',').any(|part| {
        let left = part.split([':', '=']).next().unwrap_or("");
        has_word(left, name)
    })
}

pub fn local(lines: &[&str], at: usize, name: &str) -> Option<usize> {
    // 바깥 블록으로 나올 때마다 이미 벗어난 블록 안의 동명 선언은 건너뛴다.
    let mut depth = indent(lines[at]);
    for index in (0..=at).rev() {
        let line = lines[index];
        let text = line.trim_start();
        if text.is_empty() || text.starts_with("//") || text.starts_with('#') {
            continue;
        }
        let width = indent(line);
        if width <= depth
            && has_word(text, name)
            && (declares(text, name) || ((width < depth || at == index) && parameter(text, name)))
        {
            return Some(index);
        }
        depth = depth.min(width);
    }
    // 뒤에서 선언한 함수 또는 타입도 쓸 수 있다. 다른 함수 안의 지역 변수는 가져오지 않는다.
    lines
        .iter()
        .position(|line| indent(line) == 0 && has_word(line, name) && declares(line, name))
}

pub struct Import {
    pub files: Vec<PathBuf>,
    pub original: String,
}

fn relative(base: &Path, module: &str) -> Option<PathBuf> {
    let mut file = base.to_path_buf();
    for part in Path::new(module).components() {
        match part {
            Component::ParentDir => {
                if !file.pop() {
                    return None;
                }
            }
            Component::Normal(name) => file.push(name),
            Component::CurDir => {}
            _ => return None,
        }
    }
    Some(file)
}

fn original_name(list: &str, name: &str) -> Option<String> {
    for item in list.split(',') {
        let item = item.trim().strip_prefix("type ").unwrap_or(item.trim());
        let (original, alias) = item.split_once(" as ").unwrap_or((item, item));
        if alias.trim() == name {
            return Some(original.trim().to_owned());
        }
    }
    None
}

fn script_import(file: &Path, statement: &str, name: &str) -> Option<Import> {
    let (names, from) = statement.split_once(" from ")?;
    let module = from.trim().trim_end_matches(';').trim_matches(['"', '\'']);
    if !(module.starts_with("./") || module.starts_with("../")) {
        return None;
    }
    let original = if let Some((default, list)) = names.split_once('{') {
        if default.trim().trim_end_matches(',') == name {
            "default".to_owned()
        } else {
            original_name(list.split_once('}')?.0, name)?
        }
    } else if names.trim() == name {
        "default".to_owned()
    } else {
        return None;
    };
    let base = relative(file.parent()?, module)?;
    let mut files = Vec::new();
    if base.extension().is_some() {
        files.push(base.clone());
        if base.extension()?.to_str()? == "js" {
            files.push(base.with_extension("ts"));
            files.push(base.with_extension("tsx"));
        }
    } else {
        for stem in [base.clone(), base.join("index")] {
            for ext in ["ts", "tsx", "js", "jsx", "mjs", "cjs"] {
                files.push(stem.with_extension(ext));
            }
        }
    }
    Some(Import { files, original })
}

fn rust_import(file: &Path, statement: &str, usage: &str, name: &str) -> Option<Import> {
    let path = statement.strip_prefix("use crate::")?.trim_end_matches(';');
    let (module, list) = path.rsplit_once("::")?;
    let items = list.trim_matches(['{', '}']);
    let original = if items.split(',').any(|s| s.trim() == "self")
        && usage.contains(&format!("{module}::{name}"))
    {
        name.to_owned()
    } else {
        original_name(items, name)?
    };
    let root = file.ancestors().find(|dir| dir.ends_with("src"))?;
    let base = root.join(module.replace("::", "/"));
    Some(Import {
        files: vec![base.with_extension("rs"), base.join("mod.rs")],
        original,
    })
}

pub fn imported(file: &Path, lines: &[&str], at: usize, name: &str) -> Option<Import> {
    let ext = file.extension()?.to_str()?;
    for (i, line) in lines.iter().enumerate() {
        let text = line.trim();
        if ext == "rs" {
            if let Some(found) = rust_import(file, text, lines[at], name) {
                return Some(found);
            }
        } else if ext == "py" {
            if let Some((module, list)) = text
                .strip_prefix("from ")
                .and_then(|s| s.split_once(" import "))
                && let Some(original) = original_name(list, name)
            {
                let module_name = module.trim_start_matches('.');
                let mut folder = file.parent()?;
                for _ in 1..module.len() - module_name.len() {
                    folder = folder.parent()?;
                }
                let base = folder.join(module_name.replace('.', "/"));
                return Some(Import {
                    files: vec![base.with_extension("py"), base.join("__init__.py")],
                    original,
                });
            }
        } else if let Some(start) = text.strip_prefix("import ") {
            let mut statement = start.to_owned();
            if start.contains('{') && !start.contains('}') {
                for next in lines.iter().skip(i + 1).take(40) {
                    statement.push(' ');
                    statement.push_str(next.trim());
                    if next.contains('}') {
                        break;
                    }
                }
            }
            if let Some(found) = script_import(file, &statement, name) {
                return Some(found);
            }
        }
    }
    None
}

pub fn exported(file: &Path, source: &str, name: &str) -> Option<usize> {
    source.lines().position(|line| {
        if name == "default" {
            return line.starts_with("export default ");
        }
        (matches!(file.extension().and_then(|s| s.to_str()), Some("py" | "rs"))
            || line.starts_with("export "))
            && has_word(line, name)
            && declares(line, name)
    })
}
