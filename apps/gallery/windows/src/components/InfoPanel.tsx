// 오른쪽 정보 패널(r1): 형식 배지가 붙은 미리보기, 대표 색, 이름, 메모, 태그, 별점, 색 태그와 세부 정보.
import { useState, type ReactNode } from "react";

import { extensionOf, formatBytes, formatDuration, formatTaken } from "../format";
import { colorTags, countByKind, folderLabel, kindSummary, thumbSrc, type EditAction, type MediaItem } from "../library";
import { colorTagHex, colorTagLabels } from "./colorTags";
import { CloseIcon, FolderIcon, HeartIcon, StarIcon, TagIcon, TrashIcon } from "./Icons";

interface InfoPanelProps {
  selection: MediaItem[];
  visible: MediaItem[];
  palette: string[] | undefined;
  allTags: string[];
  colorFilter: string | null;
  onEdit: (action: EditAction) => void;
  onReveal: (id: string) => void;
  onColorFilter: (hex: string) => void;
  // 보관함 밖에서 연 파일에는 갤러리 휴지통이 없어 넘기지 않는다.
  onTrash?: (ids: string[]) => void;
}

// 입력 필드(tastepin): 위에 늘 보이는 라벨, 1px 테두리 상자와 6px 모서리, 초점에서 강조색 2px 테두리.
const fieldLabel = "text-[13px] font-[600] text-[var(--muted)]";
const fieldBox =
  "rounded-md border border-[var(--line)] bg-[var(--surface)] outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]";

export function InfoPanel(props: InfoPanelProps) {
  const { selection, visible } = props;
  if (selection.length === 0) return <Summary items={visible} />;
  if (selection.length > 1) return <MultiInfo {...props} />;
  // 이름과 메모 입력칸의 초안을 항목마다 새로 시작하게 한다.
  return <SingleInfo key={selection[0].id} {...props} item={selection[0]} />;
}

// 고른 것이 없을 때. 형식별 개수는 머리줄 제목 아래에 이미 있어 여기서는 되풀이하지 않고 합계 용량만 둔다.
function Summary({ items }: { items: MediaItem[] }) {
  // 빈 곳은 격자의 빈 상태가 이미 알리므로 "0B"를 되풀이하지 않는다.
  if (items.length === 0) return null;
  const bytes = items.reduce((sum, item) => sum + item.bytes, 0);
  return (
    <div className="flex flex-col gap-5 p-4">
      <h3 className="text-[16px] font-[650]">이곳의 항목</h3>
      <Rows rows={[["합계 용량", formatBytes(bytes)]]} />
    </div>
  );
}

function SingleInfo({ item, palette, allTags, colorFilter, onEdit, onReveal, onColorFilter, onTrash }: InfoPanelProps & { item: MediaItem }) {
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState("");

  const commitName = (name: string) => {
    const trimmed = name.trim();
    setNameDraft(null);
    if (trimmed && trimmed !== item.name) onEdit({ type: "rename", id: item.id, name: trimmed });
  };
  const addTag = () => {
    const tag = tagDraft.trim();
    if (tag) onEdit({ type: "addTag", ids: [item.id], tag });
    setTagDraft("");
  };

  return (
    <div className="flex flex-col gap-5 p-4">
      <div className="relative grid h-44 place-items-center overflow-hidden rounded-md bg-[var(--hover)]">
        {/* grid 칸 높이가 사진 높이를 따라 늘어 세로 사진의 아래가 잘렸다. 상자에 붙여 그 안에서 비율대로 줄인다. */}
        <img src={thumbSrc(item)} alt="" className="absolute inset-0 size-full object-contain" />
        <span className="absolute top-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-[13px] font-[650] text-white">
          {extensionOf(item.fileName)}
        </span>
      </div>

      <div className="flex items-center gap-2" aria-label="대표 색">
        {palette ? (
          // 대표 색은 많이 나온 순서로 3개만 보인다(tastepin 사진 갤러리 파일 정보).
          palette.slice(0, 3).map((hex) => (
            <button
              key={hex}
              type="button"
              title={`${hex} 색으로 거르기`}
              aria-label={`${hex} 색으로 거르기`}
              aria-pressed={colorFilter === hex}
              onClick={() => onColorFilter(hex)}
              className="size-6 rounded-full ring-1 ring-black/15 transition-transform hover:scale-110"
              style={{ background: hex }}
            />
          ))
        ) : (
          <span className="text-[13px] text-[var(--faint)]">색을 읽는 중</span>
        )}
        {palette?.length === 0 && <span className="text-[13px] text-[var(--faint)]">색 없음</span>}
      </div>

      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className={fieldLabel}>이름</span>
          <input
            value={nameDraft ?? item.name}
            onChange={(event) => setNameDraft(event.target.value)}
            onBlur={(event) => commitName(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") {
                event.currentTarget.value = item.name;
                event.currentTarget.blur();
              }
            }}
            className={`h-10 px-2.5 font-medium ${fieldBox}`}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={fieldLabel}>메모</span>
          <textarea
            value={noteDraft ?? item.note}
            rows={2}
            onChange={(event) => setNoteDraft(event.target.value)}
            onBlur={() => {
              if (noteDraft !== null && noteDraft !== item.note) onEdit({ type: "note", id: item.id, note: noteDraft });
              setNoteDraft(null);
            }}
            className={`resize-none px-2.5 py-2 leading-snug ${fieldBox}`}
          />
        </label>
      </div>

      <Section title="태그">
        <div className="flex flex-wrap gap-1.5">
          {item.tags.map((tag) => (
            <span key={tag} className="flex h-7 items-center gap-0.5 text-[13px] font-medium text-[var(--muted)]">
              {tag}
              <button
                type="button"
                aria-label={`${tag} 태그 빼기`}
                onClick={() => onEdit({ type: "removeTag", id: item.id, tag })}
                className="grid size-4 place-items-center rounded-full text-[var(--muted)] hover:bg-black/10 hover:text-[var(--ink)]"
              >
                <CloseIcon size={11} />
              </button>
            </span>
          ))}
          <input
            aria-label="태그 더하기"
            placeholder="태그 더하기"
            list="tag-suggestions"
            value={tagDraft}
            onChange={(event) => setTagDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") addTag();
            }}
            onBlur={addTag}
            // 이름, 메모와 같은 입력 필드 모양을 쓴다. 전에는 이 칸만 28px의 작은 상자였다.
            className={`h-10 w-full px-2.5 placeholder:text-[var(--faint)] ${fieldBox}`}
          />
          <datalist id="tag-suggestions">
            {allTags.filter((tag) => !item.tags.includes(tag)).map((tag) => (
              <option key={tag} value={tag} />
            ))}
          </datalist>
        </div>
      </Section>

      <Section title="별점과 표시">
        <div className="flex items-center justify-between">
          <Stars value={item.rating} onChange={(rating) => onEdit({ type: "patch", ids: [item.id], patch: { rating } })} />
          <button
            type="button"
            aria-pressed={item.favorite}
            aria-label="즐겨찾기"
            onClick={() => onEdit({ type: "toggleFavorite", ids: [item.id] })}
            className={`grid size-7 place-items-center rounded-md hover:bg-[var(--hover)] ${item.favorite ? "text-[#d8383e] dark:text-[#ff6b70]" : "text-[var(--muted)]"}`}
          >
            <HeartIcon size={17} filled={item.favorite} />
          </button>
        </div>
        <ColorTagPicker value={item.colorTag} onChange={(colorTag) => onEdit({ type: "patch", ids: [item.id], patch: { colorTag } })} />
      </Section>

      <Section title="정보">
        <Rows
          rows={[
            ["크기", `${item.width} x ${item.height}px`],
            ["용량", formatBytes(item.bytes)],
            ...(item.duration !== undefined ? [["길이", formatDuration(item.duration)] as [string, string]] : []),
            ["찍은 날", formatTaken(item.takenAt)],
            ["폴더", item.dir ? `${folderLabel(item.root)}\\${item.dir}` : folderLabel(item.root)],
            ...(item.name !== item.fileName ? [["파일 이름", item.fileName] as [string, string]] : []),
          ]}
        />
        <p className="text-[13px] break-all text-[var(--faint)] select-text" title={item.path}>
          {item.path}
        </p>
        <button
          type="button"
          onClick={() => onReveal(item.id)}
          className="flex h-8 items-center justify-center gap-2 rounded-md border border-[var(--line)] hover:bg-[var(--hover)]"
        >
          <FolderIcon size={16} />
          탐색기에서 보기
        </button>
      </Section>

      {onTrash && !item.trashed && (
        <button
          type="button"
          onClick={() => onTrash([item.id])}
          className="flex h-8 items-center justify-center gap-2 rounded-md text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--ink)]"
        >
          <TrashIcon size={16} />
          휴지통으로 이동
        </button>
      )}
    </div>
  );
}

// 휴지통과 즐겨찾기 일괄 작업은 격자 아래 막대(SelectionBar)가 맡고, 여기서는 별점, 색 태그, 태그를 함께 바꾼다.
function MultiInfo({ selection, allTags, onEdit }: InfoPanelProps) {
  const [tagDraft, setTagDraft] = useState("");
  const ids = selection.map((item) => item.id);
  const bytes = selection.reduce((sum, item) => sum + item.bytes, 0);
  const counts = countByKind(selection);
  const allFavorite = selection.every((item) => item.favorite);
  const addTag = () => {
    const tag = tagDraft.trim();
    if (tag) onEdit({ type: "addTag", ids, tag });
    setTagDraft("");
  };
  return (
    <div className="flex flex-col gap-5 p-4">
      <div className="grid h-40 grid-cols-2 grid-rows-2 gap-1 overflow-hidden rounded-md">
        {selection.slice(0, 4).map((item, index) => (
          <img
            key={item.id}
            src={thumbSrc(item)}
            alt=""
            className={`size-full object-cover ${selection.length === 1 || (selection.length === 3 && index === 0) ? "row-span-2" : ""} ${selection.length === 2 ? "row-span-2" : ""}`}
          />
        ))}
      </div>
      <div>
        {/* 고른 개수는 격자 아래 일괄 작업 막대가 보여 주므로 여기서는 형식별 개수와 합친 용량만 쓴다. */}
        <p className="text-[15px] font-[650]">{kindSummary(counts)}</p>
        <p className="text-[13px] text-[var(--muted)]">합쳐서 {formatBytes(bytes)}</p>
      </div>
      <Section title="한꺼번에 바꾸기">
        <div className="flex items-center justify-between">
          <Stars value={0} onChange={(rating) => onEdit({ type: "patch", ids, patch: { rating } })} />
          <button
            type="button"
            aria-label={allFavorite ? "즐겨찾기 빼기" : "즐겨찾기"}
            aria-pressed={allFavorite}
            onClick={() => onEdit({ type: "toggleFavorite", ids })}
            className={`grid size-7 place-items-center rounded-md hover:bg-[var(--hover)] ${allFavorite ? "text-[#d8383e] dark:text-[#ff6b70]" : "text-[var(--muted)]"}`}
          >
            <HeartIcon size={17} filled={allFavorite} />
          </button>
        </div>
        <ColorTagPicker value={null} onChange={(colorTag) => onEdit({ type: "patch", ids, patch: { colorTag } })} />
        <label className="flex h-8 items-center gap-2 rounded-md border border-[var(--line)] px-2.5 focus-within:border-[var(--accent)]">
          <TagIcon size={15} className="text-[var(--muted)]" />
          <input
            placeholder="모두에 태그 더하기"
            list="multi-tag-suggestions"
            value={tagDraft}
            onChange={(event) => setTagDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") addTag();
            }}
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-[var(--faint)]"
          />
          <datalist id="multi-tag-suggestions">
            {allTags.map((tag) => (
              <option key={tag} value={tag} />
            ))}
          </datalist>
        </label>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 pt-2">
      <h3 className="text-[14px] font-[650]">{title}</h3>
      {children}
    </section>
  );
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-[var(--muted)]">{label}</dt>
          <dd className="text-right tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Stars({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="flex" role="radiogroup" aria-label="별점" onPointerLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          role="radio"
          aria-checked={value === star}
          aria-label={`별 ${star}개`}
          onPointerEnter={() => setHover(star)}
          // 이미 고른 별을 다시 누르면 별점을 지운다.
          onClick={() => onChange(value === star ? 0 : star)}
          className={`grid size-6 place-items-center ${star <= shown ? "text-[#d99a26]" : "text-[var(--faint)]"}`}
        >
          <StarIcon size={17} filled={star <= shown} />
        </button>
      ))}
    </div>
  );
}

export function ColorTagPicker({ value, onChange }: { value: MediaItem["colorTag"]; onChange: (value: MediaItem["colorTag"]) => void }) {
  return (
    <div className="flex items-center gap-2" role="radiogroup" aria-label="색 태그">
      {colorTags.map((tag) => (
        <button
          key={tag}
          type="button"
          role="radio"
          aria-checked={value === tag}
          aria-label={`${colorTagLabels[tag]} 색 태그`}
          onClick={() => onChange(value === tag ? null : tag)}
          className={`size-4 rounded-full transition-transform hover:scale-115 ${value === tag ? "ring-2 ring-[var(--ink)] ring-offset-2 ring-offset-[var(--panel)]" : ""}`}
          style={{ background: colorTagHex[tag] }}
        />
      ))}
    </div>
  );
}
