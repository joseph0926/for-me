import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig, motion } from "motion/react";
import { Controls, ToolButtons, Upload } from "./Controls.tsx";
import { Stage } from "./Stage.tsx";
import { Icon } from "./icons.tsx";
import { output } from "./drawing.ts";
import type { Layer, Settings, Stroke, Tool } from "./project.ts";
import {
  download,
  loadFile,
  openProject,
  portable,
  remember,
  saveEditor,
  saveImages,
} from "./storage.ts";
import "./styles.css";

type Session = Awaited<ReturnType<typeof openProject>>;
function Editor({ initial }: { initial: Session }) {
  const [s, set] = useState(initial.project.settings);
  const [pictures, setPictures] = useState(initial.project.pictures);
  const [album, setAlbum] = useState(initial.album);
  const [tool, choose] = useState<Tool>("pen");
  const [visible, show] = useState(true);
  const [space, setSpace] = useState(false);
  const [error, setError] = useState("");
  const [message, notify] = useState("");
  const [status, setStatus] = useState(initial.status);
  const [exportError, setExportError] = useState("");
  const [busy, setBusy] = useState(false);
  const history = useRef<{ past: Stroke[][]; future: Stroke[][] }>({ past: [], future: [] });
  const writing = useRef(false);
  const canRemember = useRef(true);
  const images = { ref: album.ref, model: album[s.source] };
  const ready = !!(images.ref || images.model);
  const active = space ? "move" : tool;

  function update(change: Partial<Settings>) {
    set((prev) => ({ ...prev, ...change }));
  }
  function edit(strokes: Stroke[]) {
    const h = history.current;
    h.past.push(s.strokes);
    if (h.past.length > 80) h.past.shift();
    h.future = [];
    update({ strokes });
  }
  function step(back: boolean) {
    const { past, future } = history.current;
    const next = (back ? past : future).pop();
    if (!next) return;
    const destination = back ? future : past;
    destination.push(s.strokes);
    show(true);
    update({ strokes: next });
  }
  function select(next: Tool) {
    choose(next);
    if (next !== "move") show(true);
  }
  async function open(file: File, layer: Layer) {
    if (writing.current) return;
    writing.current = true;
    setError("");
    try {
      const { uri, image } = await loadFile(file);
      const key = layer === "ref" ? "ref" : "custom";
      const next = { ...pictures, [key]: uri };
      const old = images.ref ?? images.model;
      if (
        (key === "ref" || !images.ref) &&
        old &&
        s.strokes.length &&
        (image.naturalWidth !== old.naturalWidth || image.naturalHeight !== old.naturalHeight)
      ) {
        throw Error(
          "표시 위치를 지키려면 같은 크기의 사진을 선택하거나 편집본을 저장하고 표시를 모두 지워 주세요.",
        );
      }
      try {
        await saveImages(next);
        canRemember.current = true;
      } catch {
        canRemember.current = false;
        setStatus("사진을 임시 저장하지 못했습니다. 편집본을 따로 저장하세요.");
      }
      if (
        (key === "ref" || !images.ref) &&
        old &&
        (image.naturalWidth !== old.naturalWidth || image.naturalHeight !== old.naturalHeight)
      ) {
        history.current = { past: [], future: [] };
      }
      setPictures(next);
      setAlbum({ ...album, [key]: image });
      update({
        ...(key === "custom" ? { source: "custom" } : {}),
        ...(!ready ? { view: "all" } : {}),
        ...(key === "ref" && !images.model ? { ref: 100 } : {}),
        ...(key === "custom" && !images.model && images.ref ? { ref: 50, model: 100 } : {}),
      });
    } catch (e) {
      setError(
        (layer === "ref" ? "레퍼런스" : "블렌더") +
          " 사진을 열지 못했습니다. " +
          (e instanceof Error && !(e instanceof DOMException) ? e.message : "다른 사진을 골라 주세요."),
      );
    } finally {
      writing.current = false;
    }
  }
  useEffect(() => {
    if (!ready || !canRemember.current || s === initial.project.settings) return;
    const persist = () => {
      try {
        remember(s);
        setStatus("이 기기에 임시 저장됨");
      } catch {
        setStatus("임시 저장하지 못했습니다. 편집본을 따로 저장하세요.");
      }
    };
    const id = setTimeout(persist, 180);
    window.addEventListener("pagehide", persist);
    return () => {
      clearTimeout(id);
      window.removeEventListener("pagehide", persist);
    };
  }, [s, ready, initial]);
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => notify(""), 2700);
    return () => clearTimeout(id);
  }, [message]);
  useEffect(() => {
    function down(event: KeyboardEvent) {
      if (
        event.isComposing ||
        (event.target instanceof HTMLElement && event.target.matches("input,textarea,select"))
      )
        return;
      const key = event.key.toLowerCase();
      if (event.ctrlKey || event.metaKey) {
        if (key === "z" || key === "y") {
          event.preventDefault();
          step(key === "z" && !event.shiftKey);
        }
        return;
      }
      if (event.code === "Space" && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        setSpace(true);
      }
      if (event.repeat) return;
      const mapping: Record<string, Tool> = { p: "pen", a: "arrow", e: "erase", h: "move" };
      if (mapping[key]) select(mapping[key]);
      if (key === "v") show((v) => !v);
      if (key === "0") update({ view: "all" });
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpace(false);
    };
    const blur = () => setSpace(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  });
  async function save(kind: "png" | "html") {
    setExportError("");
    setBusy(true);
    try {
      if (kind === "png") {
        await document.fonts.ready;
        const canvas = output(images, s);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
        if (!blob) throw Error();
        download(blob, "png");
      } else saveEditor({ ...initial.project, settings: s, pictures });
      notify(
        kind === "png"
          ? "표시와 메모를 담은 PNG를 다운로드합니다."
          : "다시 편집할 수 있는 HTML을 다운로드합니다.",
      );
    } catch {
      setExportError("파일을 만들지 못했습니다. 편집 내용은 그대로입니다. 다시 저장해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="editor">
      <header className="flex justify-between items-center">
        <h1 className="flex items-center">
          <span className="logo" aria-hidden="true" />
          그림 비교
        </h1>
        <div className="actions flex items-center">
          <button
            id="savePage"
            disabled={!ready || busy || !portable}
            title={portable ? "사진과 표시를 HTML로 저장" : "빌드한 HTML에서 사용 가능"}
            onClick={() => save("html")}
          >
            <Icon name="file" />
            편집본 저장
          </button>
          <button
            id="savePng"
            className="primary"
            disabled={!ready || busy}
            title="숨긴 표시와 메모까지 PNG로 저장"
            onClick={() => save("png")}
          >
            <Icon name="download" />
            이미지 저장
          </button>
        </div>
      </header>
      <nav aria-label="그리기 도구">
        <ToolButtons tool={active} choose={select} />
        <i />
        <button
          id="undo"
          disabled={!history.current.past.length}
          title="실행 취소 (Ctrl+Z)"
          onClick={() => step(true)}
        >
          <Icon name="undo" />
          <span>취소</span>
        </button>
        <button
          id="redo"
          disabled={!history.current.future.length}
          title="다시 실행 (Ctrl+Shift+Z)"
          onClick={() => step(false)}
        >
          <Icon name="redo" />
          <span>다시</span>
        </button>
        <i />
        <button
          id="showInk"
          aria-label={visible ? "표시 숨기기" : "표시 보이기"}
          title="표시 전환 (V)"
          onClick={() => show(!visible)}
        >
          <Icon name={visible ? "show" : "hide"} />
          <span>{visible ? "숨기기" : "보이기"}</span>
        </button>
      </nav>
      <Stage settings={s} images={images} edit={edit} update={update} tool={active} visible={visible}>
        {!ready && (
          <div className="empty">
            <h2>비교할 사진을 열어 주세요</h2>
            <p>사진을 각 칸에 끌어 놓거나 눌러서 선택하세요.</p>
            <div className="flex gap-3">
              <Upload layer="ref" open={open} large />
              <Upload layer="model" open={open} large />
            </div>
            <small>PNG, JPG, WebP　/　한 장당 최대 16MB</small>
          </div>
        )}
        {(message || exportError || !visible) && (
          <motion.div
            role="status"
            className="toast"
            initial={{ y: 6, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
          >
            {exportError || message || "표시를 숨겼습니다. 저장할 이미지에는 포함됩니다."}
          </motion.div>
        )}
      </Stage>
      <Controls
        settings={s}
        tool={tool}
        album={album}
        update={update}
        open={open}
        clear={() => {
          edit([]);
          notify("표시를 모두 지웠습니다. 취소로 복구할 수 있습니다.");
        }}
        status={status}
        error={error}
      />
    </div>
  );
}
const root = createRoot(document.getElementById("root")!);
root.render(<p className="p-6">사진을 여는 중입니다.</p>);
openProject()
  .then((session) =>
    root.render(
      <MotionConfig reducedMotion="user">
        <Editor initial={session} />
      </MotionConfig>,
    ),
  )
  .catch(() =>
    root.render(<p className="p-6">사진을 읽지 못했습니다. 원본 편집본을 다시 열어 주세요.</p>),
  );
