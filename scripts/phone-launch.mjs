import { createInterface } from "node:readline/promises";
import { setup } from "./phone-setup.mjs";
import { main } from "./phone-update.mjs";

try {
  if (!process.stdin.isTTY || process.argv.length !== 3) throw Error("바로가기로 실행하세요.");
  switch (process.argv[2]) {
    case "update":
      process.exitCode = await main(["--apply"]);
      break;
    case "setup":
      await setup();
      break;
    default:
      throw Error("실행할 작업을 확인하세요.");
  }
} catch (error) {
  console.error(error.code || error.cmd ? "기기 연결, 키 파일과 실행 환경을 확인하세요." : error.message);
  process.exitCode = 1;
}

if (process.stdin.isTTY) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  await rl.question("\nEnter를 누르면 닫힙니다.");
  rl.close();
}
