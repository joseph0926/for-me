import { Check, ChevronDown, CircleCheck } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useId, useState, type ReactNode } from "react";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { CommandBlock } from "./CommandBlock";
import { forOs, partNames, type Os, type Part, type Step, type Trouble } from "./guide";
import { duration, easeOut } from "./motion";
import { RichText } from "./RichText";
import type { StepStatus } from "./saved";

export function triggerId(stepId: string) {
  return `step-${stepId}`;
}

interface NumberedStep {
  step: Step;
  number: number;
}

// 단계를 준비, 설정, 확인, 매일 쓰기 묶음으로 나눈다. 번호는 묶음을 넘어 이어진다.
function groupByPart(steps: Step[]) {
  const groups: { part: Part; items: NumberedStep[] }[] = [];
  steps.forEach((step, index) => {
    const item = { step, number: index + 1 };
    const last = groups.at(-1);
    if (last?.part === step.part) last.items.push(item);
    else groups.push({ part: step.part, items: [item] });
  });
  return groups;
}

// 번호 원과 세로선으로 이은 단계 목록. 단계마다 따로 펼치고, 펼친 단계 안에 끝냄과 건너뛰기를 둔다.
export function StepList({
  steps,
  os,
  statuses,
  openIds,
  onOpenChange,
  onMark,
}: {
  steps: Step[];
  os: Os;
  statuses: Record<string, StepStatus>;
  openIds: string[];
  onOpenChange: (ids: string[]) => void;
  onMark: (stepId: string, status: StepStatus | null) => void;
}) {
  const headingPrefix = useId();

  return (
    <Accordion type="multiple" value={openIds} onValueChange={onOpenChange} className="mt-8">
      {groupByPart(steps).map((group) => {
        const headingId = `${headingPrefix}-${group.part}`;
        return (
          <section key={group.part} aria-labelledby={headingId} className="mt-4 first:mt-0">
            <h2 id={headingId} className="mb-4 text-[13px] font-semibold text-muted">
              {partNames[group.part]}
            </h2>
            <ol>
              {group.items.map(({ step, number }, index) => (
                <StepItem
                  key={step.id}
                  step={step}
                  number={number}
                  isLast={index === group.items.length - 1}
                  os={os}
                  status={statuses[step.id]}
                  open={openIds.includes(step.id)}
                  onMark={(status) => onMark(step.id, status)}
                />
              ))}
            </ol>
          </section>
        );
      })}
    </Accordion>
  );
}

function StepItem({
  step,
  number,
  isLast,
  os,
  status,
  open,
  onMark,
}: {
  step: Step;
  number: number;
  isLast: boolean;
  os: Os;
  status: StepStatus | undefined;
  open: boolean;
  onMark: (status: StepStatus | null) => void;
}) {
  const unverified = step.unverified ? forOs(step.unverified, os) : null;

  return (
    <AccordionItem value={step.id} asChild>
      <li className="relative grid scroll-mt-24 grid-cols-[2.25rem_1fr] gap-x-3 pb-7">
        {!isLast && <span aria-hidden className="absolute top-9 bottom-1 left-[1.125rem] w-px -translate-x-1/2 bg-line" />}
        <Marker number={number} status={status} />
        <div className="min-w-0">
          <AccordionTrigger id={triggerId(step.id)} className="w-full scroll-mt-24 rounded-work pt-1">
            <span className="flex min-w-0 flex-col">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-[17px] leading-snug font-semibold">{forOs(step.title, os)}</span>
                <AnimatePresence initial={false}>
                  {status === "skipped" && <Tag key="skipped" tone="skipped" label="건너뜀" />}
                </AnimatePresence>
                {unverified && <Tag tone="unverified" label={unverified.label} />}
              </span>
              <span className="mt-1 inline-flex items-center gap-1 text-[14px] text-accent">
                <ChevronDown
                  aria-hidden
                  className="size-4 transition-transform duration-200 ease-[var(--ease-out)] group-data-[state=open]:rotate-180"
                />
                {open ? "접기" : "보기"}
              </span>
            </span>
          </AccordionTrigger>
          <AccordionContent>
            <Collapse open={open}>
              <div className="space-y-5 pt-3 pb-1 text-[15.5px] leading-[1.7]">
                {step.why && (
                  <p>
                    <RichText text={forOs(step.why, os)} />
                  </p>
                )}
                <Actions step={step} os={os} />
                <Checks items={forOs(step.checks, os)} />
                {step.trouble && <TroubleList items={forOs(step.trouble, os)} os={os} />}
                {unverified && (
                  <p className="rounded-work bg-unverified-bg px-3 py-2 text-[14px] leading-relaxed text-unverified-ink">
                    <RichText text={unverified.reason} />
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {status !== "done" && <Button onClick={() => onMark("done")}>끝냈어요</Button>}
                  {status === "done" && (
                    <Button variant="text" className="px-0" onClick={() => onMark(null)}>
                      끝낸 표시 지우기
                    </Button>
                  )}
                  {status === undefined && (
                    <Button variant="text" onClick={() => onMark("skipped")}>
                      건너뛰기
                    </Button>
                  )}
                  {status === "skipped" && (
                    <Button variant="text" onClick={() => onMark(null)}>
                      건너뜀 지우기
                    </Button>
                  )}
                </div>
              </div>
            </Collapse>
          </AccordionContent>
        </div>
      </li>
    </AccordionItem>
  );
}

function BlockLabel({ children }: { children: ReactNode }) {
  return <h3 className="mb-2 text-[13px] font-semibold text-muted">{children}</h3>;
}

// 따라 하기: 손으로 할 일을 순서대로 적고, 명령이 있는 줄은 그 아래에 복사 블록을 둔다.
function Actions({ step, os }: { step: Step; os: Os }) {
  const actions = forOs(step.actions, os);
  return (
    <div>
      <BlockLabel>따라 하기</BlockLabel>
      <ol className="space-y-3">
        {actions.map((action, index) => {
          const text = forOs(action.text, os);
          const command = action.command;
          return (
            <li key={text} className="grid grid-cols-[1.5rem_1fr]">
              <span className="text-muted tabular-nums">{index + 1}.</span>
              <div className="min-w-0 space-y-2.5">
                <p>
                  <RichText text={text} />
                </p>
                {command && (
                  <CommandBlock
                    where={forOs(command.where, os)}
                    code={forOs(command.code, os)}
                    after={command.after ? forOs(command.after, os) : undefined}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Checks({ items }: { items: string[] }) {
  return (
    <div>
      <BlockLabel>됐는지 확인</BlockLabel>
      <ul className="space-y-1.5">
        {items.map((item) => (
          <li key={item} className="grid grid-cols-[1.5rem_1fr]">
            <CircleCheck aria-hidden className="mt-[0.35em] size-4 text-done" />
            <span>
              <RichText text={item} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// 안 될 때: 대부분은 필요 없으므로 접어 두고, 열면 증상과 해결을 짝으로 보인다.
function TroubleList({ items, os }: { items: Trouble[]; os: Os }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
        className="inline-flex items-center gap-1 rounded-work text-[14px] font-semibold text-accent"
      >
        안 될 때
        <ChevronDown
          aria-hidden
          className={cn("size-4 transition-transform duration-200 ease-[var(--ease-out)]", open && "rotate-180")}
        />
      </button>
      <div id={panelId}>
        <Collapse open={open}>
          <dl className="space-y-3 pt-2">
            {items.map((item) => (
              <div key={item.problem}>
                <dt className="font-semibold">
                  <RichText text={item.problem} />
                </dt>
                <dd>
                  <RichText text={forOs(item.fix, os)} />
                </dd>
              </div>
            ))}
          </dl>
        </Collapse>
      </div>
    </div>
  );
}

// 번호 원. 끝내면 체크로 바뀌고, 건너뛰면 점선이 된다.
function Marker({ number, status }: { number: number; status: StepStatus | undefined }) {
  const look = status ?? "todo";
  return (
    <div className="relative flex h-9 items-start justify-center bg-surface">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={look}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.8 }}
          transition={{ duration: duration.check, ease: easeOut }}
          className={cn(
            "mt-0.5 flex size-8 items-center justify-center rounded-full text-[14px] font-semibold tabular-nums",
            look === "todo" && "border-2 border-ink bg-surface",
            look === "done" && "bg-done text-on-done",
            look === "skipped" && "border-2 border-dashed border-skipped-ink bg-surface text-skipped-ink",
          )}
        >
          {look === "done" ? <Check className="size-4" strokeWidth={3} aria-label="끝냄" /> : number}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

function Tag({ tone, label }: { tone: "skipped" | "unverified"; label: string }) {
  return (
    <motion.span
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: duration.tag, ease: easeOut }}
      className={cn(
        "rounded-[3px] px-1.5 py-0.5 text-[12px] leading-none font-semibold",
        tone === "skipped" ? "bg-skipped-bg text-skipped-ink" : "bg-unverified-bg text-unverified-ink",
      )}
    >
      {label}
    </motion.span>
  );
}

// 펼침과 접힘은 높이 220ms, 안의 내용은 이동 없이 opacity만 160ms. 모션 줄이기에서는 높이를 바꾸지 않는다.
function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const reduce = useReducedMotion();
  const shut = reduce ? { opacity: 0 } : { height: 0, opacity: 0 };
  const shown = reduce ? { opacity: 1 } : { height: "auto", opacity: 1 };
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="content"
          initial={shut}
          animate={shown}
          exit={shut}
          transition={{
            height: { duration: duration.expand, ease: easeOut },
            opacity: { duration: duration.reveal, ease: easeOut },
          }}
          // 높이 전환에 overflow-hidden이 필요하다. 바깥으로 2px 띄운 초점 테두리(4px)가 잘리지 않게 양옆으로 4px 넓히고 안쪽을 그만큼 채운다.
          className="-mx-1 overflow-hidden px-1"
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
