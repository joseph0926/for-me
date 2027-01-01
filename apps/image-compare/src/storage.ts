import {
  embed,
  maxBytes,
  readProject,
  validImage,
  type Pictures,
  type Project,
  type Source,
} from "./project.ts";

export const initial = readProject(JSON.parse(document.getElementById("project")!.textContent!));
const key = "compare:v1:" + location.pathname + ":" + initial.version;
const template = import.meta.env.PROD ? "<!doctype html>\n" + document.documentElement.outerHTML : "";
export const portable = !!template;
export type Album = Partial<Record<Source | "ref", HTMLImageElement>>;

export async function decode(uri: string) {
  const img = new Image();
  img.src = uri;
  await img.decode();
  if (img.naturalWidth > 4096 || img.naturalHeight > 4096)
    throw Error("가로와 세로가 각각 4096픽셀 이하여야 합니다.");
  return img;
}

export async function loadFile(file: File) {
  if (file.size > maxBytes) throw Error("16MB 이하의 사진을 골라 주세요.");
  const uri = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(Error("파일을 읽지 못했습니다."));
    reader.readAsDataURL(file);
  });
  if (!validImage(uri)) throw Error("PNG, JPG, WebP 파일을 골라 주세요.");
  return { uri, image: await decode(uri) };
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("image-compare-v1", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("images");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}
async function localPhotos(pictures?: Pictures) {
  const db = await openDatabase();
  try {
    return await new Promise<Pictures | undefined>((resolve, reject) => {
      const tx = db.transaction("images", pictures ? "readwrite" : "readonly");
      const store = tx.objectStore("images");
      const request = pictures ? store.put(pictures, key) : store.get(key);
      tx.oncomplete = () => resolve(pictures ?? request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export async function saveImages(pictures: Pictures) {
  await localPhotos(
    Object.fromEntries(
      Object.entries(pictures).filter(([k, v]) => initial.pictures[k as keyof Pictures] !== v),
    ),
  );
}
export function remember(settings: Project["settings"]) {
  localStorage.setItem(key, JSON.stringify(settings));
}
export async function openProject() {
  let project = initial;
  let status = "이 기기에 임시 저장";
  try {
    const text = localStorage.getItem(key);
    if (text) {
      const pictures = { ...initial.pictures, ...(await localPhotos()) };
      project = readProject({ ...initial, pictures, settings: JSON.parse(text) });
      status = "이전 작업을 복원했습니다.";
    }
  } catch {
    status = "임시 저장을 확인할 수 없습니다. 편집본을 따로 저장하세요.";
  }
  const album: Album = {};
  for (const [name, uri] of Object.entries(project.pictures))
    album[name as keyof Album] = await decode(uri);
  return { album, project, status };
}
export function download(blob: Blob, ext: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "그림-비교-" + new Date().toISOString().replace(/[:.]/g, "-") + "." + ext;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function saveEditor(project: Project) {
  if (!portable) throw Error("편집본 저장은 빌드한 HTML에서 사용할 수 있습니다.");
  const html = embed(template, { ...project, version: crypto.randomUUID() });
  download(new Blob([html], { type: "text/html;charset=utf-8" }), "html");
}
