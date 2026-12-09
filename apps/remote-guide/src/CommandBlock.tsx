import { Check, Copy, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, useEffect, useRef, useState } from "react";

import { RichText } from "./RichText";
import { copyResetMs, duration, easeOut } from "./motion";

type CopyState = "idle" | "copied" | "failed";

const labels: Record<CopyState, string> = { idle: "복사", copied: "복사됨", failed: "복사 못 함" };

// 한 줄 명령 블록(r2): 어디에 입력하는지, 명령과 오른쪽 복사 버튼, 블록 아래 한 줄.
export function CommandBlock({ where, code, after }: { where: string; code: string; after?: string }) {
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const codeRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (copyState === "idle") return;
    const timer = setTimeout(() => setCopyState("idle"), copyResetMs);
    return () => clearTimeout(timer);
  }, [copyState]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyState("copied");
    } catch {
      // 클립보드 권한이 없는 창에서는 명령을 선택해 브라우저 복사 명령으로 한 번 더 시도한다.
      // 그것도 안 되면 선택한 채로 두어 직접 복사하게 한다.
      const element = codeRef.current;
      if (element) getSelection()?.selectAllChildren(element);
      const copied = element !== null && document.execCommand("copy");
      if (copied) getSelection()?.removeAllRanges();
      setCopyState(copied ? "copied" : "failed");
    }
  }

  const Icon = copyState === "copied" ? Check : copyState === "failed" ? X : Copy;

  return (
    <div>
      <p className="mb-1.5 text-[13px] font-semibold text-muted">{where}</p>
      <div className="flex items-stretch overflow-hidden rounded-work bg-code-bg text-code-ink">
        <pre className="min-w-0 flex-1 px-3.5 py-2.5 font-mono text-[13.5px] leading-6 whitespace-pre-wrap">
          <code ref={codeRef}>
            {/* 좁은 화면에서도 `--permission-mode` 같은 옵션을 하이픈에서 쪼개지 않고 띄어쓰기에서만 넘긴다 */}
            {code.split(" ").map((token, index) => (
              <Fragment key={index}>
                {index > 0 && " "}
                <span className="whitespace-nowrap">{token}</span>
              </Fragment>
            ))}
          </code>
        </pre>
        {/* 블록이 모서리를 위해 overflow-hidden이라 바깥으로 띄운 초점 테두리는 잘린다. 복사 버튼은 안쪽에 밝은 색으로 그린다 */}
        <button
          type="button"
          onClick={copy}
          aria-label={`명령 ${labels[copyState]}`}
          className="flex w-[5.75rem] shrink-0 items-center justify-center gap-1.5 border-l border-white/10 text-[13px] font-semibold text-code-muted transition-[color,scale] duration-100 ease-[var(--ease-out)] hover:text-code-ink focus-visible:-outline-offset-2 focus-visible:outline-code-ink active:scale-[0.97] motion-reduce:active:scale-100"
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={copyState}
              className="flex items-center gap-1.5"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: duration.copy, ease: easeOut }}
            >
              <Icon className="size-4" aria-hidden />
              {labels[copyState]}
            </motion.span>
          </AnimatePresence>
        </button>
      </div>
      <span className="sr-only" aria-live="polite">
        {copyState === "copied" ? "명령을 복사했습니다" : copyState === "failed" ? "복사하지 못해 명령을 선택해 두었습니다" : ""}
      </span>
      {after && (
        <p className="mt-1.5 text-[14px] leading-relaxed text-muted">
          <RichText text={after} />
        </p>
      )}
    </div>
  );
}
