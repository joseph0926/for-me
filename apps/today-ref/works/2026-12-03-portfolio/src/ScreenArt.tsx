import type { CSSProperties } from "react";

import type { ArtKind, Project } from "./data";

// 가상 작업의 사이트 화면을 사진 대신 코드로 그린다. 글자 크기는 판 너비(cqw)에 맞춰 줄어든다.
// view: home은 그 사이트의 첫 화면, detail은 안쪽 쪽, mobile은 휴대폰 화면.
export type ArtView = "home" | "detail" | "mobile";

type Props = { project: Project; view?: ArtView; className?: string };

export function ScreenArt({ project, view = "home", className = "" }: Props) {
  const { art } = project;
  const frame: CSSProperties = { background: art.ground, color: art.ink, containerType: "inline-size" };
  const label = `${project.name} ${viewLabel[view]} 화면`;

  return (
    <div role="img" aria-label={label} className={`relative aspect-[16/10] overflow-hidden ${className}`} style={frame}>
      {view === "mobile" ? (
        <MobileView project={project} />
      ) : (
        <>
          <TopBar project={project} />
          {view === "home" ? <HomeView project={project} /> : <DetailView project={project} />}
        </>
      )}
    </div>
  );
}

const viewLabel: Record<ArtView, string> = { home: "첫", detail: "안쪽", mobile: "휴대폰" };

function TopBar({ project }: { project: Project }) {
  return (
    <div className="absolute inset-x-[4%] top-[5%] flex items-center justify-between" style={{ fontSize: "2.2cqw" }}>
      <span className="font-bold">{project.name}</span>
      <span className="flex gap-[1.6cqw] opacity-70">
        <span>소개</span>
        <span>둘러보기</span>
        <span>문의</span>
      </span>
    </div>
  );
}

function HomeView({ project }: { project: Project }) {
  return (
    <>
      <div className="absolute inset-x-[4%] bottom-[8%] top-[36%]">
        <Graphic kind={project.art.kind} accent={project.art.accent} ink={project.art.ink} />
      </div>
      <p className="absolute left-[4%] top-[14%] max-w-[46%] font-bold leading-tight" style={{ fontSize: "4.6cqw" }}>
        {project.summary.split(",")[0]}
      </p>
    </>
  );
}

function DetailView({ project }: { project: Project }) {
  return (
    <div className="absolute inset-x-[4%] bottom-[8%] top-[18%] flex gap-[4%]">
      <div className="flex w-[38%] flex-col gap-[1.6cqw]">
        <span className="font-bold" style={{ fontSize: "3.4cqw" }}>
          {project.name}
        </span>
        <TextLines count={6} ink={project.art.ink} />
        <span
          className="mt-auto self-start px-[2cqw] py-[1cqw] font-bold"
          style={{ fontSize: "2cqw", background: project.art.accent, color: project.art.ground }}
        >
          자세히 보기
        </span>
      </div>
      <div className="relative flex-1">
        <Graphic kind={project.art.kind} accent={project.art.accent} ink={project.art.ink} />
      </div>
    </div>
  );
}

function MobileView({ project }: { project: Project }) {
  const { art } = project;
  return (
    <div className="absolute inset-0 flex items-center justify-center gap-[6%]">
      {[0, 1].map((index) => (
        <div
          key={index}
          className="relative flex h-[84%] flex-col overflow-hidden border-[0.5cqw] p-[1.6cqw]"
          style={{ aspectRatio: "9 / 19", borderColor: art.ink, borderRadius: "3cqw", background: art.ground }}
        >
          <span className="font-bold" style={{ fontSize: "1.8cqw" }}>
            {project.name}
          </span>
          <div className="relative mt-[1cqw] h-[48%]">
            <Graphic kind={art.kind} accent={art.accent} ink={art.ink} compact />
          </div>
          <div className="mt-[1.6cqw]">
            <TextLines count={index === 0 ? 4 : 6} ink={art.ink} />
          </div>
        </div>
      ))}
    </div>
  );
}

function TextLines({ count, ink }: { count: number; ink: string }) {
  return (
    <div className="flex flex-col gap-[1cqw]">
      {Array.from({ length: count }, (_, index) => (
        <span
          key={index}
          className="block h-[0.9cqw]"
          style={{ background: ink, opacity: 0.22, width: `${index % 3 === 2 ? 62 : 100 - (index % 2) * 12}%` }}
        />
      ))}
    </div>
  );
}

type GraphicProps = { kind: ArtKind; accent: string; ink: string; compact?: boolean };

// 작업마다 그 사이트의 대표 그림. viewBox 100x62(16:10 근처)에 그린다.
function Graphic({ kind, accent, ink, compact = false }: GraphicProps) {
  const common = { className: "absolute inset-0 h-full w-full", preserveAspectRatio: "xMidYMid slice" as const };

  if (kind === "map") {
    return (
      <svg viewBox="0 0 100 62" {...common} fill="none" stroke={ink}>
        {[10, 18, 26, 34, 42].map((r) => (
          <ellipse key={r} cx="62" cy="34" rx={r * 1.3} ry={r * 0.8} strokeOpacity="0.28" strokeWidth="0.5" />
        ))}
        <path d="M8 56 C 24 48, 30 30, 48 32 S 70 20, 86 10" stroke={accent} strokeWidth="1.4" strokeDasharray="2.5 2" />
        <circle cx="48" cy="32" r="2.2" fill={accent} stroke="none" />
        <circle cx="86" cy="10" r="1.6" fill={ink} stroke="none" />
        {!compact && <rect x="4" y="40" width="26" height="14" fill={ink} stroke="none" />}
      </svg>
    );
  }

  if (kind === "market") {
    const tiles = [0.9, 0.55, 0.75, 0.35, 0.65, 0.2];
    return (
      <div className={`absolute inset-0 grid ${compact ? "grid-cols-2" : "grid-cols-3"} gap-[1.6cqw] pt-[10%]`}>
        {tiles.slice(0, compact ? 4 : 6).map((strength, index) => (
          <div key={index} className="relative" style={{ background: accent, opacity: index === 5 ? 0.25 : strength }}>
            <span className="absolute bottom-[8%] left-[8%] h-[8%] w-[40%]" style={{ background: "#fff", opacity: 0.8 }} />
          </div>
        ))}
      </div>
    );
  }

  if (kind === "books") {
    const spines = [70, 88, 60, 95, 78, 66, 90, 74, 84];
    return (
      <div className="absolute inset-0 flex items-end gap-[0.8cqw] px-[2%]">
        {spines.slice(0, compact ? 6 : 9).map((height, index) => (
          <span
            key={index}
            className="flex-1"
            style={{ height: `${height}%`, background: index === 3 ? accent : ink, opacity: index === 3 ? 1 : 0.55 + (index % 3) * 0.15 }}
          />
        ))}
      </div>
    );
  }

  if (kind === "chair") {
    return (
      <svg viewBox="0 0 100 62" {...common}>
        <rect x="52" y="6" width="6" height="30" fill={ink} />
        <rect x="34" y="32" width="30" height="5" fill={accent} />
        <rect x="36" y="37" width="3" height="20" fill={ink} />
        <rect x="59" y="37" width="3" height="20" fill={ink} />
        <rect x="14" y="20" width="12" height="4" fill={accent} opacity="0.5" transform="rotate(-18 20 22)" />
        {!compact && (
          <text x="80" y="58" fontSize="5" fill={ink}>
            3 / 7
          </text>
        )}
      </svg>
    );
  }

  if (kind === "festival") {
    const bands = [10, 4, 16, 7, 12];
    return (
      <div className="absolute inset-0 flex flex-col justify-end gap-[1cqw]">
        {!compact && (
          <span className="font-bold leading-none" style={{ fontSize: "12cqw", color: ink }}>
            소리상자
          </span>
        )}
        {bands.map((thickness, index) => (
          <span key={index} className="block" style={{ height: `${thickness}%`, background: index === 2 ? accent : ink, opacity: index === 2 ? 1 : 0.3, width: `${55 + index * 9}%` }} />
        ))}
      </div>
    );
  }

  // radio
  const bars = [30, 55, 80, 45, 95, 60, 35, 70, 50, 85, 40, 65, 25, 75];
  return (
    <div className="absolute inset-0 flex items-center gap-[4%]">
      <span className="aspect-square w-[26%] shrink-0 rounded-full" style={{ background: accent }} />
      <div className="flex h-[60%] flex-1 items-center gap-[0.8cqw]">
        {bars.slice(0, compact ? 8 : 14).map((height, index) => (
          <span key={index} className="flex-1" style={{ height: `${height}%`, background: ink, opacity: 0.6 }} />
        ))}
      </div>
    </div>
  );
}
