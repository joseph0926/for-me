import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

import { version } from "../package.json";
import { sources, tracks, type Os, type Tool } from "./guide";
import { duration, easeOut } from "./motion";
import { loadStatuses, readChoice, saveStatuses, writeChoice, type StepStatus, type Statuses } from "./saved";
import { StepList, triggerId } from "./StepList";

const osNames: Record<Os, string> = { mac: "Mac", windows: "Windows" };

function firstUnmarked(tool: Tool, statuses: Statuses) {
  const steps = tracks.find((track) => track.tool === tool)?.steps ?? [];
  return steps.find((step) => statuses[tool][step.id] === undefined)?.id;
}

export function App() {
  const [choice] = useState(readChoice);
  const [tool, setTool] = useState<Tool>(choice.tool);
  const [os, setOs] = useState<Os>(choice.os);
  const [statuses, setStatuses] = useState<Statuses>(loadStatuses);
  // 처음에는 아직 표시하지 않은 첫 단계만 펼친다. 도구마다 따로 기억한다.
  const [openByTool, setOpenByTool] = useState<Record<Tool, string[]>>(() => {
    const saved = loadStatuses();
    const open = (tool: Tool) => {
      const id = firstUnmarked(tool, saved);
      return id ? [id] : [];
    };
    return { claude: open("claude"), codex: open("codex") };
  });
  const reduce = useReducedMotion();

  useEffect(() => saveStatuses(statuses), [statuses]);
  useEffect(() => writeChoice(tool, os), [tool, os]);

  const track = tracks.find((candidate) => candidate.tool === tool) ?? tracks[0];
  const trackStatuses = statuses[tool];
  const total = track.steps.length;
  const doneCount = track.steps.filter((step) => trackStatuses[step.id] === "done").length;
  const skippedCount = track.steps.filter((step) => trackStatuses[step.id] === "skipped").length;
  const openIds = openByTool[tool];
  const allOpen = openIds.length === total;

  function setOpenIds(ids: string[]) {
    setOpenByTool((current) => ({ ...current, [tool]: ids }));
  }

  // 단계를 끝내거나 건너뛰면 그 단계를 접고, 뒤에서 아직 표시하지 않은 첫 단계를 펼쳐 초점을 옮긴다.
  function markStep(stepId: string, status: StepStatus | null) {
    const nextStatuses = { ...trackStatuses };
    if (status) nextStatuses[stepId] = status;
    else delete nextStatuses[stepId];
    setStatuses((current) => ({ ...current, [tool]: nextStatuses }));
    if (!status) return;

    const index = track.steps.findIndex((step) => step.id === stepId);
    const next = track.steps.slice(index + 1).find((step) => nextStatuses[step.id] === undefined);
    const remaining = openIds.filter((id) => id !== stepId);
    setOpenIds(next && !remaining.includes(next.id) ? [...remaining, next.id] : remaining);
    if (next) {
      requestAnimationFrame(() => {
        const trigger = document.getElementById(triggerId(next.id));
        trigger?.focus({ preventScroll: true });
        trigger?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
      });
    }
  }

  const passed = doneCount + skippedCount === total;
  const progressText = passed
    ? `${total}단계를 모두 지났습니다`
    : `${total}단계 중 ${doneCount}단계 끝냄`;

  return (
    <div className="mx-auto max-w-[46rem] px-5 pt-10 pb-16 sm:px-8 sm:pt-14">
      <header>
        <h1 className="font-title text-[28px] leading-tight font-semibold tracking-[-0.01em]">폰에서 컴퓨터 AI 맡기기</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">
          갤럭시 S25에서 컴퓨터의 Claude Code나 Codex에 일을 맡기고, 끝나면 알림을 받는 설정입니다.{" "}
          <span className="whitespace-nowrap">2026-12-09</span>에 읽은 공식 문서 기준입니다.
        </p>
      </header>

      <Tabs value={tool} onValueChange={(value) => setTool(value as Tool)} className="mt-8">
        {/* 좁은 화면에서는 컴퓨터 고르기가 다음 줄로 내려가므로 기준선을 탭 줄에 두어 고른 밑줄이 선 위에 앉게 한다 */}
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 sm:border-b sm:border-line">
          <TabsList aria-label="도구" className="w-full sm:w-auto sm:border-b-0">
            {tracks.map((candidate) => (
              <TabsTrigger key={candidate.tool} value={candidate.tool}>
                {candidate.name}
                {candidate.tool === tool && (
                  <motion.span
                    layoutId="tool-underline"
                    className="absolute inset-x-3 bottom-0 h-0.5 bg-accent"
                    transition={{ duration: duration.select, ease: easeOut }}
                  />
                )}
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="flex items-center gap-2 pb-2">
            <span id="os-label" className="text-[13px] font-semibold text-muted">
              컴퓨터
            </span>
            <ToggleGroup
              type="single"
              value={os}
              onValueChange={(value) => value && setOs(value as Os)}
              aria-labelledby="os-label"
            >
              {(Object.keys(osNames) as Os[]).map((candidate) => (
                <ToggleGroupItem key={candidate} value={candidate}>
                  {candidate === os && (
                    <motion.span
                      layoutId="os-fill"
                      className="absolute inset-0 rounded-[calc(var(--radius)-1px)] bg-accent"
                      transition={{ duration: duration.select, ease: easeOut }}
                    />
                  )}
                  <span className="relative">{osNames[candidate]}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </div>

        <div className="sticky top-0 z-10 -mx-5 flex items-center gap-4 border-b border-line bg-surface px-5 py-3 sm:-mx-8 sm:px-8">
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold tabular-nums" aria-live="polite">
              {progressText}
              {skippedCount > 0 && <span className="ml-2 font-normal text-muted">건너뜀 {skippedCount}</span>}
            </p>
            <div
              className="mt-1.5 h-1.5 overflow-hidden rounded-work bg-backdrop"
              role="progressbar"
              aria-label={`${track.name} 진행`}
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={doneCount}
            >
              <motion.div
                className="h-full bg-done"
                initial={false}
                animate={{ width: `${(doneCount / total) * 100}%` }}
                transition={{ duration: reduce ? 0 : duration.progress, ease: easeOut }}
              />
            </div>
          </div>
          <Button variant="text" className="px-0" onClick={() => setOpenIds(allOpen ? [] : track.steps.map((step) => step.id))}>
            {allOpen ? "모두 접기" : "모두 펼치기"}
          </Button>
        </div>

        {tracks.map((candidate) => (
          <TabsContent key={candidate.tool} value={candidate.tool}>
            <StepList
              steps={candidate.steps}
              os={os}
              statuses={statuses[candidate.tool]}
              openIds={openByTool[candidate.tool]}
              onOpenChange={setOpenIds}
              onMark={markStep}
            />
          </TabsContent>
        ))}
      </Tabs>

      <footer className="mt-14">
        <h2 className="text-[13px] font-semibold text-muted">출처</h2>
        <ul className="mt-2 space-y-1.5 text-[14px]">
          {sources.map((source) => (
            <li key={source.url}>
              <a href={source.url} className="text-accent underline decoration-1 underline-offset-4" target="_blank" rel="noreferrer">
                {source.name}
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-[13px] text-muted">가이드 버전 {version}</p>
      </footer>
    </div>
  );
}
