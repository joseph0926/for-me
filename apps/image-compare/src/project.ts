export type Point = { x: number; y: number };
export type Tool = "pen" | "arrow" | "erase" | "move";
export type Stroke = { kind: Exclude<Tool, "move">; color: string; width: number; points: Point[] };
export type View = "all" | "face" | "eyes" | "mouth" | "";
export type Camera = { view: View; cx: number; cy: number; scale: number };
export const labels = {
  latest: "03판 / 최신본",
  previous: "02판 / 수정 전",
  original: "블렌더 원본",
  portrait: "03판 / 인물 조명",
  custom: "내 사진",
};
export type Source = keyof typeof labels;
export type Layer = "ref" | "model";
export type Pictures = Partial<Record<"ref" | Source, string>>;
export const colors = {
  주황: "#ff5023",
  노랑: "#ffdb44",
  민트: "#3df0c4",
  하늘: "#56aaff",
  분홍: "#fc5fba",
  흰색: "#ffffff",
  검정: "#101318",
};
export type Settings = Camera & {
  ref: number;
  model: number;
  source: Source;
  strokes: Stroke[];
  width: number;
  eraser: number;
  whole: boolean;
  color: string;
  note: string;
};
export type Project = { pictures: Pictures; settings: Settings; version: string };
export const maxBytes = 16 * 1024 * 1024;
export function defaults(seeded: boolean): Settings {
  return {
    ref: 50,
    model: 100,
    source: seeded ? "latest" : "custom",
    strokes: [],
    width: 4,
    eraser: 28,
    whole: false,
    color: colors.주황,
    note: "",
    view: seeded ? "face" : "all",
    cx: 624.5,
    cy: 525,
    scale: 1,
  };
}
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
export function validImage(uri: string) {
  if (typeof uri !== "string" || uri.length > 4 * Math.ceil(maxBytes / 3) + 23) return false;
  const prefix = uri.match(/^data:image\/(png|jpeg|webp);base64,/);
  if (!prefix) return false;
  const length = uri.length - prefix[0].length;
  const padding = uri.endsWith("==") ? 2 : uri.endsWith("=") ? 1 : 0;
  return (
    length % 4 === 0 &&
    (length * 3) / 4 - padding <= maxBytes &&
    /^[a-zA-Z0-9+/]+={0,2}$/.test(uri.slice(prefix[0].length))
  );
}
function isStroke(s: Stroke) {
  return (
    s &&
    ["pen", "arrow", "erase"].includes(s.kind) &&
    /^#[a-f0-9]{6}$/i.test(s.color) &&
    Number.isFinite(s.width) &&
    s.width > 0 &&
    Array.isArray(s.points) &&
    s.points.length > 0 &&
    s.points.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
  );
}
export function readProject(data: Partial<Project>): Project {
  const pictures: Pictures = data.pictures ?? {};
  for (const [k, uri] of Object.entries(pictures)) {
    if ((k !== "ref" && !Object.hasOwn(labels, k)) || !validImage(uri))
      throw Error("사진 형식이 올바르지 않습니다.");
  }
  const s = { ...defaults(!!pictures.latest), ...data.settings };
  if (
    !Object.hasOwn(labels, s.source) ||
    (!pictures[s.source] && s.source !== "custom") ||
    !Array.isArray(s.strokes) ||
    !s.strokes.every(isStroke) ||
    typeof s.note !== "string" ||
    s.note.length > 300 ||
    !/^#[a-f0-9]{6}$/i.test(s.color) ||
    typeof s.whole !== "boolean" ||
    !["all", "face", "eyes", "mouth", ""].includes(s.view) ||
    ![s.cx, s.cy, s.scale, s.ref, s.model, s.width, s.eraser].every(Number.isFinite) ||
    s.scale <= 0 ||
    s.ref < 0 ||
    s.ref > 100 ||
    s.model < 0 ||
    s.model > 100 ||
    s.width < 1 ||
    s.width > 16 ||
    s.eraser < 4 ||
    s.eraser > 120
  )
    throw Error("편집 정보가 올바르지 않습니다.");
  return { pictures, settings: s, version: String(data.version ?? "empty") };
}
export function embed(page: string, project: Project) {
  const tag = /(<script type="application\/json" id="project">)[^<]*(<\/script>)/;
  if (!tag.test(page)) throw Error("편집본을 만들 수 없습니다.");
  return page.replace(
    tag,
    (_, start, end) => start + JSON.stringify(project).replaceAll("<", "\\u003c") + end,
  );
}
