import type { ReactNode } from "react";

// 교정지의 재단선. 판의 네 모서리 바깥에 강조색 가는 ㄱ자 표시를 붙인다(정체성의 소재).
export function CropMarks({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`relative ${className}`}>
      {children}
      {corners.map((corner) => (
        <span key={corner} aria-hidden className={`pointer-events-none absolute size-3 border-accent ${cornerClass[corner]}`} />
      ))}
    </div>
  );
}

const corners = ["topLeft", "topRight", "bottomLeft", "bottomRight"] as const;
const cornerClass: Record<(typeof corners)[number], string> = {
  topLeft: "-top-2.5 -left-2.5 border-t border-l",
  topRight: "-top-2.5 -right-2.5 border-t border-r",
  bottomLeft: "-bottom-2.5 -left-2.5 border-b border-l",
  bottomRight: "-bottom-2.5 -right-2.5 border-b border-r",
};
