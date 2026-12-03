import { motion, useReducedMotion, useSpring } from "motion/react";
import { type PointerEvent, useState } from "react";

import { CropMarks } from "./CropMarks";
import { findProject, projects } from "./data";
import { previewFollow, previewToggle } from "./motion";
import { routeHref } from "./route";
import { ScreenArt } from "./ScreenArt";

// 상세에서 돌아왔을 때 방금 본 줄을 찾는 id
export function workRowId(slug: string) {
  return `work-${slug}`;
}

// r1의 작업 목록: 사진 없이 큰 글자 줄. 마우스를 올리면 그 줄이 흐려지고 커서를 따라 작업 화면 미리보기와
// 원형 '보기'가 뜬다(보조 연출 2). 휴대폰 너비에는 커서가 없어 이름 아래에 작은 화면을 바로 둔다.
export function WorkList() {
  const reduceMotion = useReducedMotion() ?? false;
  // 미리보기가 사라지는 동안에도 마지막 작업 화면을 보여 주도록 고른 작업과 보임을 따로 둔다
  const [previewSlug, setPreviewSlug] = useState(projects[0].slug);
  const [previewVisible, setPreviewVisible] = useState(false);
  const pointerX = useSpring(0, previewFollow);
  const pointerY = useSpring(0, previewFollow);
  const previewProject = findProject(previewSlug) ?? projects[0];

  function showPreview(slug: string, event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    if (!previewVisible) {
      pointerX.jump(event.clientX);
      pointerY.jump(event.clientY);
    }
    setPreviewSlug(slug);
    setPreviewVisible(true);
  }

  function followPointer(event: PointerEvent) {
    // 모션 줄이기면 미리보기는 들어온 자리에 머물고 따라오지 않는다
    if (reduceMotion || event.pointerType !== "mouse") return;
    pointerX.set(event.clientX);
    pointerY.set(event.clientY);
  }

  return (
    <section id="work" aria-labelledby="work-title" className="mx-auto max-w-[calc(1280px+12vw)] scroll-mt-20 px-[6vw] pb-24 pt-20">
      <h2 id="work-title" className="text-[13px] font-bold text-muted">
        최근 작업
      </h2>
      <ul onPointerMove={followPointer} onPointerLeave={() => setPreviewVisible(false)} className="mt-6 border-b border-line">
        {projects.map((project) => (
          <li key={project.slug} className="border-t border-line">
            <a
              id={workRowId(project.slug)}
              href={routeHref({ page: "case", slug: project.slug })}
              onPointerEnter={(event) => showPreview(project.slug, event)}
              className="group flex flex-col gap-5 py-9 transition-colors duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:text-muted md:flex-row md:items-center md:justify-between md:px-[8%] md:py-14"
            >
              <span className="font-title text-[34px] leading-none md:text-[64px]">{project.name}</span>
              <span className="text-[15px] md:text-base">{project.role}</span>
              <CropMarks className="m-2.5 max-w-[22rem] md:hidden">
                <ScreenArt project={project} />
              </CropMarks>
            </a>
          </li>
        ))}
      </ul>

      <motion.div
        aria-hidden
        className="pointer-events-none fixed left-0 top-0 z-30 hidden md:block"
        style={{ x: pointerX, y: pointerY }}
      >
        <motion.div
          className="relative w-[380px] -translate-x-1/2 -translate-y-1/2 bg-backdrop p-6"
          initial={false}
          animate={{ scale: previewVisible ? 1 : 0.6, opacity: previewVisible ? 1 : 0 }}
          transition={previewToggle}
        >
          <ScreenArt project={previewProject} />
          <span className="absolute left-1/2 top-1/2 grid size-[88px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-accent text-[15px] font-bold text-on-accent">
            보기
          </span>
        </motion.div>
      </motion.div>
    </section>
  );
}
