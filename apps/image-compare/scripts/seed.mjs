import { readFile, writeFile } from "node:fs/promises";
import { isAbsolute, extname } from "node:path";
import { readProject, embed } from "../src/project.ts";

const [source, target] = process.argv.slice(2);
if (![source, target].every((p) => p && isAbsolute(p) && extname(p).toLowerCase() === ".html")) {
  throw Error("기존 HTML과 새 HTML의 절대 경로를 차례로 입력하세요.");
}
const old = await readFile(source, "utf8");
function payload(id) {
  const match = old.match(
    new RegExp('<script type="application/json" id="' + id + '">([^<]*)</script>'),
  );
  if (!match) throw Error("편집본에서 " + id + " 데이터를 찾지 못했습니다.");
  return JSON.parse(match[1]);
}
// 이전 파일의 코드나 태그는 옮기지 않는다.
const input = old.includes('id="project">')
  ? payload("project")
  : { pictures: payload("pictures").pictures, settings: payload("saved") };
const project = readProject({ ...input, version: crypto.randomUUID() });
const html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
await writeFile(target, embed(html, project), { flag: "wx" });
console.log(
  "사진 " +
    Object.keys(project.pictures).length +
    "장과 표시 " +
    project.settings.strokes.length +
    "개를 담았습니다.",
);
