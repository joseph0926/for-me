import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { loadDefinition, type Definition, type Selection } from "./backend.ts";
import { fileName, nameParts, type CodeRow, type Note, type OutsideLine } from "./notes.ts";
import { highlight } from "./syntax.ts";

type Peek = {
  anchor: HTMLElement;
  trail: Selection[];
  saved?: OutsideLine;
  previous?: Peek;
  result?: Definition | null;
};
type Reference = (name: string, line: number) => ReactNode;

export function CodeBlock({ note, rows }: { note: Note; rows: CodeRow[] }) {
  const [peek, setPeek] = useState<Peek | null>(null);
  const declarations = new Map<string, OutsideLine>();
  let digits = 1;
  for (const row of rows) {
    if (row.type === "gap") continue;
    digits = Math.max(digits, String(row.line).length);
    if (row.type === "outside") {
      for (const name of row.names) declarations.set(name, row);
    }
  }
  const open = (element: HTMLElement, selection: Selection, previous?: Peek) => {
    const target: Peek = {
      anchor: previous?.anchor ?? element,
      trail: [...(previous?.trail ?? []), selection],
      saved: previous ? undefined : declarations.get(selection.name),
      previous,
    };
    setPeek(target);
    const finish = (result: Definition | null) => {
      // 다른 이름을 열거나 닫은 뒤 도착한 결과는 버린다.
      setPeek((current) => current === target ? { ...target, result } : current);
    };
    loadDefinition(note.id, target.trail).then(finish, () => finish(null));
  };

  const reference = (previous?: Peek): Reference => (name, line) => {
    if (previous && previous.trail.length >= 8) return name;
    const activate = (element: HTMLElement) => open(element, { name, line }, previous);
    return (
      <span
        role="button"
        tabIndex={0}
        className="reference"
        data-current={!previous && peek?.trail[0].name === name}
        aria-haspopup="dialog"
        aria-label={name + " 정의 보기"}
        title="⌘ + 클릭으로 정의 보기"
        onClick={(event) => {
          if (event.metaKey || event.detail === 0) activate(event.currentTarget);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          activate(event.currentTarget);
        }}
      >{name}</span>
    );
  };
  const inNote = reference();

  return (
    <div className="code" role="group" aria-label="코드">
      <ol style={{ "--digits": digits + "ch" } as CSSProperties}>
        {rows.map((row) => {
          if (row.type === "gap") {
            return <li key={row.key} className="gap"><span className="gap-label">{row.hiddenLines}줄 건너뜀</span></li>;
          }
          if (row.type === "outside") {
            return (
              <CodeLine key={row.line} line={row.line} text={row.text} className="outside">
                {nameParts(row.text, row.names).map((part, index) =>
                  part.name ? <mark key={index}>{inNote(part.text, row.line)}</mark> : part.text,
                )}
              </CodeLine>
            );
          }
          return (
            <CodeLine key={row.line} line={row.line} text={row.text} className={row.changed ? "changed" : undefined}>
              <Syntax text={row.text} file={note.file} line={row.line} reference={inNote} />
            </CodeLine>
          );
        })}
      </ol>
      {peek && <DefinitionPanel
        key={peek.trail.length}
        peek={peek}
        file={note.file}
        reference={reference(peek)}
        onBack={() => setPeek(peek.previous ?? null)}
        onClose={() => setPeek(null)}
      />}
    </div>
  );
}

function Syntax({ text, file, line, reference }: {
  text: string;
  file: string;
  line: number;
  reference?: Reference;
}) {
  return highlight(text, file, !!reference).map((token, index) => {
    if (token.kind === "plain" && !token.reference) return token.text;
    return (
      <span key={index} className={"token-" + token.kind}>
        {token.reference && reference ? reference(token.text, line) : token.text}
      </span>
    );
  });
}

function CodeLine({ line, text, className, children }: {
  line: number;
  text: string;
  className?: string;
  children: ReactNode;
}) {
  // 접힌 줄은 원래 들여쓰기에서 두 칸 더 들인다. 좁은 창에서도 코드가 들어갈 폭을 남긴다.
  const spaces = text.match(/^[ \t]*/)?.[0].replaceAll("\t", "    ").length ?? 0;
  const wrap = { "--wrap-indent": Math.min(spaces + 2, 12) + "ch" } as CSSProperties;
  return (
    <li className={className}>
      <span className="line-number">{line}</span>
      <code style={wrap}>{children}</code>
    </li>
  );
}

function DefinitionPanel({ peek, file, reference, onBack, onClose }: {
  peek: Peek;
  file: string;
  reference: Reference;
  onBack: () => void;
  onClose: () => void;
}) {
  const { anchor, saved, result } = peek;
  const panel = useRef<HTMLDivElement>(null);
  const name = peek.trail.at(-1)!.name;
  const lines = result?.lines ?? (saved ? [saved.text] : []);
  const start = result?.line ?? saved?.line ?? 0;
  const end = start + lines.length - 1;
  const source = result?.file ?? file;
  const location = start ? fileName(source) + ":" + start + (end > start ? "-" + end : "") : name;
  const close = () => {
    anchor.focus({ preventScroll: true });
    onClose();
  };

  useLayoutEffect(() => {
    const box = panel.current!;
    const row = anchor.getBoundingClientRect();
    const column = anchor.closest(".code")!.getBoundingClientRect();
    const above = row.top - 16;
    const below = window.innerHeight - row.bottom - 16;
    box.style.width = Math.min(column.width - 16, 760) + "px";
    box.style.left = Math.min(Math.max(column.left + 8, row.left - 72), column.right - box.offsetWidth - 8) + "px";
    const placeAbove = above >= box.scrollHeight + 2 || above >= below;
    box.style.maxHeight = Math.min(window.innerHeight * 0.62, placeAbove ? above : below) + "px";
    box.style.top = (placeAbove ? row.top - box.offsetHeight - 8 : row.bottom + 8) + "px";
    box.focus({ preventScroll: true });
  }, [anchor, result]);

  useEffect(() => {
    // 키보드로 이름에 초점을 옮길 때 이미 발생한 스크롤이 뒤늦게 도착할 수 있다.
    const initialY = window.scrollY;
    const scrolled = () => {
      if (window.scrollY !== initialY) onClose();
    };
    const outside = (event: Event) => {
      if (panel.current && !panel.current.contains(event.target as Node)) onClose();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("scroll", scrolled);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("scroll", scrolled);
      window.removeEventListener("resize", onClose);
    };
  });

  return createPortal(
    <div ref={panel} role="dialog" aria-label={name + " 정의"} tabIndex={-1} className="definition">
      <header>
        {peek.previous && (
          <button type="button" aria-label="이전 정의" onClick={onBack}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M8 2 2 8l6 6M2 8h12" />
            </svg>
          </button>
        )}
        <span className="definition-file" title={source}>{location}</span>
        <span role="status">
          {result === undefined ? "읽는 중" : result === null
            ? (saved ? "저장된 선언만 표시" : "정의를 찾지 못했습니다")
            : result.truncated ? "현재 파일 일부" : "현재 파일"}
        </span>
        <button type="button" aria-label="정의 닫기" title="닫기 (Esc)" onClick={close}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.5">
            <path d="m3 3 10 10M3 13 13 3" />
          </svg>
        </button>
      </header>
      {lines.length > 0 && <div className="code" tabIndex={0}>
        <ol style={{ "--digits": String(end).length + "ch" } as CSSProperties}>
          {lines.map((text, index) => (
            <CodeLine key={index} line={start + index} text={text}>
              <Syntax text={text} file={source} line={start + index} reference={result ? reference : undefined} />
            </CodeLine>
          ))}
        </ol>
      </div>}
    </div>,
    document.body,
  );
}
