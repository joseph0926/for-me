// 선 굵기 1.6의 24px 격자 아이콘. 색은 currentColor를 따른다.
import type { ReactNode } from "react";

interface IconProps {
  size?: number;
  className?: string;
}

function make(children: ReactNode) {
  return function Icon({ size = 20, className }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={className}
      >
        {children}
      </svg>
    );
  };
}

const speaker = <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />;

export const HomeIcon = make(<path d="m4 11 8-7 8 7v8.5a.5.5 0 0 1-.5.5H15v-6H9v6H4.5a.5.5 0 0 1-.5-.5z" />);
export const FolderIcon = make(<path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2.5h8A1.5 1.5 0 0 1 20.5 9.5V17a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17z" />);
export const PlusIcon = make(<path d="M12 5v14M5 12h14" />);
export const MinusIcon = make(<path d="M5 12h14" />);
export const CheckIcon = make(<path d="m5 12.5 4.5 4.5L19 7.5" />);
export const CloseIcon = make(<path d="m6 6 12 12M18 6 6 18" />);
export const BackIcon = make(<path d="M19 12H5m6-6-6 6 6 6" />);
export const ChevronIcon = make(<path d="m9.5 6 6 6-6 6" />);
export const SearchIcon = make(<path d="M15.5 15.5 20 20M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0z" />);
export const InfoIcon = make(<path d="M12 11v5m0-8.2v.1M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0z" />);
export const MoreIcon = make(<path strokeWidth={2.4} d="M6 12h.01M12 12h.01M18 12h.01" />);
export const SortIcon = make(<path d="M7 5v14m0 0-3-3m3 3 3-3M13 7h7M13 12h5M13 17h3" />);
export const FilmIcon = make(<path d="M4.5 5h15a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM10 9v6l5-3z" />);
export const TrashIcon = make(<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10 10.5v5.5M14 10.5v5.5" />);
export const PlayIcon = make(<path fill="currentColor" d="M8 5.5v13l10.5-6.5z" />);
export const PauseIcon = make(<path fill="currentColor" d="M7 5.5h3v13H7zM14 5.5h3v13h-3z" />);
export const NextIcon = make(<path fill="currentColor" d="M6 5.5v13l9.5-6.5zM18 5.5v13" />);
export const VolumeIcon = make(<>{speaker}<path d="M15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10" /></>);
export const MutedIcon = make(<>{speaker}<path d="m16 9.5 5 5m0-5-5 5" /></>);
export const SubtitleIcon = make(<path d="M4.5 5.5h15a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1zM7 12h3M13 12h4M7 15h6M16 15h1" />);
export const FitIcon = make(<path d="M4 9V5.5h4M20 9V5.5h-4M4 15v3.5h4M20 15v3.5h-4M9 10h6v4H9z" />);
export const FullscreenIcon = make(<path d="M4 9V4.5h4.5M20 9V4.5h-4.5M4 15v4.5h4.5M20 15v4.5h-4.5" />);
export const ExitFullscreenIcon = make(<path d="M8.5 4.5V9H4M15.5 4.5V9H20M8.5 19.5V15H4M15.5 19.5V15H20" />);

export function SkipIcon({ back = false, size = 24 }: { back?: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <g transform={back ? "matrix(-1 0 0 1 24 0)" : undefined}>
        <path d="M12 4.5a8 8 0 1 0 8 8M12 4.5h4.5M14 2l2.5 2.5L14 7" />
      </g>
      <text x="12" y="15.8" fontSize="8" fontWeight="650" textAnchor="middle" fill="currentColor" stroke="none">10</text>
    </svg>
  );
}
