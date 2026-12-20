// APK에 쓰는 기존 개발 키만 다룬다. 다른 프로젝트의 기본 키는 바꾸지 않는다.
import { execFileSync } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { sha256 } from "./build-status.mjs";

// S25 설치본에서 확인한 공개 인증서 지문. 개인 키와 별개다.
export const groups = [
  { ids: ["video", "gallery", "music", "quit-smoking"], label: "장면, 갤러리, 음악, 금연", fingerprint: "28b1814c915f87156a509fa4e6507cbb4a8d97ec8855d191e1f54953ea249fa0" },
  { ids: ["english", "cognition"], label: "영어, 인지 측정실", fingerprint: "e4641a27b410f82807359f0ae7e3c2cb4035175290691a661afc254dc77607b8" },
];
export const keyDir = join(homedir(), ".for-me", "phone");
const maxStore = 64 * 1024;
const header = Buffer.from("FORMEKEY1");
const privateFile = { flag: "wx", mode: 0o600 };

export function javaTool(name) {
  const exe = process.platform === "win32" ? name + ".exe" : name;
  return process.env.JAVA_HOME ? join(process.env.JAVA_HOME, "bin", exe) : exe;
}

function checkFile(path, limit) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size > limit || /^\.env(?:\.|$)/i.test(basename(path))) throw Error("키 파일 형식을 확인하세요.");
}

// SDK의 기본 개발 키 형식만 지원한다. 비밀번호와 원문을 명령 인자나 오류에 남기지 않는다.
export function keyFingerprint(path) {
  checkFile(path, maxStore);
  const run = (...args) => execFileSync(javaTool("keytool"), [
    "-J-Duser.language=en", "-J-Duser.country=US", ...args, "-keystore", path,
  ], { input: "android\n", timeout: 15000, windowsHide: true, stdio: "pipe" });
  const listing = run("-list").toString();
  if (!/contains 1 entry\b/.test(listing) || !/androiddebugkey,.*PrivateKeyEntry/i.test(listing)) {
    throw Error("개발용 키 하나만 든 파일이 필요합니다.");
  }
  return sha256(run("-exportcert", "-alias", "androiddebugkey"));
}

export function availableKeys(home = homedir(), directory = keyDir) {
  const keys = new Map();
  const candidates = [join(home, ".android", "debug.keystore"), ...groups.map(g => join(directory, g.fingerprint + ".keystore"))];
  for (const path of candidates.filter(existsSync)) {
    try {
      const fingerprint = keyFingerprint(path);
      if (groups.some(g => g.fingerprint === fingerprint)) keys.set(fingerprint, path);
    } catch {
      console.warn("개발 키 하나를 확인하지 못했습니다. JDK와 키 파일을 확인하세요.");
    }
  }
  return keys;
}

function derive(password, salt) {
  if (password.trim().length < 14) throw Error("전송 암호는 14자 이상으로 정하세요.");
  return scryptSync(password.normalize("NFC"), salt, 32, { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
}

export function seal(stores, password) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", derive(password, salt), iv);
  const data = JSON.stringify(stores.map(store => store.toString("base64")));
  return Buffer.concat([header, salt, iv, cipher.update(data), cipher.final(), cipher.getAuthTag()]);
}

export function unseal(bytes, password) {
  if (!bytes.subarray(0, header.length).equals(header)) throw Error("전송 파일 형식이 다릅니다.");
  const body = bytes.subarray(header.length);
  try {
    const decipher = createDecipheriv("aes-256-gcm", derive(password, body.subarray(0, 16)), body.subarray(16, 28));
    decipher.setAuthTag(body.subarray(-16));
    const data = Buffer.concat([decipher.update(body.subarray(28, -16)), decipher.final()]);
    const entries = JSON.parse(data.toString());
    if (!Array.isArray(entries) || !entries.length || entries.length > groups.length) throw Error();
    return entries.map(value => {
      if (typeof value !== "string" || !value.length || value.length > 2 * maxStore) throw Error();
      return Buffer.from(value, "base64");
    });
  } catch {
    throw Error("암호가 다르거나 파일이 손상됐습니다.");
  }
}

export function exportKeys(keys, file, password) {
  if (!keys.size || !file.endsWith(".formekeys")) throw Error("내보낼 키와 전송 파일 이름을 확인하세요.");
  const stores = [...keys].map(([id, path]) => {
    if (keyFingerprint(path) !== id) throw Error("키가 바뀌었습니다. 다시 확인하세요.");
    return readFileSync(path);
  });
  writeFileSync(file, seal(stores, password), privateFile);
}

export function importKeys(file, password, directory = keyDir) {
  if (!file.endsWith(".formekeys")) throw Error("확장자가 .formekeys인 파일을 선택하세요.");
  checkFile(file, 4 * maxStore);
  const stores = unseal(readFileSync(file), password);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (!lstatSync(directory).isDirectory()) throw Error("키 보관 폴더를 확인하세요.");
  const stage = mkdtempSync(join(directory, "check-"));
  try {
    const verified = new Map();
    for (const [i, store] of stores.entries()) {
      const candidate = join(stage, i + ".keystore");
      writeFileSync(candidate, store, privateFile);
      const id = keyFingerprint(candidate);
      if (!groups.some(g => g.fingerprint === id) || verified.has(id)) throw Error("등록할 수 없는 키입니다.");
      const target = join(directory, id + ".keystore");
      if (existsSync(target) && keyFingerprint(target) !== id) throw Error("기존 키가 달라 저장하지 않았습니다.");
      verified.set(id, target);
    }
    for (const [i, target] of [...verified.values()].entries()) {
      if (!existsSync(target)) writeFileSync(target, stores[i], privateFile);
    }
    return [...verified.keys()];
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
