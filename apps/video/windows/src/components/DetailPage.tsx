import { useEffect, useRef, useState } from "react";

import { api, type Blocked, type Details, type Video } from "../api";
import { channelName, clock, codecName, dayName, fileSize, folderOf } from "../format";
import { reasonText, useLibrary, useLoaded } from "../library";
import { Button, IconButton, TrashButton } from "./Button";
import { BackIcon, PlayIcon } from "./Icons";
import { Thumb } from "./VideoRow";

interface DetailPageProps {
  path: string;
  version: number;
  onBack: () => void;
}

export function DetailPage({ path, version, onBack }: DetailPageProps) {
  const { play, reveal, removeRecords, trash } = useLibrary();
  const { data: video } = useLoaded(`video:${path}`, version, () => api.loadVideo(path));
  const { data: details } = useLoaded(`details:${path}`, 0, () => api.loadDetails(path));
  const [blocked, setBlocked] = useState<Blocked[]>([]);
  const start = useRef<HTMLButtonElement>(null);
  const ready = video !== undefined;
  useEffect(() => start.current?.focus({ preventScroll: true }), [ready]);
  if (!video) return <div className="flex-1" />;

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <header className="flex min-h-[72px] items-center px-6 pt-4 pb-3">
        <IconButton label="뒤로" onClick={onBack}><BackIcon /></IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-8 pb-10">
        <div className="flex max-w-[1080px] items-start gap-8 max-[1000px]:flex-col">
          <div className="w-full max-w-[560px] shrink-0 basis-1/2"><Thumb video={video} large /></div>
          <div className="min-w-0 flex-1">
            <h1 className="text-[21px] leading-[1.45] font-[650] [overflow-wrap:anywhere]">{video.title}</h1>
            <div className="mt-5 flex flex-wrap gap-2">
              {video.file && (
                <>
                  <Button ref={start} primary icon={<PlayIcon size={16} />} onClick={() => play(path)}>
                    {video.positionMs > 0 ? `${clock(video.positionMs)}부터 이어서 재생` : "재생"}
                  </Button>
                  {video.positionMs > 0 && <Button onClick={() => play(path, true)}>처음부터</Button>}
                </>
              )}
            </div>
            <Facts video={video} details={details ?? null} read={details !== undefined} />
            <div className="mt-7 flex flex-wrap gap-2">
              {video.file && <Button onClick={() => reveal(path)}>탐색기에서 보기</Button>}
              {video.playedAtMs && (
                <Button onClick={() => void removeRecords([video]).then(() => { if (!video.file) onBack(); })}>기록만 지우기</Button>
              )}
              {video.file && (
                <TrashButton
                  onConfirm={async () => {
                    const result = await trash([video]);
                    setBlocked(result);
                    if (result.length === 0) onBack();
                  }}
                />
              )}
            </div>
            <p role="status" className="mt-2 min-h-5 text-[13px] text-error">
              {blocked.length > 0 && `옮기지 않았어요. ${reasonText[blocked[0].reason]}`}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Facts({ video, details, read }: { video: Video; details: Details | null; read: boolean }) {
  const duration = details?.durationMs ?? video.durationMs;
  const size = details?.width && details.height ? `${details.width}×${details.height}` : null;
  const fps = details?.fps ? `초당 ${Number(details.fps.toFixed(2))}장` : null;
  const join = (...parts: (string | null | false | undefined)[]) => parts.filter(Boolean).join(", ");
  const unreadable = read && !details && video.file ? "읽지 못했어요" : "";
  const facts: [string, string][] = [
    ["길이", duration > 0 ? clock(duration) : unreadable],
    ["화면", join(size, fps, details?.videoCodec && codecName(details.videoCodec)) || unreadable],
    ["소리", details ? join(details.audioCodec && codecName(details.audioCodec), !!details.channels && channelName(details.channels), !!details.sampleRate && `${details.sampleRate / 1000}kHz`) || "없음" : unreadable],
    ["영상 속 자막", details ? (details.subtitleCount > 0 ? `${details.subtitleCount}개` : "없음") : unreadable],
    ["크기", video.file ? fileSize(video.file.bytes) : "파일을 찾을 수 없어요"],
    ["수정한 날", video.file ? dayName(video.file.modifiedMs) : ""],
    ...(video.playedAtMs ? [["마지막으로 본 날", dayName(video.playedAtMs)] as [string, string]] : []),
    ["위치", folderOf(video.path)],
  ];
  return (
    <dl className="mt-7 grid grid-cols-[112px_minmax(0,1fr)] gap-y-2 text-[14px]">
      {facts.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-muted">{name}</dt>
          <dd className="min-h-[22px] select-text [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
