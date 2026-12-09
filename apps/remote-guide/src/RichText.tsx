import { Fragment } from "react";

import { cn } from "@/lib/utils";

const shortCode = 24;

// guide.ts 문장의 `…`를 고정폭 글자로 그린다.
export function RichText({ text }: { text: string }) {
  const parts = text.split("`");
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <code
        key={index}
        className={cn(
          "rounded-[3px] bg-backdrop px-1 py-px font-mono text-[0.88em] [box-decoration-break:clone]",
          // 짧은 명령과 옵션은 줄 끝에서 쪼개지 않는다. 긴 메뉴 이름은 띄어쓰기에서만 넘긴다.
          part.length <= shortCode ? "whitespace-nowrap" : "[overflow-wrap:normal]",
        )}
      >
        {part}
      </code>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}
