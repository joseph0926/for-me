import { readFile, writeFile, mkdir } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const [html, js, css, license] = await Promise.all([
  read("../build/web/index.html"),
  read("../build/web/app.js"),
  read("../build/web/index.css"),
  read("../pretendard-license.txt"),
]);
if (!css.includes("base64,") || !html.includes("./app.js") || !html.includes("./index.css")) {
  throw Error("서체 또는 앱을 한 파일로 묶지 못했습니다.");
}
const page = html
  .replace(
    /<script [^>]*src="\.\/app.js"><\/script>/,
    () => '<script type="module">' + js.replaceAll(/<\/script/gi, "<\\/script") + "</script>",
  )
  .replace(
    /<link [^>]*href="\.\/index.css"[^>]*>/,
    () => "<style>" + css + "</style>\n<!--\n" + license + "\n-->",
  );
if (page.includes('src="./') || page.includes('href="./')) throw Error("외부 파일이 남았습니다.");
await mkdir(new URL("../dist/", import.meta.url), { recursive: true });
await writeFile(new URL("../dist/index.html", import.meta.url), page);
