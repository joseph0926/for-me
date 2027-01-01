import type { ReactNode } from "react";

import { pickSubtitle, player, type SubtitleState } from "../api";
import { IconButton } from "./Button";
import { CheckIcon, MinusIcon, PlusIcon } from "./Icons";

const delayStepMs = 100;
const sizeStep = 2;

const delayName = (ms: number) => (ms === 0 ? "그대로" : `${(Math.abs(ms) / 1000).toFixed(1)}초 ${ms > 0 ? "늦게" : "빠르게"}`);

export function SubtitlePanel({ subtitle }: { subtitle: SubtitleState }) {
  const { active, external } = subtitle;
  const several = (external?.languages.length ?? 0) > 1;
  const choices: { key: string; label: string; on: boolean; choose: () => void }[] = [
    { key: "off", label: "끄기", on: active.kind === "off", choose: () => void player.subtitleOff() },
    ...(external && !several
      ? [{ key: "external", label: external.name, on: active.kind === "external", choose: () => void player.subtitleExternal(null) }]
      : []),
    ...(external && several
      ? external.languages.map((language) => ({
          key: `external:${language.id}`,
          label: `${language.label || language.id} (자막 파일)`,
          on: active.kind === "external" && external.language === language.id,
          choose: () => void player.subtitleExternal(language.id),
        }))
      : []),
    ...subtitle.embedded.map((track) => ({
      key: `embedded:${track.id}`,
      label: track.label,
      on: active.kind === "embedded" && active.id === track.id,
      choose: () => void player.subtitleEmbedded(track.id),
    })),
  ];
  return (
    <div className="w-72 p-2" onKeyDown={(event) => event.key !== "Tab" && event.stopPropagation()}>
      <div role="radiogroup" aria-label="자막" className="max-h-56 overflow-y-auto">
        {choices.map((choice) => (
          <button
            key={choice.key}
            type="button"
            role="radio"
            aria-checked={choice.on}
            onClick={choice.choose}
            className="flex min-h-[34px] w-full items-center gap-3 rounded-[4px] px-2 py-1 text-left text-[14px] hover:bg-hover focus-visible:outline-offset-[-2px]"
          >
            <span className="min-w-0 flex-1 truncate" title={choice.label}>{choice.label}</span>
            {choice.on && <CheckIcon size={16} />}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={async () => {
          const path = await pickSubtitle();
          if (path) void player.loadSubtitle(path);
        }}
        className="flex min-h-[34px] w-full items-center rounded-[4px] px-2 text-left text-[14px] text-muted hover:bg-hover hover:text-ink focus-visible:outline-offset-[-2px]"
      >
        자막 파일 열기
      </button>
      {subtitle.failure && (
        <p role="alert" className="px-2 pb-1 text-[13px] text-error">
          {subtitle.failure === "invalid" ? "자막으로 읽을 수 없는 파일이에요" : "자막 파일을 열지 못했어요"}
        </p>
      )}
      <div className="mt-3">
        <Stepper
          name="시각"
          tipAbove
          value={delayName(subtitle.delayMs)}
          onReset={() => void player.setSubtitleDelay(0)}
          less={{ label: "0.1초 빠르게", run: () => void player.setSubtitleDelay(subtitle.delayMs - delayStepMs) }}
          more={{ label: "0.1초 늦게", run: () => void player.setSubtitleDelay(subtitle.delayMs + delayStepMs) }}
        />
        <Stepper
          name="크기"
          value={`${subtitle.size}`}
          onReset={() => void player.setSubtitleSize(20)}
          less={{ label: "작게", run: () => void player.setSubtitleSize(subtitle.size - sizeStep), disabled: subtitle.size <= 12 }}
          more={{ label: "크게", run: () => void player.setSubtitleSize(subtitle.size + sizeStep), disabled: subtitle.size >= 40 }}
        />
      </div>
    </div>
  );
}

interface Step {
  label: string;
  run: () => void;
  disabled?: boolean;
}

export function Stepper({ name, label = `자막 ${name}`, value, onReset, less, more, tipAbove = false }: { tipAbove?: boolean; name: string; label?: string; value: ReactNode; onReset: () => void; less: Step; more: Step }) {
  return (
    <div role="group" aria-label={label} className="flex h-10 items-center pl-2 text-[14px]">
      <span className="flex-1 text-muted">{name}</span>
      <IconButton label={less.label} tipAbove={tipAbove} disabled={less.disabled} onClick={less.run}><MinusIcon size={16} /></IconButton>
      <button type="button" aria-label={`${name} 처음 값으로, 지금 ${value}`} onClick={onReset} className="h-9 w-[92px] rounded-[4px] text-center tabular-nums hover:bg-hover">
        {value}
      </button>
      <IconButton label={more.label} tipAbove={tipAbove} tipAlign="right" disabled={more.disabled} onClick={more.run}><PlusIcon size={16} /></IconButton>
    </div>
  );
}
