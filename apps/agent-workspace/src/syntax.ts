// 코드 한 줄을 색을 달리할 조각으로 나눈다.
// 읽을거리는 파일 중간의 10~20줄이라 여러 줄에 걸친 주석과 문자열이 어디서 시작했는지 알 수 없다. 그래서 줄 안에서 닫히는 것만 본다.

export type TokenKind = "plain" | "comment" | "string" | "number" | "keyword" | "call" | "type";
export type Token = { kind: TokenKind; text: string; reference?: boolean };

type Language = {
  lineComment: "//" | "#" | null;
  blockComment: boolean;
  quotes: string[];
  keywords: Set<string>;
};

const words = (list: string) => new Set(list.split(" "));

const script: Language = {
  lineComment: "//",
  blockComment: true,
  quotes: ['"', "'", "`"],
  keywords: words(
    "const let var function return if else for while do switch case break continue new delete typeof instanceof in of " +
      "class extends super this import export from default as async await try catch finally throw yield void null " +
      "undefined true false type interface enum implements readonly keyof satisfies static get set",
  ),
};

const rust: Language = {
  lineComment: "//",
  blockComment: true,
  // 작은따옴표는 수명 표기('a)에도 쓰여 문자열로 보지 않는다.
  quotes: ['"'],
  keywords: words(
    "fn let mut pub use mod struct enum impl trait for in if else match while loop return break continue const static " +
      "ref self Self super crate as where move async await dyn unsafe type true false",
  ),
};

const python: Language = {
  lineComment: "#",
  blockComment: false,
  quotes: ['"', "'"],
  keywords: words(
    "def class return if elif else for while in not and or is import from as with try except finally raise lambda " +
      "yield pass break continue global nonlocal None True False async await del assert",
  ),
};

const shell: Language = {
  lineComment: "#",
  blockComment: false,
  quotes: ['"', "'"],
  keywords: words("if then else elif fi for in do done while case esac function return local export"),
};

const braces: Language = {
  lineComment: "//",
  blockComment: true,
  quotes: ['"', "'"],
  keywords: words(
    "func fun var let val package import class struct interface enum return if else for while switch case default " +
      "break continue defer range type nil null true false this self guard override private public protected internal " +
      "static final try catch throw throws new when is as in",
  ),
};

const stylesheet: Language = { lineComment: null, blockComment: true, quotes: ['"', "'"], keywords: new Set() };
const data: Language = { lineComment: "#", blockComment: false, quotes: ['"', "'"], keywords: words("true false null") };
const json: Language = { ...data, lineComment: null };

const languages: Record<string, Language> = {
  ts: script, tsx: script, mts: script, cts: script, js: script, jsx: script, mjs: script, cjs: script,
  rs: rust,
  vue: script, cc: braces, rb: python,
  py: python,
  sh: shell, zsh: shell, bash: shell,
  swift: braces, kt: braces, kts: braces, java: braces, go: braces, c: braces, h: braces, cpp: braces, cs: braces,
  css: stylesheet, scss: stylesheet,
  json,
  toml: data, yml: data, yaml: data,
};

// 뒤에 무엇이 오느냐에 따라 이름으로도 쓰이는 낱말. `row.type`, `{ type: "gap" }`, `const from = 1`은 키워드가 아니다.
const contextual = new Set(["type", "from", "as", "of", "get", "set", "static", "readonly"]);
const startsOperand = /^\s+[\w$"'`{[*]/;

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function scanner(language: Language): RegExp {
  const comments: string[] = [];
  // 셸의 `$#`와 `${#list}`를 주석으로 보지 않게 `#`는 줄 처음이나 빈칸 뒤에서만 주석을 연다.
  if (language.lineComment === "#") comments.push("(?<=^|\\s)#.*");
  if (language.lineComment === "//") comments.push("//.*");
  if (language.blockComment) comments.push("/\\*.*?(?:\\*/|$)");
  const strings = language.quotes.map((quote) => {
    const q = escapeRegExp(quote);
    return `${q}(?:\\\\.|[^${q}\\\\])*(?:${q}|$)`;
  });
  const parts = [
    comments.length > 0 ? `(?<comment>${comments.join("|")})` : null,
    strings.length > 0 ? `(?<string>${strings.join("|")})` : null,
    "(?<number>\\b\\d(?:\\w|\\.(?=\\d))*)",
    "(?<word>[\\p{L}_$][\\p{L}\\p{N}_$]*)",
  ];
  return new RegExp(parts.filter((part) => part !== null).join("|"), "gu");
}

const scanners = new Map<Language, RegExp>();

function wordKind(word: string, before: string, after: string, language: Language): TokenKind {
  const isMember = before.endsWith(".");
  if (!isMember && language.keywords.has(word) && (!contextual.has(word) || startsOperand.test(after))) return "keyword";
  if (/^[A-Z][A-Za-z0-9]*[a-z]/.test(word)) return "type";
  if (/^!?\(/.test(after)) return "call";
  return "plain";
}

/** 파일 확장자로 언어를 고른다. 모르는 확장자는 나누지 않고 한 조각으로 돌려준다. */
export function highlight(text: string, file: string, references = false): Token[] {
  const extension = file.slice(file.lastIndexOf(".") + 1).toLowerCase();
  const language = languages[extension];
  if (!language || text === "") return [{ kind: "plain", text }];

  // 주석 블록의 이어지는 줄(` * 설명`). 줄 처음의 곱셈보다 훨씬 흔하다.
  if (language.blockComment && /^\s*\*(?:\s|\/|$)/.test(text)) return [{ kind: "comment", text }];

  let pattern = scanners.get(language);
  if (!pattern) {
    pattern = scanner(language);
    scanners.set(language, pattern);
  }

  const tokens: Token[] = [];
  const push = (kind: TokenKind, piece: string) => {
    if (piece === "") return;
    const last = tokens.at(-1);
    if (last && !last.reference && last.kind === kind && kind === "plain") last.text += piece;
    else tokens.push({ kind, text: piece });
  };

  let end = 0;
  for (const match of text.matchAll(pattern)) {
    const groups = match.groups ?? {};
    push("plain", text.slice(end, match.index));
    end = match.index + match[0].length;
    if (groups.comment !== undefined) push("comment", match[0]);
    else if (groups.string !== undefined) push("string", match[0]);
    else if (groups.number !== undefined) push("number", match[0]);
    else {
      const before = text.slice(0, match.index);
      const after = text.slice(end);
      const kind = wordKind(match[0], before, after, language);
      const member = /(?:^|[^.])\.\s*$/.test(before);
      const key = /(?:^|[{,])\s*$/.test(before) && /^\s*:(?!:)/.test(after);
      if (references && kind !== "keyword" && !member && !key) {
        tokens.push({ kind, text: match[0], reference: true });
      } else push(kind, match[0]);
    }
  }
  push("plain", text.slice(end));
  return tokens;
}
