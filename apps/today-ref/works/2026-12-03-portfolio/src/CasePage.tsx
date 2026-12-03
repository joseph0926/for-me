import { CropMarks } from "./CropMarks";
import type { Project } from "./data";
import { routeHref } from "./route";
import { type ArtView, ScreenArt } from "./ScreenArt";

const views: ArtView[] = ["home", "detail", "mobile"];

// 상세와 없는 작업 쪽에서 목록으로 돌아가는 링크는 같은 이름과 모양으로 둔다
const backToListLabel = "← 모든 작업";
const backToListClass = "text-[13px] font-bold text-muted hover:text-ink";

// r8의 작업 상세: 왼쪽 단의 이름, 요약, 설명, 사실 표는 고정되고 오른쪽 단만 스크롤되며 결과 화면이 쌓인다.
export function CasePage({ project }: { project: Project }) {
  const facts = [
    ["고객", project.facts.client],
    ["분야", project.facts.field],
    ["연도", project.facts.year],
    ["역할", project.facts.role],
    ["결과물", project.facts.deliverables],
  ];

  return (
    <article className="mx-auto max-w-[calc(1280px+12vw)] px-[6vw] pb-24 pt-28 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-20">
      <div className="lg:sticky lg:top-28 lg:self-start">
        <a href={routeHref({ page: "home", section: "work" })} className={backToListClass}>
          {backToListLabel}
        </a>
        <h1 className="mt-6 font-title text-[40px] leading-[1.1] md:text-[56px]">{project.name}</h1>
        <p className="mt-5 text-xl leading-snug md:text-[22px]">{project.summary}</p>
        <p className="mt-5 leading-[1.75] text-muted">{project.description}</p>
        <dl className="mt-10 border-t border-line">
          {facts.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[6rem_1fr] gap-4 border-b border-line py-3.5">
              <dt className="text-[13px] font-bold text-muted">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-16 flex flex-col gap-16 lg:mt-0">
        {views.map((view) => (
          <CropMarks key={view} className="m-2.5">
            <ScreenArt project={project} view={view} />
          </CropMarks>
        ))}
      </div>
    </article>
  );
}

export function MissingCase() {
  return (
    <div className="mx-auto max-w-[calc(1280px+12vw)] px-[6vw] pb-24 pt-32">
      <h1 className="font-title text-[40px]">없는 작업입니다</h1>
      <p className="mt-4 text-muted">주소가 바뀌었거나 지워진 작업입니다.</p>
      <a href={routeHref({ page: "home", section: "work" })} className={`mt-8 inline-block ${backToListClass}`}>
        {backToListLabel}
      </a>
    </div>
  );
}
