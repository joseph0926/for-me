// 홈과 폴더 화면.
import type { FolderView, Home } from "../api";
import { clock, watched } from "../format";
import { useLibrary } from "../library";
import { Button, IconButton } from "./Button";
import { ChevronIcon, FilmIcon, FolderIcon, InfoIcon, MoreIcon, PlayIcon } from "./Icons";
import { Popover, type MenuItem } from "./Menu";
import { VideoList } from "./VideoList";
import { Thumb } from "./VideoRow";

const Title = ({ children }: { children: string }) => <h1 className="truncate text-[21px] leading-[1.4] font-[650]">{children}</h1>;

export function HomePage({ home, onOpenFile, onAddFolder }: { home: Home; onOpenFile: () => void; onAddFolder: () => void }) {
  const { play, showDetail } = useLibrary();
  // 맨 위에는 파일이 남아 있는 영상 가운데 마지막에 본 한 편을 둔다.
  const latest = home.recent.find((video) => video.file);
  return (
    <VideoList
      place="home"
      title={<Title>홈</Title>}
      actions={<Button onClick={onOpenFile}>영상 열기</Button>}
      heading="최근 본 영상"
      videos={home.recent}
      featured={latest?.path}
      above={latest && (
        <section className="flex max-w-[1080px] items-center gap-7 px-3 pt-2 max-[900px]:gap-5">
          <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => play(latest.path)} className="w-[46%] max-w-[480px] shrink-0">
            <Thumb video={latest} large />
          </button>
          <div className="min-w-0 flex-1">
            <p className="line-clamp-3 text-[21px] leading-[1.45] font-[650] [overflow-wrap:anywhere]">{latest.title}</p>
            {watched(latest) > 0 && (
              <p className="mt-1 text-[13px] text-muted tabular-nums">{clock(latest.durationMs - latest.positionMs)} 남음</p>
            )}
            <div className="mt-5 flex items-center gap-2">
              <Button primary data-path={latest.path} icon={<PlayIcon size={16} />} onClick={() => play(latest.path)}>
                {latest.positionMs > 0 ? "이어서 재생" : "다시 재생"}
              </Button>
              <IconButton label="영상 정보" onClick={() => showDetail(latest.path)}><InfoIcon /></IconButton>
            </div>
          </div>
        </section>
      )}
      empty={
        <div className="flex h-full flex-col items-center justify-center gap-4 pb-16">
          <FilmIcon size={32} className="text-muted" />
          <p>영상이 든 폴더를 더하거나 영상을 하나 열어 주세요</p>
          <div className="flex gap-2">
            <Button primary onClick={onAddFolder}>폴더 추가</Button>
            <Button onClick={onOpenFile}>영상 열기</Button>
          </div>
        </div>
      }
    />
  );
}

interface FolderPageProps {
  path: string;
  view: FolderView;
  // 맨 위 폴더부터 바로 위 폴더까지.
  parents: { path: string; name: string }[];
  menu: MenuItem[];
  onFolder: (path: string) => void;
}

export function FolderPage({ path, view, parents, menu, onFolder }: FolderPageProps) {
  const { play } = useLibrary();
  return (
    <VideoList
      key={path}
      place={path}
      title={
        <>
          {parents.length > 0 && (
            <nav aria-label="위치" className="flex min-w-0 items-center text-[13px] text-muted">
              {parents.map((parent) => (
                <span key={parent.path} className="flex min-w-0 items-center">
                  <button type="button" onClick={() => onFolder(parent.path)} className="truncate rounded-[4px] hover:text-ink">{parent.name}</button>
                  <ChevronIcon size={14} className="mx-0.5 shrink-0" />
                </span>
              ))}
            </nav>
          )}
          <Title>{view.name}</Title>
        </>
      }
      actions={<Popover trigger={(props) => <IconButton label="더 보기" tipAlign="right" {...props}><MoreIcon /></IconButton>} items={menu} />}
      videos={view.videos}
      above={
        <>
          {view.latest && (
            <div className="px-3 pb-3">
              <Button primary icon={<PlayIcon size={16} />} onClick={() => play(view.latest!.path)} className="max-w-full">
                <span className="truncate">이어서 재생: {view.latest.title}</span>
              </Button>
            </div>
          )}
          {view.folders.length > 0 && (
            <ul className="max-w-[1080px] pb-4">
              {view.folders.map((folder) => (
                <li key={folder.path}>
                  <button type="button" data-path={folder.path} onClick={() => onFolder(folder.path)} className="flex w-full items-center gap-4 rounded-md px-3 py-[11px] text-left hover:bg-hover focus-visible:outline-offset-[-2px]">
                    <FolderIcon className="shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate font-semibold">{folder.name}</span>
                    <ChevronIcon size={16} className="text-muted" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      }
      empty={view.folders.length === 0 && (
        <div className="flex flex-col items-center gap-4 pt-28 text-muted">
          <FilmIcon size={32} />
          <p>이 폴더에는 영상이 없어요</p>
        </div>
      )}
    />
  );
}
