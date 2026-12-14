#!/usr/bin/env node
// 기능을 바꾼 커밋(feat, fix, 또는 제목에 !)이 건드린 제품은 같은 push 안에서 버전도 바꿨는지 본다.
// 설치본이 뒤처졌는지는 버전으로 판정하므로(build-status.mjs), 버전을 올리지 않은 기능 변경은 다른 머신에서 보이지 않는다.
// 버전을 올리는 커밋이 따로 있어도 되도록 커밋마다가 아니라 push 범위의 처음과 끝을 비교한다.
// .githooks/pre-push가 Git이 넘겨 주는 표준 입력으로 부르고, --range <base>..<tip>으로 직접 볼 수도 있다.
// 규칙은 docs/development.md의 "버전 올리기"가 소유한다.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { products, versionIn } from "./build-status.mjs";

const usage = "사용법: node scripts/version-check.mjs [--range <base>..<tip>] (인자가 없으면 pre-push 입력을 읽음)";
const noCommit = /^0+$/;

// Conventional Commits에서 기능을 더하거나 바꾸거나 없애는 커밋. 저장소의 커밋 제목은 대부분 이 형식이다.
export function isFeatureChange(subject) {
  return /^(feat|fix)(\([^)]*\))?!?:/.test(subject) || /^[a-z]+(\([^)]*\))?!:/.test(subject);
}

// 문서는 기능이 아니므로 뺀다. 제품 README와 docs 폴더의 기록이 여기에 든다.
function isDocument(path) {
  return path.endsWith(".md") || path.split("/").includes("docs");
}

// 제품의 기능 소스 경로(저장소 루트 기준). sources가 없는 제품은 제품 폴더 전체를 본다.
function sourcePrefixes(product) {
  return (product.sources ?? ["."]).map((source) => posix.normalize(posix.join(product.dir, source)).replace(/\/$/, ""));
}

// 바뀐 파일이 소스에 드는 제품. 버전이 없거나 옆 저장소의 제품은 이 저장소의 push와 관계없어 뺀다.
export function touchedProducts(productList, files) {
  const code = files.filter((file) => !isDocument(file));
  return productList.filter((product) => {
    if (!product.version || product.dir.startsWith("../")) return false;
    const prefixes = sourcePrefixes(product);
    return code.some((file) => prefixes.some((prefix) => file === prefix || file.startsWith(`${prefix}/`)));
  });
}

// commits는 push 범위의 커밋({ subject, files }), versionAt(ref, product)은 그 시점의 소스 버전(없으면 null)이다.
// 범위의 처음에 없던 제품은 새로 만든 것이라 비교하지 않는다.
export function missingBumps(productList, commits, versionAt, base, tip) {
  const byProduct = new Map();
  for (const commit of commits.filter((item) => isFeatureChange(item.subject))) {
    for (const product of touchedProducts(productList, commit.files)) {
      if (!byProduct.has(product)) byProduct.set(product, []);
      byProduct.get(product).push(commit.subject);
    }
  }
  const missing = [];
  for (const [product, subjects] of byProduct) {
    const before = versionAt(base, product);
    if (before !== null && before === versionAt(tip, product)) missing.push({ product, version: before, subjects });
  }
  return missing;
}

function git(args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 });
}

function versionAt(ref, product) {
  try {
    return versionIn(git(["show", `${ref}:${posix.join(product.dir, product.version.file)}`]), product.version);
  } catch {
    return null;
  }
}

function commitsIn(base, tip) {
  return git(["rev-list", "--reverse", `${base}..${tip}`]).split("\n").filter(Boolean).map((sha) => ({
    subject: git(["log", "-1", "--format=%s", sha]).trim(),
    files: git(["diff-tree", "--no-commit-id", "--name-only", "-r", "--root", sha]).split("\n").filter(Boolean),
  }));
}

// pre-push 입력 한 줄: <로컬 ref> <로컬 커밋> <원격 ref> <원격 커밋>. 원격에 없던 브랜치면 다른 원격 브랜치에 없는 커밋만 본다.
function rangesFromPushInput(input) {
  const ranges = [];
  for (const line of input.split("\n").filter(Boolean)) {
    const [, local, , remote] = line.trim().split(/\s+/);
    if (!local || noCommit.test(local)) continue;
    if (!noCommit.test(remote)) {
      ranges.push({ base: remote, tip: local });
      continue;
    }
    const fresh = git(["rev-list", "--reverse", local, "--not", "--remotes"]).split("\n").filter(Boolean);
    if (fresh.length === 0) continue;
    try {
      ranges.push({ base: git(["rev-parse", `${fresh[0]}^`]).trim(), tip: local });
    } catch {
      // 첫 커밋부터 올리는 저장소라 비교할 이전 버전이 없다.
    }
  }
  return ranges;
}

function main(args) {
  let ranges;
  if (args.length === 2 && args[0] === "--range" && /^[^.\s]+\.\.[^.\s]+$/.test(args[1])) {
    const [base, tip] = args[1].split("..");
    ranges = [{ base, tip }];
  } else if (args.length === 0) {
    ranges = rangesFromPushInput(readFileSync(0, "utf8"));
  } else {
    console.error(`알 수 없는 인자: ${args.join(" ")}\n${usage}`);
    return 2;
  }
  const problems = ranges.flatMap(({ base, tip }) => missingBumps(products, commitsIn(base, tip), versionAt, base, tip));
  if (problems.length === 0) return 0;
  const lines = [];
  for (const { product, version, subjects } of problems) {
    lines.push(`[버전 그대로] ${product.name} (${product.dir}) ${version}: 기능을 바꾼 커밋 ${subjects.length}개`);
    lines.push(...subjects.map((subject) => `  - ${subject}`));
  }
  lines.push(
    "기능을 더하거나 바꾸거나 없앤 제품은 버전을 올려야 다른 머신의 점검과 거울이 뒤처진 설치본을 알아챕니다.",
    "버전을 올리고 README의 현재 버전 문장도 맞춘 커밋을 더한 뒤 다시 push합니다. 규칙: docs/development.md의 \"버전 올리기\"",
  );
  console.error(lines.join("\n"));
  return 1;
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2));
}
