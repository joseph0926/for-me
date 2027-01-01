// 재생 화면. 영상은 이 웹 화면 아래 층에 그려지고, 여기서는 조작과 자막만 그린다.
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { fineRate, nextRate, pickVideo, player, rates, type Fit, type PlayerState, type Session } from "../api";
import { clock, rateName } from "../format";
import { Button, IconButton } from "./Button";
import {
  BackIcon, ExitFullscreenIcon, FitIcon, FullscreenIcon, MutedIcon, NextIcon, PauseIcon, PlayIcon, SkipIcon, SubtitleIcon, VolumeIcon,
} from "./Icons";
import { easeOut, Popover } from "./Menu";
import { SeekBar } from "./SeekBar";
import { Stepper, SubtitlePanel } from "./SubtitlePanel";
import { VolumeSlider } from "./VolumeSlider";

const hideAfterMs = 2000;
const resumeNoticeMs = 4000;
const flashMs = 700;
const skipMs = 10_000;
const spinnerAfterMs = 500;

const fits: { value: Fit; label: string }[] = [
  { value: "contain", label: "맞춤" },
  { value: "cover", label: "채우기" },
  { value: "stretch", label: "늘이기" },
];

interface PlayerScreenProps {
  state: PlayerState;
  session: Session;
  positionMs: number;
  subtitleText: string;
  onClose: () => void;
}

export function PlayerScreen({ state, session, positionMs, subtitleText, onClose }: PlayerScreenProps) {
  const root = useRef<HTMLDivElement>(null);
  const [awake, setAwake] = useState(true);
  const [holding, setHolding] = useState(false); // 끌거나 메뉴를 연 동안에는 조작을 숨기지 않는다.
  const [fullscreen, setFullscreen] = useState(false);
  const [flash, setFlash] = useState<{ id: number; text: string } | null>(null);
  const hideTimer = useRef(0);
  const { durationMs } = session;
  const failed = session.failure !== null;
  const visible = awake || holding || session.paused || session.ended || failed;

  const wake = () => {
    setAwake(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setAwake(false), hideAfterMs);
  };
  const say = (text: string) => setFlash((before) => ({ id: (before?.id ?? 0) + 1, text }));
  const toggle = () => {
    wake();
    void player.setPaused(!session.paused && !session.ended);
  };
  const skip = (delta: number) => {
    const target = positionMs + delta;
    if (target <= 0) say("영상 처음");
    else if (durationMs > 0 && target >= durationMs) say("영상 끝");
    else say(delta > 0 ? "10초 앞으로" : "10초 뒤로");
    void player.skip(delta);
  };
  const changeVolume = async (step: number) => say(`음량 ${await player.changeVolume(step)}`);
  const toggleMuted = () => {
    say(state.muted ? `음량 ${state.volume}` : "소리 끔");
    void player.setVolume(state.volume, !state.muted);
  };
  const changeRate = (direction: 1 | -1) => {
    const next = nextRate(state.rate, direction);
    say(`${rateName(next)}배`);
    void player.setRate(next);
  };
  const changeFullscreen = async (next: boolean) => {
    await getCurrentWindow().setFullscreen(next);
    setFullscreen(next);
    wake();
  };
  const toggleSubtitle = () => {
    const { active, external, embedded } = session.subtitle;
    if (active.kind !== "off") {
      say("자막 끔");
      void player.subtitleOff();
    } else if (external || embedded.length > 0) {
      say("자막 켬");
      void (external ? player.subtitleExternal(null) : player.subtitleEmbedded(embedded[0].id));
    } else {
      say("자막 없음");
    }
  };
  const close = async () => {
    if (fullscreen) await changeFullscreen(false);
    onClose();
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    // Tab으로 고른 버튼의 Space와 Enter는 그 버튼이 받는다.
    const onButton = event.target instanceof HTMLButtonElement;
    if (onButton && (event.key === " " || event.key === "Enter")) return;
    if (event.key === "Escape") {
      event.preventDefault();
      if (fullscreen) void changeFullscreen(false);
      else void close();
      return;
    }
    if (failed) return;
    // 한글 입력 상태에서도 듣도록 글자가 아니라 자판 위치로 본다.
    const run: Record<string, () => void> = {
      Space: toggle,
      KeyK: toggle,
      ArrowLeft: () => skip(-skipMs),
      ArrowRight: () => skip(skipMs),
      ArrowUp: () => void changeVolume(5),
      ArrowDown: () => void changeVolume(-5),
      Home: () => void player.seek(0),
      KeyM: toggleMuted,
      KeyF: () => void changeFullscreen(!fullscreen),
      KeyC: toggleSubtitle,
      KeyN: () => void (session.nextTitle && player.openNext()),
      BracketLeft: () => changeRate(-1),
      BracketRight: () => changeRate(1),
    };
    const action = run[event.code];
    if (!action) return;
    // 누르고 있을 때 되풀이해도 되는 것은 이동과 음량뿐이다.
    if (event.repeat && !event.code.startsWith("Arrow")) return;
    event.preventDefault();
    wake();
    action();
  });

  useEffect(() => {
    root.current?.focus();
    hideTimer.current = window.setTimeout(() => setAwake(false), hideAfterMs);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(hideTimer.current);
    };
  }, []);

  useEffect(() => {
    void player.liftSubtitle(visible);
  }, [visible]);

  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(null), flashMs);
    return () => window.clearTimeout(timer);
  }, [flash]);

  if (failed) return <Failure session={session} onClose={() => void close()} />;

  const { subtitle } = session;
  // 끝까지 보면 다음 재생을 위해 위치는 0으로 돌아가지만, 화면에는 마지막 장면이 있으므로 끝을 보인다.
  const shownMs = session.ended ? durationMs : positionMs;
  return (
    <div
      ref={root}
      tabIndex={-1}
      className={`absolute inset-0 overflow-hidden outline-none! ${visible ? "" : "cursor-none"}`}
      onPointerMove={wake}
      onWheel={(event) => {
        if (event.deltaY !== 0) void changeVolume(event.deltaY < 0 ? 5 : -5);
      }}
      // 마우스로 누른 버튼에 초점이 남으면 다음 Space가 그 버튼을 또 누른다.
      onMouseDown={(event) => event.preventDefault()}
    >
      <div className="absolute inset-0" onClick={toggle} onDoubleClick={() => void changeFullscreen(!fullscreen)} />

      {subtitleText && (
        <p
          aria-live="off"
          className="pointer-events-none absolute inset-x-[6%] text-center leading-[1.35] font-semibold whitespace-pre-line text-white transition-[bottom] duration-200 ease-out"
          style={{
            bottom: visible ? "calc(108px + 1vh)" : "6vh",
            fontSize: `max(16px, ${subtitle.size * 0.23}vh)`,
            textShadow: "0 0 3px #000, 0 0 3px #000, 0 1px 6px rgb(0 0 0 / 0.9)",
          }}
        >
          {subtitleText}
        </p>
      )}

      <Loading active={session.loading} />
      <AnimatePresence>
        {flash && (
          <motion.span
            key="flash"
            role="status"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12, ease: easeOut }}
            className="pointer-events-none absolute top-[18%] left-1/2 -translate-x-1/2 rounded-md bg-black/70 px-3.5 py-1.5 font-semibold text-white tabular-nums"
          >
            {flash.text}
          </motion.span>
        )}
      </AnimatePresence>

      {session.ended && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-black/60 pb-16">
          <Button primary icon={<PlayIcon size={16} />} onClick={() => void player.setPaused(false)}>처음부터 다시 보기</Button>
          {session.nextTitle && (
            <button type="button" onClick={() => void player.openNext()} className="pressable flex max-w-[70%] flex-col items-center rounded-md px-5 py-3 hover:bg-hover">
              <span className="text-[13px] text-muted">다음 영상</span>
              <span className="line-clamp-2 text-center text-[16px] font-[650]">{session.nextTitle}</span>
            </button>
          )}
        </div>
      )}

      <motion.div
        initial={false}
        animate={{ opacity: visible ? 1 : 0 }}
        transition={{ duration: 0.2, ease: easeOut }}
        inert={!visible}
        className="pointer-events-none absolute inset-0"
      >
        <div className={`absolute inset-x-0 top-0 flex items-center gap-2 bg-linear-to-b from-black/70 to-transparent px-4 pt-3 pb-10 ${visible ? "*:pointer-events-auto" : ""}`}>
          <IconButton label="목록으로" onClick={() => void close()}><BackIcon /></IconButton>
          <h1 className="min-w-0 flex-1 truncate text-[16px] font-[650]">{session.title}</h1>
        </div>
        <div className={`absolute inset-x-0 bottom-0 bg-linear-to-t from-black/80 to-transparent px-5 pt-14 pb-3 ${visible ? "*:pointer-events-auto" : ""}`}>
          <SeekBar positionMs={shownMs} durationMs={durationMs} onDragging={setHolding} />
          <div className="mt-1 flex items-center gap-1">
            <IconButton label={session.paused || session.ended ? "재생" : "일시정지"} tipAbove className="size-11" onClick={toggle}>
              {session.paused || session.ended ? <PlayIcon size={26} /> : <PauseIcon size={26} />}
            </IconButton>
            <IconButton label="10초 뒤로" tipAbove onClick={() => skip(-skipMs)}><SkipIcon back /></IconButton>
            <IconButton label="10초 앞으로" tipAbove onClick={() => skip(skipMs)}><SkipIcon /></IconButton>
            {session.nextTitle && (
              <IconButton label="다음 영상" tipAbove onClick={() => void player.openNext()}><NextIcon /></IconButton>
            )}
            <span className="ml-2 text-[14px] whitespace-nowrap tabular-nums">{clock(shownMs)} / {clock(durationMs)}</span>
            <span className="flex-1" />
            <IconButton label={state.muted ? "소리 켜기" : "소리 끄기"} tipAbove onClick={toggleMuted}>
              {state.muted || state.volume === 0 ? <MutedIcon /> : <VolumeIcon />}
            </IconButton>
            <VolumeSlider volume={state.muted ? 0 : state.volume} onChange={(volume) => void player.setVolume(volume, false)} />
            <Popover
              above
              releaseFocus
              label="자막"
              onOpenChange={setHolding}
              trigger={(props) => (
                <IconButton label="자막" tipAbove className={subtitle.active.kind === "off" ? "text-muted" : ""} {...props}><SubtitleIcon /></IconButton>
              )}
            >
              <SubtitlePanel subtitle={subtitle} />
            </Popover>
            <Popover
              above
              releaseFocus
              label="재생 속도"
              onOpenChange={setHolding}
              trigger={(props) => (
                <IconButton label="재생 속도" tipAbove className="w-12! text-[14px] font-semibold tabular-nums" {...props}>{rateName(state.rate)}x</IconButton>
              )}
            >
              <Segments
                name="재생 속도"
                options={rates.map((rate) => ({ value: rate, label: rateName(rate) }))}
                value={state.rate}
                onChange={(rate) => void player.setRate(rate)}
              />
              <Stepper
                name="세밀하게"
                label="재생 속도 0.05배씩"
                tipAbove
                value={`${rateName(state.rate)}x`}
                onReset={() => void player.setRate(1)}
                less={{ label: "0.05배 느리게", run: () => void player.setRate(fineRate(state.rate, -1)), disabled: state.rate <= rates[0] }}
                more={{ label: "0.05배 빠르게", run: () => void player.setRate(fineRate(state.rate, 1)), disabled: state.rate >= rates[rates.length - 1] }}
              />
            </Popover>
            <Popover
              above
              releaseFocus
              label="화면 채우기"
              onOpenChange={setHolding}
              trigger={(props) => <IconButton label="화면 채우기" tipAbove {...props}><FitIcon /></IconButton>}
            >
              <Segments name="화면 채우기" options={fits} value={state.fit} onChange={(fit) => void player.setFit(fit)} />
            </Popover>
            <IconButton label={fullscreen ? "전체 화면 끝내기" : "전체 화면"} tipAbove tipAlign="right" onClick={() => void changeFullscreen(!fullscreen)}>
              {fullscreen ? <ExitFullscreenIcon /> : <FullscreenIcon />}
            </IconButton>
          </div>
        </div>
      </motion.div>

      <ResumeNotice key={session.path} fromMs={session.resumedFromMs} ready={!session.loading} />
    </div>
  );
}

interface SegmentsProps<T> {
  name: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

function Segments<T extends string | number>({ name, options, value, onChange }: SegmentsProps<T>) {
  const index = options.findIndex((option) => option.value === value);
  return (
    <div
      role="radiogroup"
      aria-label={name}
      className="relative flex"
      onKeyDown={(event) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!step || index < 0) return;
        event.preventDefault();
        event.stopPropagation();
        const next = options[index + step];
        if (!next) return;
        onChange(next.value);
        event.currentTarget.querySelectorAll<HTMLElement>("button")[index + step]?.focus();
      }}
    >
      {options.map((option, position) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={position === Math.max(0, index) ? 0 : -1}
          onClick={() => onChange(option.value)}
          className={`h-10 w-14 rounded-[4px] text-[14px] tabular-nums hover:bg-hover focus-visible:outline-offset-[-2px] ${option.value === value ? "font-[650] text-ink" : "text-muted"}`}
        >
          {option.label}
        </button>
      ))}
      {index >= 0 && (
        <span
          aria-hidden="true"
          className="absolute bottom-0.5 left-0 h-0.5 w-14 px-3 transition-transform duration-200 ease-out"
          style={{ transform: `translateX(${index * 100}%)` }}
        >
          <span className="block h-full rounded-full bg-ink" />
        </span>
      )}
    </div>
  );
}

// 금방 열리는 영상에서는 표시가 번쩍이지 않게 잠시 기다렸다가 보인다.
function Loading({ active }: { active: boolean }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => setShown(true), spinnerAfterMs);
    return () => {
      window.clearTimeout(timer);
      setShown(false);
    };
  }, [active]);
  if (!active || !shown) return null;
  return <p role="status" className="pointer-events-none absolute inset-0 grid place-items-center text-muted">여는 중</p>;
}

function ResumeNotice({ fromMs, ready }: { fromMs: number; ready: boolean }) {
  const [over, setOver] = useState(false);
  const [held, setHeld] = useState(false);
  const active = ready && fromMs > 0 && !over;
  useEffect(() => {
    if (!active || held) return;
    const timer = window.setTimeout(() => setOver(true), resumeNoticeMs);
    return () => window.clearTimeout(timer);
  }, [active, held]);
  return (
    <AnimatePresence>
      {active && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: easeOut }}
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          className="absolute bottom-28 left-5 flex items-center gap-1 rounded-md bg-raised py-1.5 pr-1.5 pl-4 text-[14px] shadow-(--shadow)"
        >
          <span className="tabular-nums" role="status">{clock(fromMs)}부터 이어서 재생해요</span>
          <button
            type="button"
            onClick={() => {
              setOver(true);
              void player.seek(0);
            }}
            className="pressable h-9 rounded-md px-3 font-[650] hover:bg-hover"
          >
            처음부터
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Failure({ session, onClose }: { session: Session; onClose: () => void }) {
  const missing = session.failure === "missing";
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  return (
    <div role="alert" className="absolute inset-0 grid place-items-center bg-surface p-8">
      <div className="max-w-[560px]">
        <h1 className="text-[21px] font-[650]">{missing ? "파일을 찾을 수 없어요" : "재생할 수 없는 파일이에요"}</h1>
        <p className="mt-2">
          {missing
            ? "파일을 옮겼거나 지웠을 수 있어요. 옮긴 파일을 다시 선택하면 보던 위치부터 이어서 재생해요."
            : "파일이 손상됐거나 지원하지 않는 형식이에요."}
        </p>
        <p className="mt-3 text-[13px] text-muted select-text [overflow-wrap:anywhere]">{session.path}</p>
        <div className="mt-6 flex gap-2">
          {missing ? (
            <Button
              ref={first}
              primary
              onClick={async () => {
                const path = await pickVideo();
                if (path) void player.reopenMoved(session.path, path);
              }}
            >
              파일 다시 선택
            </Button>
          ) : (
            <Button ref={first} primary onClick={() => void player.open(session.path)}>다시 시도</Button>
          )}
          <Button onClick={onClose}>목록으로</Button>
        </div>
      </div>
    </div>
  );
}
